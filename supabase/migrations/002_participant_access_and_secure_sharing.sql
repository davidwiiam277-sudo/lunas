
-- ============================================================
-- LUNAS
-- Migration 002: Participant Access and Secure Sharing
--
-- Scope:
--   1. Bill metadata
--   2. Organizer participant identity
--   3. Encrypted share token storage
--   4. Atomic bill publishing
--   5. Safe participant lookup by token hash
--   6. Owner-only encrypted token retrieval
--
-- Does NOT include:
--   items, allocations, charges, payment destinations,
--   payment uploads, payment lifecycle, OCR, storage cleanup.
--
-- Migration 001 is not modified.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. BILL METADATA
-- ------------------------------------------------------------

ALTER TABLE public.bills
    ADD COLUMN bill_date DATE,
    ADD COLUMN merchant TEXT,
    ADD COLUMN notes TEXT,
    ADD COLUMN share_token_ciphertext TEXT;

COMMENT ON COLUMN public.bills.bill_date IS
    'Date associated with the bill, supplied by the Organizer.';

COMMENT ON COLUMN public.bills.merchant IS
    'Optional merchant or venue name.';

COMMENT ON COLUMN public.bills.notes IS
    'Optional bill notes.';

COMMENT ON COLUMN public.bills.share_token_ciphertext IS
    'AES-256-GCM encrypted raw share token. Never exposed through direct table access.';


-- ------------------------------------------------------------
-- 2. ORGANIZER PARTICIPANT IDENTITY
-- ------------------------------------------------------------

ALTER TABLE public.participants
    ADD COLUMN is_organizer BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX participants_one_organizer_per_bill_idx
    ON public.participants(bill_id)
    WHERE is_organizer = TRUE;

COMMENT ON COLUMN public.participants.is_organizer IS
    'Marks the single Organizer participant belonging to a bill.';


-- ------------------------------------------------------------
-- 3. ADD METADATA COLUMN PRIVILEGES
-- ------------------------------------------------------------

GRANT SELECT (
    bill_date,
    merchant,
    notes
)
ON TABLE public.bills TO authenticated;


