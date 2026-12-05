
-- ============================================================
-- LUNAS
-- Migration 001: Access Control Foundation
--
-- Scope:
--   1. bills
--   2. participants
--   3. constraints and indexes
--   4. RLS and grants
--   5. lifecycle and timestamp triggers
--   6. activate_bill() and delete_bill()
--
-- Does NOT include:
--   items, allocations, charges, payment destinations,
--   payment uploads, payment lifecycle, or storage cleanup.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. BILLS
-- ------------------------------------------------------------

CREATE TABLE public.bills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    owner_id UUID NOT NULL
        DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    name TEXT,

    status TEXT NOT NULL DEFAULT 'draft',

    share_token_hash TEXT UNIQUE,

    split_evenly_enabled BOOLEAN NOT NULL DEFAULT FALSE,

    proof_required BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    shared_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    CONSTRAINT bills_name_not_blank
        CHECK (name IS NULL OR btrim(name) <> ''),

    CONSTRAINT bills_status_valid
        CHECK (status IN ('draft', 'active', 'completed')),

    CONSTRAINT bills_token_hash_format
        CHECK (
            share_token_hash IS NULL
            OR share_token_hash ~ '^[0-9a-f]{64}$'
        ),

    CONSTRAINT bills_lifecycle_consistency
        CHECK (
            (
                status = 'draft'
                AND share_token_hash IS NULL
                AND shared_at IS NULL
                AND completed_at IS NULL
            )
            OR
            (
                status = 'active'
                AND share_token_hash IS NOT NULL
                AND shared_at IS NOT NULL
                AND completed_at IS NULL
            )
            OR
            (
                status = 'completed'
                AND share_token_hash IS NOT NULL
                AND shared_at IS NOT NULL
                AND completed_at IS NOT NULL
            )
        )
);

CREATE INDEX bills_owner_id_idx
    ON public.bills(owner_id);

CREATE INDEX bills_status_idx
    ON public.bills(status);


-- ------------------------------------------------------------
-- 2. PARTICIPANTS
-- ------------------------------------------------------------

CREATE TABLE public.participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    bill_id UUID NOT NULL
        REFERENCES public.bills(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT participants_name_not_blank
        CHECK (btrim(name) <> ''),

    CONSTRAINT participants_name_trimmed
        CHECK (name = btrim(name)),

    CONSTRAINT participants_sort_order_nonnegative
        CHECK (sort_order >= 0)
);

CREATE INDEX participants_bill_id_idx
    ON public.participants(bill_id);

CREATE UNIQUE INDEX participants_bill_name_unique_idx
    ON public.participants(bill_id, lower(btrim(name)));


-- ------------------------------------------------------------
-- 3. UPDATED_AT TRIGGER
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER bills_set_updated_at
BEFORE UPDATE ON public.bills
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER participants_set_updated_at
BEFORE UPDATE ON public.participants
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ------------------------------------------------------------
-- 4. BILLS IMMUTABILITY AND CONFIGURATION GUARD
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_bill_updates()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
        RAISE EXCEPTION 'Bill ID cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        RAISE EXCEPTION 'Bill owner cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Bill creation timestamp cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    IF OLD.status = 'completed' THEN
        RAISE EXCEPTION 'Completed bills are read-only'
            USING ERRCODE = 'check_violation';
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

CREATE TRIGGER bills_guard_updates
BEFORE UPDATE ON public.bills
FOR EACH ROW
EXECUTE FUNCTION public.guard_bill_updates();


-- ------------------------------------------------------------
-- 5. PARTICIPANT DRAFT-ONLY MUTATION GUARD
--
-- Parent bill is locked to serialize participant mutations
-- against bill activation.
--
-- Nested cascade deletion is allowed. Normal participant
-- deletion still goes through RLS.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_participant_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    target_bill_id UUID;
    parent_status TEXT;
BEGIN
    IF TG_OP = 'DELETE'
       AND pg_catalog.pg_trigger_depth() > 1
    THEN
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.id IS DISTINCT FROM OLD.id THEN
            RAISE EXCEPTION 'Participant ID cannot be changed'
                USING ERRCODE = 'check_violation';
        END IF;

        IF NEW.bill_id IS DISTINCT FROM OLD.bill_id THEN
            RAISE EXCEPTION 'Participant bill cannot be changed'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        target_bill_id := OLD.bill_id;
    ELSE
        target_bill_id := NEW.bill_id;
    END IF;

    SELECT b.status
      INTO parent_status
      FROM public.bills AS b
     WHERE b.id = target_bill_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Parent bill does not exist'
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF parent_status <> 'draft' THEN
        RAISE EXCEPTION 'Participants can only be changed while bill is Draft'
            USING ERRCODE = 'check_violation';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    NEW.name := pg_catalog.btrim(NEW.name);

    RETURN NEW;
END;
$$;

CREATE TRIGGER participants_guard_mutations
BEFORE INSERT OR UPDATE OR DELETE ON public.participants
FOR EACH ROW
EXECUTE FUNCTION public.guard_participant_mutations();


-- ------------------------------------------------------------
-- 6. ENABLE ROW LEVEL SECURITY
-- ------------------------------------------------------------

ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 7. BILLS RLS POLICIES
-- ------------------------------------------------------------

CREATE POLICY bills_select_own
ON public.bills
FOR SELECT
TO authenticated
USING (owner_id = (SELECT auth.uid()));

CREATE POLICY bills_insert_own_draft
ON public.bills
FOR INSERT
TO authenticated
WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND status = 'draft'
    AND share_token_hash IS NULL
    AND shared_at IS NULL
    AND completed_at IS NULL
);

