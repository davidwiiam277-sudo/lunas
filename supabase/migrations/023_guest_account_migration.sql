-- ============================================================
-- LUNAS
-- Migration 023: Secure Guest-to-Google Bill Ownership Migration
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. MIGRATION TICKETS
-- ------------------------------------------------------------

CREATE TABLE public.guest_migration_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    token_hash TEXT NOT NULL UNIQUE,

    source_user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    expires_at TIMESTAMPTZ NOT NULL,

    consumed_at TIMESTAMPTZ,

    consumed_by_user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    migrated_bill_count BIGINT,

    CONSTRAINT guest_migration_tickets_hash_format
        CHECK (token_hash ~ '^[0-9a-f]{64}$'),

    CONSTRAINT guest_migration_tickets_expiry_valid
        CHECK (expires_at > created_at),

    CONSTRAINT guest_migration_tickets_consumption_valid
        CHECK (
            consumed_at IS NULL
            OR consumed_at >= created_at
        ),

    CONSTRAINT guest_migration_tickets_result_valid
        CHECK (
            (
                consumed_at IS NULL
                AND consumed_by_user_id IS NULL
                AND migrated_bill_count IS NULL
            )
            OR
            (
                consumed_at IS NOT NULL
                AND consumed_by_user_id IS NOT NULL
                AND migrated_bill_count IS NOT NULL
                AND migrated_bill_count >= 0
            )
        )
);

CREATE INDEX guest_migration_tickets_source_user_idx
    ON public.guest_migration_tickets(source_user_id);

CREATE INDEX guest_migration_tickets_expiry_idx
    ON public.guest_migration_tickets(expires_at)
    WHERE consumed_at IS NULL;

ALTER TABLE public.guest_migration_tickets
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.guest_migration_tickets
    FROM PUBLIC, anon, authenticated, service_role;