-- ------------------------------------------------------------
-- 4. ATOMIC PUBLISH BILL
--
-- The application server generates:
--   - a cryptographically random raw token
--   - its SHA-256 hash
--   - its AES-256-GCM ciphertext
--
-- The raw token is never passed to PostgreSQL.
--
-- Participant JSON format:
-- [
--   {
--     "id": "UUID",
--     "name": "Participant name",
--     "isOrganizer": true
--   }
-- ]
--
-- Exactly one Organizer and at least one other participant
-- are required.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.publish_bill(
    p_bill_title TEXT,
    p_bill_date DATE,
    p_merchant TEXT,
    p_notes TEXT,
    p_split_evenly_enabled BOOLEAN,
    p_proof_required BOOLEAN,
    p_participants JSONB,
    p_share_token_hash TEXT,
    p_share_token_ciphertext TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    caller_id UUID;
    new_bill_id UUID;
    participant_count BIGINT;
    organizer_count BIGINT;
    non_organizer_count BIGINT;
    distinct_id_count BIGINT;
BEGIN
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF p_bill_title IS NULL
       OR pg_catalog.btrim(p_bill_title) = ''
    THEN
        RAISE EXCEPTION 'Bill title is required'
            USING ERRCODE = 'check_violation';
    END IF;

    IF p_bill_date IS NULL THEN
        RAISE EXCEPTION 'Bill date is required'
            USING ERRCODE = 'check_violation';
    END IF;

    IF p_split_evenly_enabled IS NULL
       OR p_proof_required IS NULL
    THEN
        RAISE EXCEPTION 'Bill configuration is invalid'
            USING ERRCODE = 'check_violation';
    END IF;

    IF p_share_token_hash IS NULL
       OR p_share_token_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid share token hash'
            USING ERRCODE = 'check_violation';
    END IF;

    IF p_share_token_ciphertext IS NULL
       OR pg_catalog.btrim(p_share_token_ciphertext) = ''
    THEN
        RAISE EXCEPTION 'Encrypted share token is required'
            USING ERRCODE = 'check_violation';
    END IF;

    IF pg_catalog.length(p_share_token_ciphertext) > 4096 THEN
        RAISE EXCEPTION 'Encrypted share token is too large'
            USING ERRCODE = 'check_violation';
    END IF;

    IF p_participants IS NULL
       OR pg_catalog.jsonb_typeof(p_participants) <> 'array'
    THEN
        RAISE EXCEPTION 'Participants must be a JSON array'
            USING ERRCODE = 'check_violation';
    END IF;

    -- Validate every participant object before casting values.
    IF EXISTS (
        SELECT 1
        FROM pg_catalog.jsonb_array_elements(p_participants) AS e(value)
        WHERE
            pg_catalog.jsonb_typeof(e.value)
                IS DISTINCT FROM 'object'
            OR pg_catalog.jsonb_typeof(e.value -> 'id')
                IS DISTINCT FROM 'string'
            OR pg_catalog.jsonb_typeof(e.value -> 'name')
                IS DISTINCT FROM 'string'
            OR pg_catalog.jsonb_typeof(e.value -> 'isOrganizer')
                IS DISTINCT FROM 'boolean'
            OR pg_catalog.btrim(e.value ->> 'id') = ''
            OR pg_catalog.btrim(e.value ->> 'name') = ''
            OR (e.value ->> 'id') !~
                '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    ) THEN
        RAISE EXCEPTION 'Invalid participant data'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT
        pg_catalog.count(*),
        pg_catalog.count(*) FILTER (
            WHERE (e.value ->> 'isOrganizer')::BOOLEAN = TRUE
        ),
        pg_catalog.count(*) FILTER (
            WHERE (e.value ->> 'isOrganizer')::BOOLEAN = FALSE
        ),
        pg_catalog.count(DISTINCT (e.value ->> 'id'))
    INTO
        participant_count,
        organizer_count,
        non_organizer_count,
        distinct_id_count
    FROM pg_catalog.jsonb_array_elements(p_participants) AS e(value);

    IF participant_count < 2 THEN
        RAISE EXCEPTION 'At least two participants are required'
            USING ERRCODE = 'check_violation';
    END IF;

    IF organizer_count <> 1 OR non_organizer_count < 1 THEN
        RAISE EXCEPTION
            'Exactly one Organizer and at least one other participant are required'
            USING ERRCODE = 'check_violation';
    END IF;

    IF distinct_id_count <> participant_count THEN
        RAISE EXCEPTION 'Participant IDs must be unique'
            USING ERRCODE = 'unique_violation';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.jsonb_array_elements(p_participants) AS e(value)
        GROUP BY pg_catalog.lower(
            pg_catalog.btrim(e.value ->> 'name')
        )
        HAVING pg_catalog.count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Participant names must be unique'
            USING ERRCODE = 'unique_violation';
    END IF;

    -- Create as Draft first because Migration 001's participant
    -- trigger only permits participant mutations on Draft bills.
    INSERT INTO public.bills (
        owner_id,
        name,
        status,
        split_evenly_enabled,
        proof_required,
        bill_date,
        merchant,
        notes
    )
    VALUES (
        caller_id,
        pg_catalog.btrim(p_bill_title),
        'draft',
        p_split_evenly_enabled,
        p_proof_required,
        p_bill_date,
        NULLIF(pg_catalog.btrim(COALESCE(p_merchant, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '')
    )
    RETURNING id INTO new_bill_id;

    -- Insert all participants, preserving frontend UUIDs.
    INSERT INTO public.participants (
        id,
        bill_id,
        name,
        sort_order,
        is_organizer
    )
    SELECT
        (e.value ->> 'id')::UUID,
        new_bill_id,
        pg_catalog.btrim(e.value ->> 'name'),
        (e.ordinality - 1)::INTEGER,
        (e.value ->> 'isOrganizer')::BOOLEAN
    FROM pg_catalog.jsonb_array_elements(p_participants)
         WITH ORDINALITY AS e(value, ordinality);

    -- Activate and store both token representations atomically.
    UPDATE public.bills
       SET status = 'active',
           share_token_hash = p_share_token_hash,
           share_token_ciphertext = p_share_token_ciphertext,
           shared_at = pg_catalog.now()
     WHERE id = new_bill_id
       AND owner_id = caller_id
       AND status = 'draft';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill publishing failed'
            USING ERRCODE = 'serialization_failure';
    END IF;

    RETURN new_bill_id;
END;
$$;


-- ------------------------------------------------------------
-- 5. PARTICIPANT LOOKUP BY TOKEN HASH
--
-- Intended for the server-side Participant API.
--
-- Returns only:
--   bill ID, title, date, merchant, notes, status,
--   participant IDs, names, and Organizer flags.
--
-- Never returns:
--   owner_id, token hash, ciphertext, or privileged fields.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_bill_by_share_token_hash(
    p_share_token_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    result JSONB;
BEGIN
    IF p_share_token_hash IS NULL
       OR p_share_token_hash !~ '^[0-9a-f]{64}$'
    THEN
        RETURN NULL;
    END IF;

    SELECT pg_catalog.jsonb_build_object(
        'billId', b.id,
        'billTitle', b.name,
        'date', b.bill_date,
        'merchant', COALESCE(b.merchant, ''),
        'notes', COALESCE(b.notes, ''),
        'status', b.status,
        'participants', (
            SELECT COALESCE(
                pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                        'id', p.id,
                        'name', p.name,
                        'isOrganizer', p.is_organizer
                    )
                    ORDER BY p.sort_order, p.created_at, p.id
                ),
                '[]'::JSONB
            )
            FROM public.participants AS p
            WHERE p.bill_id = b.id
        )
    )
    INTO result
    FROM public.bills AS b
    WHERE b.share_token_hash = p_share_token_hash
      AND b.status IN ('active', 'completed');

    RETURN result;
END;
$$;


-- ------------------------------------------------------------
-- 6. OWNER-ONLY ENCRYPTED TOKEN RETRIEVAL
--
-- The server decrypts the returned ciphertext using its
-- server-only SHARE_TOKEN_ENCRYPTION_KEY.
--
-- Direct client SELECT on ciphertext is never granted.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_owned_bill_share_token_ciphertext(
    p_bill_id UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    caller_id UUID;
    encrypted_token TEXT;
BEGIN
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT b.share_token_ciphertext
      INTO encrypted_token
      FROM public.bills AS b
     WHERE b.id = p_bill_id
       AND b.owner_id = caller_id
       AND b.status IN ('active', 'completed');

    IF NOT FOUND OR encrypted_token IS NULL THEN
        RAISE EXCEPTION 'Bill not found or access denied'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN encrypted_token;
END;
$$;


-- ------------------------------------------------------------
-- 7. DISABLE LEGACY ACTIVATION RPC
--
-- Migration 001's activate_bill() does not store ciphertext.
-- New publishing must use publish_bill().
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION public.activate_bill(UUID, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;


-- ------------------------------------------------------------
-- 8. FUNCTION EXECUTION PRIVILEGES
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION public.publish_bill(
    TEXT,
    DATE,
    TEXT,
    TEXT,
    BOOLEAN,
    BOOLEAN,
    JSONB,
    TEXT,
    TEXT
)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_bill_by_share_token_hash(TEXT)
    FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_owned_bill_share_token_ciphertext(UUID)
    FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.publish_bill(
    TEXT,
    DATE,
    TEXT,
    TEXT,
    BOOLEAN,
    BOOLEAN,
    JSONB,
    TEXT,
    TEXT
)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_bill_by_share_token_hash(TEXT)
TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_owned_bill_share_token_ciphertext(UUID)
TO authenticated;


-- ------------------------------------------------------------
-- 9. COMMENTS
-- ------------------------------------------------------------

COMMENT ON FUNCTION public.publish_bill(
    TEXT, DATE, TEXT, TEXT, BOOLEAN, BOOLEAN, JSONB, TEXT, TEXT
) IS
    'Atomically creates and publishes an owned bill, participants, token hash, and encrypted token.';

COMMENT ON FUNCTION public.get_bill_by_share_token_hash(TEXT) IS
    'Returns a safe Participant DTO for an Active or Completed bill using its SHA-256 share-token hash.';

COMMENT ON FUNCTION public.get_owned_bill_share_token_ciphertext(UUID) IS
    'Returns encrypted share-token data only to the authenticated bill owner.';

COMMIT;
