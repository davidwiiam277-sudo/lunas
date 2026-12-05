-- =========================================================
-- 019: FIX BILL PAYMENT LIFECYCLE
-- LUNAS
--
-- Fixes:
-- 1. Keep share_token_hash when bill is completed.
-- 2. Automatically complete bill when all payments are Paid.
-- 3. Allow organizer payment correction.
-- 4. Allow deletion of active and completed bills.
-- 5. Preserve R2 cleanup queue.
-- =========================================================


-- =========================================================
-- 1. REVIEW PARTICIPANT PAYMENT PROOF
-- =========================================================

CREATE OR REPLACE FUNCTION public.review_participant_payment_proof(
    p_bill_id UUID,
    p_proof_id UUID,
    p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner_id UUID;
    v_bill_status TEXT;
    v_participant_id UUID;
    v_storage_path TEXT;
    v_proof_status TEXT;
    v_bill_completed BOOLEAN := FALSE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
    END IF;

    IF p_decision NOT IN ('accept', 'reject') THEN
        RAISE EXCEPTION 'INVALID_DECISION';
    END IF;

    SELECT b.owner_id, b.status
    INTO v_owner_id, v_bill_status
    FROM public.bills b
    WHERE b.id = p_bill_id
    FOR UPDATE;

    IF v_owner_id IS NULL OR v_owner_id <> auth.uid() THEN
        RAISE EXCEPTION 'BILL_NOT_FOUND_OR_FORBIDDEN';
    END IF;

    IF v_bill_status <> 'active' THEN
        RAISE EXCEPTION 'BILL_NOT_ACTIVE';
    END IF;

    SELECT
        pp.participant_id,
        pp.storage_path,
        pp.status
    INTO
        v_participant_id,
        v_storage_path,
        v_proof_status
    FROM public.payment_proofs pp
    WHERE pp.id = p_proof_id
      AND pp.bill_id = p_bill_id
    FOR UPDATE;

    IF v_participant_id IS NULL THEN
        RAISE EXCEPTION 'PROOF_NOT_FOUND';
    END IF;

    IF v_proof_status <> 'Waiting Confirmation' THEN
        RAISE EXCEPTION 'PROOF_ALREADY_REVIEWED';
    END IF;

    IF p_decision = 'accept' THEN

        UPDATE public.payment_proofs
        SET
            status = 'Accepted',
            reviewed_at = NOW()
        WHERE id = p_proof_id
          AND bill_id = p_bill_id;

        UPDATE public.participant_payments
        SET
            status = 'Paid',
            paid_at = COALESCE(paid_at, NOW())
        WHERE bill_id = p_bill_id
          AND participant_id = v_participant_id
          AND status = 'Waiting Confirmation';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'PARTICIPANT_PAYMENT_NOT_WAITING';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.participant_payments pp
            WHERE pp.bill_id = p_bill_id
              AND pp.status <> 'Paid'
        ) THEN
            UPDATE public.bills
            SET
                status = 'completed',
                completed_at = COALESCE(completed_at, NOW())
            WHERE id = p_bill_id;

            v_bill_completed := TRUE;
        END IF;

    ELSE

        DELETE FROM public.payment_proofs
        WHERE id = p_proof_id
          AND bill_id = p_bill_id;

        UPDATE public.participant_payments
        SET
            status = 'Unpaid',
            confirmed_at = NULL,
            paid_at = NULL
        WHERE bill_id = p_bill_id
          AND participant_id = v_participant_id;

    END IF;

    RETURN JSONB_BUILD_OBJECT(
        'billId', p_bill_id,
        'proofId', p_proof_id,
        'participantId', v_participant_id,
        'decision', p_decision,
        'storagePath', v_storage_path,
        'billCompleted', v_bill_completed
    );
END;
$$;

REVOKE ALL
ON FUNCTION public.review_participant_payment_proof(UUID, UUID, TEXT)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.review_participant_payment_proof(UUID, UUID, TEXT)
TO authenticated;


-- =========================================================
-- 2. ORGANIZER MARK PARTICIPANT / ALL AS PAID
-- =========================================================