-- ------------------------------------------------------------
-- 2. CREATE MIGRATION TICKET
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_guest_migration_ticket(
    p_token_hash TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_is_anonymous BOOLEAN;
    v_ticket_id UUID;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF p_token_hash IS NULL
       OR p_token_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid migration ticket hash'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT u.is_anonymous
      INTO v_is_anonymous
      FROM auth.users AS u
     WHERE u.id = v_user_id;

    IF NOT FOUND OR v_is_anonymous IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Only Anonymous users can create migration tickets'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    DELETE FROM public.guest_migration_tickets
     WHERE source_user_id = v_user_id
       AND (
           expires_at <= pg_catalog.now()
           OR consumed_at IS NOT NULL
       );

    INSERT INTO public.guest_migration_tickets (
        token_hash,
        source_user_id,
        expires_at
    )
    VALUES (
        p_token_hash,
        v_user_id,
        pg_catalog.now() + INTERVAL '15 minutes'
    )
    RETURNING id INTO v_ticket_id;

    RETURN v_ticket_id;
END;
$$;


-- ------------------------------------------------------------
-- 3. BILL UPDATE GUARD
--
-- PENTING:
-- Compare this function with the active Migration 020 version
-- before executing this migration.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_bill_updates()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_correction_bill_id TEXT;
    v_is_authorized_correction BOOLEAN := FALSE;

    v_migration_ticket_id TEXT;
    v_migration_target_id TEXT;
    v_is_authorized_migration BOOLEAN := FALSE;
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
        RAISE EXCEPTION 'Bill ID cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Bill creation timestamp cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    -- --------------------------------------------------------
    -- Controlled Guest-to-Google ownership migration.
    -- --------------------------------------------------------

    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        v_migration_ticket_id :=
            pg_catalog.current_setting(
                'app.lunas_guest_migration_ticket',
                TRUE
            );

        v_migration_target_id :=
            pg_catalog.current_setting(
                'app.lunas_guest_migration_target',
                TRUE
            );

        IF CURRENT_USER = 'postgres'
           AND v_migration_ticket_id IS NOT NULL
           AND v_migration_ticket_id <> ''
           AND v_migration_target_id IS NOT NULL
           AND v_migration_target_id <> ''
           AND NEW.owner_id::TEXT = v_migration_target_id
        THEN
            SELECT EXISTS (
                SELECT 1
                  FROM public.guest_migration_tickets AS t
                 WHERE t.id::TEXT = v_migration_ticket_id
                   AND t.source_user_id = OLD.owner_id
                   AND t.consumed_at IS NULL
                   AND t.expires_at > pg_catalog.now()
            )
            INTO v_is_authorized_migration;
        END IF;

        IF NOT v_is_authorized_migration THEN
            RAISE EXCEPTION 'Bill owner cannot be changed'
                USING ERRCODE = 'check_violation';
        END IF;

        IF (
            pg_catalog.to_jsonb(NEW)
            - ARRAY['owner_id', 'updated_at']
        ) IS DISTINCT FROM (
            pg_catalog.to_jsonb(OLD)
            - ARRAY['owner_id', 'updated_at']
        ) THEN
            RAISE EXCEPTION 'Ownership migration cannot modify bill data'
                USING ERRCODE = 'check_violation';
        END IF;

        RETURN NEW;
    END IF;

    -- --------------------------------------------------------
    -- Existing Migration 020 completed-bill correction.
    -- Verify this block against the active Migration 020.
    -- --------------------------------------------------------

    IF OLD.status = 'completed' THEN
        v_correction_bill_id :=
            pg_catalog.current_setting(
                'app.lunas_completed_bill_correction',
                TRUE
            );

        v_is_authorized_correction :=
            CURRENT_USER = 'postgres'
            AND v_correction_bill_id = OLD.id::TEXT
            AND NEW.status = 'active'
            AND (
                pg_catalog.to_jsonb(NEW)
                - ARRAY[
                    'status',
                    'share_token_hash',
                    'completed_at',
                    'updated_at'
                ]
            ) = (
                pg_catalog.to_jsonb(OLD)
                - ARRAY[
                    'status',
                    'share_token_hash',
                    'completed_at',
                    'updated_at'
                ]
            );

        IF NOT v_is_authorized_correction THEN
            RAISE EXCEPTION 'Completed bills are read-only'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF OLD.status <> 'draft'
       AND (
           NEW.split_evenly_enabled
               IS DISTINCT FROM OLD.split_evenly_enabled
           OR
           NEW.proof_required
               IS DISTINCT FROM OLD.proof_required
       )
    THEN
        RAISE EXCEPTION 'Bill configuration can only change while Draft'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;


-- ------------------------------------------------------------
-- 4. CONSUME TICKET AND MIGRATE BILLS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.consume_guest_migration_ticket(
    p_token_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_target_user_id UUID;
    v_source_user_id UUID;

    v_target_is_anonymous BOOLEAN;
    v_source_is_anonymous BOOLEAN;

    v_ticket_id UUID;
    v_consumed_at TIMESTAMPTZ;
    v_consumed_by UUID;
    v_previous_count BIGINT;

    v_migrated_count BIGINT := 0;
BEGIN
    v_target_user_id := auth.uid();

    IF v_target_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF p_token_hash IS NULL
       OR p_token_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid migration ticket'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT u.is_anonymous
      INTO v_target_is_anonymous
      FROM auth.users AS u
     WHERE u.id = v_target_user_id;

    IF NOT FOUND OR v_target_is_anonymous IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Google authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM auth.identities AS i
         WHERE i.user_id = v_target_user_id
           AND i.provider = 'google'
    ) THEN
        RAISE EXCEPTION 'Google identity required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Lock the ticket, including a previously consumed ticket
    -- belonging to the same target account.
    SELECT
        t.id,
        t.source_user_id,
        t.consumed_at,
        t.consumed_by_user_id,
        t.migrated_bill_count
      INTO
        v_ticket_id,
        v_source_user_id,
        v_consumed_at,
        v_consumed_by,
        v_previous_count
      FROM public.guest_migration_tickets AS t
     WHERE t.token_hash = p_token_hash
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration ticket is invalid'
            USING ERRCODE = 'invalid_authorization_specification';
    END IF;

    -- Idempotent retry: only the same target can replay success.
    IF v_consumed_at IS NOT NULL THEN
        IF v_consumed_by = v_target_user_id THEN
            RETURN pg_catalog.jsonb_build_object(
                'success', TRUE,
                'migratedBills', v_previous_count,
                'migrationType',
                    CASE
                        WHEN v_source_user_id = v_target_user_id
                        THEN 'identity_link'
                        ELSE 'account_migration'
                    END,
                'alreadyCompleted', TRUE
            );
        END IF;

        RAISE EXCEPTION 'Migration ticket has already been consumed'
            USING ERRCODE = 'invalid_authorization_specification';
    END IF;

    IF (
        SELECT t.expires_at
          FROM public.guest_migration_tickets AS t
         WHERE t.id = v_ticket_id
    ) <= pg_catalog.now() THEN
        RAISE EXCEPTION 'Migration ticket has expired'
            USING ERRCODE = 'invalid_authorization_specification';
    END IF;

    -- First-time Google identity linking preserves the Guest UID.
    IF v_source_user_id = v_target_user_id THEN
        UPDATE public.guest_migration_tickets
           SET consumed_at = pg_catalog.now(),
               consumed_by_user_id = v_target_user_id,
               migrated_bill_count = 0
         WHERE id = v_ticket_id
           AND consumed_at IS NULL;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Migration ticket could not be consumed'
                USING ERRCODE = 'serialization_failure';
        END IF;

        RETURN pg_catalog.jsonb_build_object(
            'success', TRUE,
            'migratedBills', 0,
            'migrationType', 'identity_link',
            'alreadyCompleted', FALSE
        );
    END IF;

    SELECT u.is_anonymous
      INTO v_source_is_anonymous
      FROM auth.users AS u
     WHERE u.id = v_source_user_id;

    IF NOT FOUND OR v_source_is_anonymous IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Source account is not an Anonymous user'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Authorize this exact ticket and exact target for this transaction.
    PERFORM pg_catalog.set_config(
        'app.lunas_guest_migration_ticket',
        v_ticket_id::TEXT,
        TRUE
    );

    PERFORM pg_catalog.set_config(
        'app.lunas_guest_migration_target',
        v_target_user_id::TEXT,
        TRUE
    );

    UPDATE public.bills
       SET owner_id = v_target_user_id
     WHERE owner_id = v_source_user_id;

    GET DIAGNOSTICS v_migrated_count = ROW_COUNT;

    UPDATE public.guest_migration_tickets
       SET consumed_at = pg_catalog.now(),
           consumed_by_user_id = v_target_user_id,
           migrated_bill_count = v_migrated_count
     WHERE id = v_ticket_id
       AND consumed_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration ticket could not be consumed'
            USING ERRCODE = 'serialization_failure';
    END IF;

    PERFORM pg_catalog.set_config(
        'app.lunas_guest_migration_ticket',
        '',
        TRUE
    );

    PERFORM pg_catalog.set_config(
        'app.lunas_guest_migration_target',
        '',
        TRUE
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'migratedBills', v_migrated_count,
        'migrationType', 'account_migration',
        'alreadyCompleted', FALSE
    );
END;
$$;


-- ------------------------------------------------------------
-- 5. FUNCTION OWNERSHIP AND PRIVILEGES
-- ------------------------------------------------------------

ALTER FUNCTION public.create_guest_migration_ticket(TEXT)
    OWNER TO postgres;

ALTER FUNCTION public.consume_guest_migration_ticket(TEXT)
    OWNER TO postgres;

REVOKE ALL ON FUNCTION
    public.create_guest_migration_ticket(TEXT)
    FROM PUBLIC, anon, service_role;

REVOKE ALL ON FUNCTION
    public.consume_guest_migration_ticket(TEXT)
    FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION
    public.create_guest_migration_ticket(TEXT)
    TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.consume_guest_migration_ticket(TEXT)
    TO authenticated;


-- ------------------------------------------------------------
-- 6. COMMENTS
-- ------------------------------------------------------------

COMMENT ON TABLE public.guest_migration_tickets IS
    'Short-lived, one-time tickets binding an Anonymous Guest UID to a later authenticated Google account migration.';

COMMENT ON FUNCTION public.create_guest_migration_ticket(TEXT) IS
    'Creates a short-lived migration ticket for the currently authenticated Anonymous user.';

COMMENT ON FUNCTION public.consume_guest_migration_ticket(TEXT) IS
    'Atomically transfers bills from the ticket-bound Anonymous user to the currently authenticated Google user.';

COMMIT;