CREATE POLICY bills_update_own
ON public.bills
FOR UPDATE
TO authenticated
USING (owner_id = (SELECT auth.uid()))
WITH CHECK (owner_id = (SELECT auth.uid()));


-- ------------------------------------------------------------
-- 8. PARTICIPANTS RLS POLICIES
-- ------------------------------------------------------------

CREATE POLICY participants_select_own_bill
ON public.participants
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.bills AS b
        WHERE b.id = participants.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
);

CREATE POLICY participants_insert_own_draft_bill
ON public.participants
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.bills AS b
        WHERE b.id = participants.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY participants_update_own_draft_bill
ON public.participants
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.bills AS b
        WHERE b.id = participants.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.bills AS b
        WHERE b.id = participants.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY participants_delete_own_draft_bill
ON public.participants
FOR DELETE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.bills AS b
        WHERE b.id = participants.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);


-- ------------------------------------------------------------
-- 9. TABLE AND COLUMN GRANTS
-- ------------------------------------------------------------

REVOKE ALL ON TABLE public.bills
    FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON TABLE public.participants
    FROM PUBLIC, anon, authenticated, service_role;

-- Server-side DAL requires read access.
-- Service Role bypasses RLS, so authorization must be
-- explicitly enforced by the server-side application.
GRANT SELECT ON TABLE public.bills TO service_role;
GRANT SELECT ON TABLE public.participants TO service_role;

-- Organizer: read only approved bill columns.
-- share_token_hash must never be exposed to the client.
GRANT SELECT (
    id,
    owner_id,
    name,
    status,
    split_evenly_enabled,
    proof_required,
    created_at,
    updated_at,
    shared_at,
    completed_at
)
ON TABLE public.bills TO authenticated;

-- Organizer: create bills through permitted input columns only.
GRANT INSERT (
    name,
    split_evenly_enabled,
    proof_required
)
ON TABLE public.bills TO authenticated;

-- Organizer: rename and update Draft configuration.
-- Trigger enforces the Draft-only configuration rule.
GRANT UPDATE (
    name,
    split_evenly_enabled,
    proof_required
)
ON TABLE public.bills TO authenticated;

-- Organizer: participant management.
GRANT SELECT ON TABLE public.participants TO authenticated;

GRANT INSERT (
    bill_id,
    name,
    sort_order
)
ON TABLE public.participants TO authenticated;

GRANT UPDATE (
    name,
    sort_order
)
ON TABLE public.participants TO authenticated;

GRANT DELETE ON TABLE public.participants TO authenticated;


-- ------------------------------------------------------------
-- 10. ACTIVATE BILL
--
-- The raw share token is generated by the server.
-- Only its SHA-256 hash is supplied to this function.
-- This function never returns the hash.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.activate_bill(
    p_bill_id UUID,
    p_share_token_hash TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    caller_id UUID;
    current_status TEXT;
    participant_count BIGINT;
BEGIN
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF p_share_token_hash IS NULL
       OR p_share_token_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid share token hash'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT b.status
      INTO current_status
      FROM public.bills AS b
     WHERE b.id = p_bill_id
       AND b.owner_id = caller_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill not found or access denied'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF current_status <> 'draft' THEN
        RAISE EXCEPTION 'Only Draft bills can be activated'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT pg_catalog.count(*)
      INTO participant_count
      FROM public.participants AS p
     WHERE p.bill_id = p_bill_id;

    IF participant_count < 1 THEN
        RAISE EXCEPTION 'At least one participant is required'
            USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.bills
       SET status = 'active',
           share_token_hash = p_share_token_hash,
           shared_at = pg_catalog.now()
     WHERE id = p_bill_id
       AND owner_id = caller_id
       AND status = 'draft';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill activation failed'
            USING ERRCODE = 'serialization_failure';
    END IF;
END;
$$;


-- ------------------------------------------------------------
-- 11. DELETE BILL
--
-- Only Draft and Completed bills can be deleted.
-- Storage cleanup is handled by a later stage.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_bill(
    p_bill_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    caller_id UUID;
    current_status TEXT;
BEGIN
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT b.status
      INTO current_status
      FROM public.bills AS b
     WHERE b.id = p_bill_id
       AND b.owner_id = caller_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill not found or access denied'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF current_status NOT IN ('draft', 'completed') THEN
        RAISE EXCEPTION 'Only Draft or Completed bills can be deleted'
            USING ERRCODE = 'check_violation';
    END IF;

    DELETE FROM public.bills
     WHERE id = p_bill_id
       AND owner_id = caller_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill deletion failed'
            USING ERRCODE = 'serialization_failure';
    END IF;
END;
$$;


-- ------------------------------------------------------------
-- 12. FUNCTION EXECUTION PRIVILEGES
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION public.activate_bill(UUID, TEXT)
    FROM PUBLIC, anon, service_role;

REVOKE ALL ON FUNCTION public.delete_bill(UUID)
    FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.activate_bill(UUID, TEXT)
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.delete_bill(UUID)
    TO authenticated;


-- ------------------------------------------------------------
-- 13. COMMENTS
-- ------------------------------------------------------------

COMMENT ON TABLE public.bills IS
    'Organizer-owned bill records. Lifecycle mutations are controlled by database functions.';

COMMENT ON TABLE public.participants IS
    'Participants belonging to a bill. Organizer mutations are Draft-only.';

COMMENT ON FUNCTION public.activate_bill(UUID, TEXT) IS
    'Atomically activates an owned Draft bill using a server-generated SHA-256 token hash.';

COMMENT ON FUNCTION public.delete_bill(UUID) IS
    'Deletes an owned Draft or Completed bill. Related participants are cascade-deleted.';

COMMIT;