CREATE OR REPLACE FUNCTION public.organizer_mark_participant_paid(
    p_bill_id UUID,
    p_participant_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_bill_status TEXT;
    v_updated_count INTEGER := 0;
    v_unpaid_count INTEGER := 0;
    v_completed BOOLEAN := FALSE;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    SELECT b.status
    INTO v_bill_status
    FROM public.bills b
    WHERE b.id = p_bill_id
      AND b.owner_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status <> 'active' THEN
        RAISE EXCEPTION 'Only active bills can be manually marked as paid';
    END IF;

    IF p_participant_id IS NOT NULL THEN

        UPDATE public.participant_payments
        SET
            status = 'Paid',
            paid_at = COALESCE(paid_at, NOW()),
            confirmed_at = COALESCE(confirmed_at, NOW())
        WHERE bill_id = p_bill_id
          AND participant_id = p_participant_id;

        GET DIAGNOSTICS v_updated_count = ROW_COUNT;

        IF v_updated_count = 0 THEN
            RAISE EXCEPTION 'Participant payment not found';
        END IF;

        UPDATE public.payment_proofs
        SET
            status = 'Accepted',
            reviewed_at = COALESCE(reviewed_at, NOW())
        WHERE bill_id = p_bill_id
          AND participant_id = p_participant_id
          AND status = 'Waiting Confirmation';

    ELSE

        UPDATE public.participant_payments
        SET
            status = 'Paid',
            paid_at = COALESCE(paid_at, NOW()),
            confirmed_at = COALESCE(confirmed_at, NOW())
        WHERE bill_id = p_bill_id
          AND status <> 'Paid';

        GET DIAGNOSTICS v_updated_count = ROW_COUNT;

        UPDATE public.payment_proofs
        SET
            status = 'Accepted',
            reviewed_at = COALESCE(reviewed_at, NOW())
        WHERE bill_id = p_bill_id
          AND status = 'Waiting Confirmation';

    END IF;

    SELECT COUNT(*)
    INTO v_unpaid_count
    FROM public.participant_payments
    WHERE bill_id = p_bill_id
      AND status <> 'Paid';

    IF v_unpaid_count = 0 THEN

        UPDATE public.bills
        SET
            status = 'completed',
            completed_at = COALESCE(completed_at, NOW())
        WHERE id = p_bill_id
          AND owner_id = v_user_id;

        v_completed := TRUE;

    END IF;

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'billId', p_bill_id,
        'participantId', p_participant_id,
        'updatedCount', v_updated_count,
        'completed', v_completed,
        'unpaidCount', v_unpaid_count
    );
END;
$$;

REVOKE ALL
ON FUNCTION public.organizer_mark_participant_paid(UUID, UUID)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.organizer_mark_participant_paid(UUID, UUID)
TO authenticated;


-- =========================================================
-- 3. ORGANIZER CORRECT PARTICIPANT PAYMENT
-- PAID -> UNPAID
-- =========================================================

CREATE OR REPLACE FUNCTION public.organizer_correct_participant_payment(
    p_bill_id UUID,
    p_participant_id UUID,
    p_share_token_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_bill_status TEXT;
    v_updated_count INTEGER := 0;
    v_storage_paths TEXT[] := '{}';
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    IF p_share_token_hash IS NULL
       OR LENGTH(p_share_token_hash) <> 64
       OR p_share_token_hash !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'Invalid share token hash';
    END IF;

    SELECT b.status
    INTO v_bill_status
    FROM public.bills b
    WHERE b.id = p_bill_id
      AND b.owner_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status <> 'completed' THEN
        RAISE EXCEPTION 'Only completed bills can be corrected';
    END IF;

    UPDATE public.participant_payments
    SET
        status = 'Unpaid',
        paid_at = NULL,
        confirmed_at = NULL
    WHERE bill_id = p_bill_id
      AND participant_id = p_participant_id
      AND status = 'Paid';

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        RAISE EXCEPTION 'Paid participant payment not found';
    END IF;

    SELECT COALESCE(ARRAY_AGG(storage_path), '{}')
    INTO v_storage_paths
    FROM public.payment_proofs
    WHERE bill_id = p_bill_id
      AND participant_id = p_participant_id;

    DELETE FROM public.payment_proofs
    WHERE bill_id = p_bill_id
      AND participant_id = p_participant_id;

    UPDATE public.bills
    SET
        status = 'active',
        share_token_hash = p_share_token_hash,
        completed_at = NULL
    WHERE id = p_bill_id
      AND owner_id = v_user_id;

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'billId', p_bill_id,
        'participantId', p_participant_id,
        'billStatus', 'active',
        'paymentStatus', 'Unpaid',
        'shareLinkReactivated', TRUE,
        'storagePaths', TO_JSONB(v_storage_paths)
    );
END;
$$;

REVOKE ALL
ON FUNCTION public.organizer_correct_participant_payment(UUID, UUID, TEXT)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.organizer_correct_participant_payment(UUID, UUID, TEXT)
TO authenticated;


-- =========================================================
-- 4. DELETE BILL WITH STORAGE CLEANUP
-- ALLOW DRAFT, ACTIVE, COMPLETED
-- =========================================================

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
    FROM public.bills b
    WHERE b.id = p_bill_id
    FOR UPDATE;

    IF NOT FOUND OR v_bill_owner <> v_user_id THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status NOT IN ('draft', 'active', 'completed') THEN
        RAISE EXCEPTION 'Bill status cannot be deleted';
    END IF;

    INSERT INTO public.storage_cleanup_jobs (
        owner_id,
        source_bill_id,
        storage_path
    )
    SELECT
        v_user_id,
        p_bill_id,
        pp.storage_path
    FROM public.payment_proofs pp
    WHERE pp.bill_id = p_bill_id
      AND pp.storage_path IS NOT NULL
      AND BTRIM(pp.storage_path) <> ''
    ON CONFLICT (storage_path) DO NOTHING;

    GET DIAGNOSTICS v_queued_count = ROW_COUNT;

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

REVOKE ALL
ON FUNCTION public.delete_bill_with_cleanup(UUID)
FROM PUBLIC, anon, service_role;

GRANT EXECUTE
ON FUNCTION public.delete_bill_with_cleanup(UUID)
TO authenticated;