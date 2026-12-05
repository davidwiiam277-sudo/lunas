-- =====================================================
-- 1. DURABLE R2 CLEANUP QUEUE
-- =====================================================

CREATE TABLE IF NOT EXISTS public.storage_cleanup_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL,
    source_bill_id UUID NOT NULL,
    storage_path TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'failed', 'completed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    claimed_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

ALTER TABLE public.storage_cleanup_jobs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.storage_cleanup_jobs
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.storage_cleanup_jobs
TO service_role;


-- =====================================================
-- 2. DELETE BILL + QUEUE STORAGE FILES
-- =====================================================

CREATE OR REPLACE FUNCTION public.delete_bill_with_cleanup(
    p_bill_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_bill_owner UUID;
    v_bill_status TEXT;
    v_queued_count INTEGER := 0;
BEGIN
    v_user_id := auth.uid();

    IF p_bill_id IS NULL THEN
        RAISE EXCEPTION 'Bill ID is required';
    END IF;

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    SELECT b.owner_id, b.status
    INTO v_bill_owner, v_bill_status
    FROM public.bills AS b
    WHERE b.id = p_bill_id
    FOR UPDATE;

    IF NOT FOUND OR v_bill_owner <> v_user_id THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status NOT IN ('draft', 'completed') THEN
        RAISE EXCEPTION 'Only draft or completed bills can be deleted';
    END IF;

    -- Simpan path file sebelum payment_proofs terhapus oleh cascade.
    INSERT INTO public.storage_cleanup_jobs (
        owner_id,
        source_bill_id,
        storage_path
    )
    SELECT
        v_user_id,
        p_bill_id,
        pp.storage_path
    FROM public.payment_proofs AS pp
    WHERE pp.bill_id = p_bill_id
      AND pp.storage_path IS NOT NULL
      AND BTRIM(pp.storage_path) <> ''
    ON CONFLICT (storage_path) DO NOTHING;

    GET DIAGNOSTICS v_queued_count = ROW_COUNT;

    -- Seluruh tabel turunan terhapus melalui ON DELETE CASCADE.
    DELETE FROM public.bills
    WHERE id = p_bill_id
      AND owner_id = v_user_id;

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'billId', p_bill_id,
        'queuedCount', v_queued_count
    );
END;
$$;


-- Matikan RPC lama agar tidak ada jalur penghapusan
-- yang melewati antrean cleanup.
REVOKE EXECUTE ON FUNCTION public.delete_bill(UUID)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_bill_with_cleanup(UUID)
FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.delete_bill_with_cleanup(UUID)
TO authenticated;


-- =====================================================
-- 3. CLAIM CLEANUP JOBS
-- =====================================================

CREATE OR REPLACE FUNCTION public.claim_storage_cleanup_jobs()
RETURNS TABLE (
    job_id UUID,
    storage_path TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH candidates AS (
        SELECT j.id
        FROM public.storage_cleanup_jobs AS j
        WHERE
            j.status IN ('pending', 'failed')
            OR (
                j.status = 'processing'
                AND j.claimed_at < NOW() - INTERVAL '5 minutes'
            )
        ORDER BY j.created_at ASC
        LIMIT 100
        FOR UPDATE SKIP LOCKED
    ),
    claimed AS (
        UPDATE public.storage_cleanup_jobs AS j
        SET
            status = 'processing',
            attempts = j.attempts + 1,
            claimed_at = NOW(),
            updated_at = NOW()
        FROM candidates AS c
        WHERE j.id = c.id
        RETURNING j.id, j.storage_path
    )
    SELECT claimed.id, claimed.storage_path
    FROM claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_storage_cleanup_jobs()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_storage_cleanup_jobs()
TO service_role;


-- =====================================================
-- 4. MARK CLEANUP JOB AS COMPLETED
-- =====================================================

CREATE OR REPLACE FUNCTION public.complete_storage_cleanup_job(
    p_job_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.storage_cleanup_jobs
    SET
        status = 'completed',
        completed_at = NOW(),
        updated_at = NOW(),
        last_error = NULL,
        claimed_at = NULL
    WHERE id = p_job_id
      AND status = 'processing';

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RETURN v_updated = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_storage_cleanup_job(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.complete_storage_cleanup_job(UUID)
TO service_role;


-- =====================================================
-- 5. RECORD CLEANUP FAILURE
-- =====================================================

CREATE OR REPLACE FUNCTION public.fail_storage_cleanup_job(
    p_job_id UUID,
    p_error TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.storage_cleanup_jobs
    SET
        status = 'failed',
        last_error = LEFT(
            COALESCE(p_error, 'Unknown storage error'),
            1000
        ),
        updated_at = NOW(),
        claimed_at = NULL
    WHERE id = p_job_id
      AND status = 'processing';

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RETURN v_updated = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.fail_storage_cleanup_job(UUID, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.fail_storage_cleanup_job(UUID, TEXT)
TO service_role;