
-- ============================================================
-- 025_fix_auto_complete_bill.sql
--
-- Fixes:
-- 1. Auto-complete when the last participant becomes Paid.
-- 2. Support the RPC called by the participant confirmation API.
-- 3. Preserve proof cleanup queue on rejection.
-- 4. Disable share token when bill becomes Completed.
-- 5. Preserve existing correction and storage cleanup behavior.
--
-- Does not create or replace triggers.
-- ============================================================


-- ============================================================
-- HELPER: AUTO-COMPLETE BILL
--
-- A bill can complete only when:
-- - It has at least one non-organizer participant.
-- - Every non-organizer has a payment record.
-- - Every non-organizer payment is Paid.
-- ============================================================

CREATE OR REPLACE FUNCTION public.try_complete_bill(
    p_bill_id UUID,
    p_owner_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_participant_count INTEGER := 0;
    v_missing_payment_count INTEGER := 0;
    v_unpaid_count INTEGER := 0;
BEGIN
    SELECT COUNT(*)::INTEGER
    INTO v_participant_count
    FROM public.participants AS p
    WHERE p.bill_id = p_bill_id
      AND p.is_organizer = FALSE;

    IF v_participant_count = 0 THEN
        RETURN FALSE;
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_missing_payment_count
    FROM public.participants AS p
    LEFT JOIN public.participant_payments AS pp
      ON pp.bill_id = p.bill_id
     AND pp.participant_id = p.id
    WHERE p.bill_id = p_bill_id
      AND p.is_organizer = FALSE
      AND pp.id IS NULL;

    IF v_missing_payment_count > 0 THEN
        RETURN FALSE;
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_unpaid_count
    FROM public.participant_payments AS pp
    JOIN public.participants AS p
      ON p.bill_id = pp.bill_id
     AND p.id = pp.participant_id
    WHERE pp.bill_id = p_bill_id
      AND p.is_organizer = FALSE
      AND pp.status IS DISTINCT FROM 'Paid';

    IF v_unpaid_count > 0 THEN
        RETURN FALSE;
    END IF;

    UPDATE public.bills
    SET
        status = 'completed',
        completed_at = COALESCE(completed_at, pg_catalog.now()),
        share_token_hash = NULL
    WHERE id = p_bill_id
      AND owner_id = p_owner_id
      AND status = 'active';

    RETURN FOUND;
END;
$function$;


-- ============================================================
-- 1. ORGANIZER MARK PARTICIPANT PAID / MARK AS DONE
-- ============================================================

CREATE OR REPLACE FUNCTION public.organizer_mark_participant_paid(
    p_bill_id UUID,
    p_participant_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user_id UUID;
    v_bill_owner UUID;
    v_bill_status TEXT;
    v_updated_count INTEGER := 0;
    v_unpaid_count INTEGER := 0;
    v_missing_payment_count INTEGER := 0;
    v_completed BOOLEAN := FALSE;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    IF p_bill_id IS NULL THEN
        RAISE EXCEPTION 'Bill ID is required';
    END IF;

    SELECT b.owner_id, b.status
    INTO v_bill_owner, v_bill_status
    FROM public.bills AS b
    WHERE b.id = p_bill_id
    FOR UPDATE;

    IF NOT FOUND OR v_bill_owner IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status <> 'active' THEN
        RAISE EXCEPTION 'Only active bills can be updated';
    END IF;


    -- A. Mark one participant as Paid.
    IF p_participant_id IS NOT NULL THEN

        UPDATE public.participant_payments AS pp
        SET
            status = 'Paid',
            paid_at = COALESCE(pp.paid_at, pg_catalog.now())
        FROM public.participants AS p
        WHERE pp.bill_id = p_bill_id
          AND pp.participant_id = p_participant_id
          AND p.bill_id = p_bill_id
          AND p.id = pp.participant_id
          AND p.is_organizer = FALSE;

        GET DIAGNOSTICS v_updated_count = ROW_COUNT;

        IF v_updated_count = 0 THEN
            RAISE EXCEPTION 'Unpaid participant payment not found';
        END IF;

        UPDATE public.payment_proofs AS proof
        SET
            status = 'Accepted',
            reviewed_at = pg_catalog.now()
        WHERE proof.bill_id = p_bill_id
          AND proof.participant_id = p_participant_id
          AND proof.status = 'Waiting Confirmation';

        -- Check whether all participants are now Paid.
        v_completed := public.try_complete_bill(
            p_bill_id,
            v_user_id
        );

    ELSE

        -- B. Explicit Mark as Done.

        SELECT COUNT(*)::INTEGER
        INTO v_missing_payment_count
        FROM public.participants AS p
        LEFT JOIN public.participant_payments AS pp
          ON pp.bill_id = p.bill_id
         AND pp.participant_id = p.id
        WHERE p.bill_id = p_bill_id
          AND p.is_organizer = FALSE
          AND pp.id IS NULL;

        IF v_missing_payment_count > 0 THEN
            RAISE EXCEPTION
                'Cannot complete bill: participant payment records are missing';
        END IF;

        UPDATE public.participant_payments AS pp
        SET
            status = 'Paid',
            paid_at = COALESCE(pp.paid_at, pg_catalog.now())
        FROM public.participants AS p
        WHERE pp.bill_id = p_bill_id
          AND pp.participant_id = p.id
          AND p.bill_id = p_bill_id
          AND p.is_organizer = FALSE
          AND pp.status IS DISTINCT FROM 'Paid';

        GET DIAGNOSTICS v_updated_count = ROW_COUNT;

        UPDATE public.payment_proofs AS proof
        SET
            status = 'Accepted',
            reviewed_at = pg_catalog.now()
        FROM public.participants AS p
        WHERE proof.bill_id = p_bill_id
          AND proof.participant_id = p.id
          AND p.bill_id = p_bill_id
          AND p.is_organizer = FALSE
          AND proof.status = 'Waiting Confirmation';

        v_completed := public.try_complete_bill(
            p_bill_id,
            v_user_id
        );

        IF NOT v_completed THEN
            RAISE EXCEPTION 'Unable to complete bill';
        END IF;
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_unpaid_count
    FROM public.participant_payments AS pp
    JOIN public.participants AS p
      ON p.bill_id = pp.bill_id
     AND p.id = pp.participant_id
    WHERE pp.bill_id = p_bill_id
      AND p.is_organizer = FALSE
      AND pp.status IS DISTINCT FROM 'Paid';

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'billId', p_bill_id,
        'participantId', p_participant_id,
        'updatedCount', v_updated_count,
        'completed', v_completed,
        'unpaidCount', v_unpaid_count
    );
END;
$function$;


-- ============================================================
-- 2. REVIEW PARTICIPANT PAYMENT CONFIRMATION
--
-- This is the RPC name used by the participant confirmation API.
--
-- Accept:
--   Set payment to Paid.
--   Preserve proof.
--   Auto-complete when all participants are Paid.
--
-- Reject:
--   Queue proof files for R2 cleanup.
--   Delete proof metadata.
--   Reset payment to Unpaid.
-- ============================================================

CREATE OR REPLACE FUNCTION public.review_participant_payment_confirmation(
    p_bill_id UUID,
    p_participant_id UUID,
    p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user_id UUID;
    v_bill_owner UUID;
    v_bill_status TEXT;
    v_participant_exists BOOLEAN := FALSE;
    v_payment_status TEXT;
    v_updated_count INTEGER := 0;
    v_storage_paths TEXT[] := '{}'::TEXT[];
    v_completed BOOLEAN := FALSE;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    IF p_bill_id IS NULL OR p_participant_id IS NULL THEN
        RAISE EXCEPTION 'Bill ID and participant ID are required';
    END IF;

    IF p_decision IS NULL
       OR p_decision NOT IN ('accept', 'reject')
    THEN
        RAISE EXCEPTION 'Invalid payment decision';
    END IF;

    SELECT b.owner_id, b.status
    INTO v_bill_owner, v_bill_status
    FROM public.bills AS b
    WHERE b.id = p_bill_id
    FOR UPDATE;

    IF NOT FOUND OR v_bill_owner IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status <> 'active' THEN
        RAISE EXCEPTION 'Only active bills can review payment confirmations';
    END IF;

    SELECT
        p.id IS NOT NULL,
        pp.status
    INTO
        v_participant_exists,
        v_payment_status
    FROM public.participants AS p
    LEFT JOIN public.participant_payments AS pp
      ON pp.bill_id = p.bill_id
     AND pp.participant_id = p.id
    WHERE p.bill_id = p_bill_id
      AND p.id = p_participant_id
      AND p.is_organizer = FALSE
    FOR UPDATE OF p;

    IF NOT FOUND OR NOT v_participant_exists THEN
        RAISE EXCEPTION 'Participant not found';
    END IF;

    IF v_payment_status IS DISTINCT FROM 'Waiting Confirmation' THEN
        RAISE EXCEPTION 'Payment is no longer awaiting confirmation';
    END IF;


    -- A. Accept confirmation.
    IF p_decision = 'accept' THEN

        UPDATE public.payment_proofs
        SET
            status = 'Accepted',
            reviewed_at = pg_catalog.now()
        WHERE bill_id = p_bill_id
          AND participant_id = p_participant_id
          AND status = 'Waiting Confirmation';

        UPDATE public.participant_payments
        SET
            status = 'Paid',
            paid_at = COALESCE(paid_at, pg_catalog.now())
        WHERE bill_id = p_bill_id
          AND participant_id = p_participant_id
          AND status = 'Waiting Confirmation';

        GET DIAGNOSTICS v_updated_count = ROW_COUNT;

        IF v_updated_count = 0 THEN
            RAISE EXCEPTION 'Participant payment is no longer awaiting confirmation';
        END IF;

        v_completed := public.try_complete_bill(
            p_bill_id,
            v_user_id
        );

        RETURN pg_catalog.jsonb_build_object(
            'success', TRUE,
            'decision', 'accept',
            'billId', p_bill_id,
            'participantId', p_participant_id,
            'paymentStatus', 'Paid',
            'completed', v_completed
        );
    END IF;


    -- B. Reject confirmation.
    -- Proof is optional, so rejection remains valid even if no
    -- proof record exists.

    SELECT COALESCE(
        pg_catalog.array_agg(proof.storage_path),
        '{}'::TEXT[]
    )
    INTO v_storage_paths
    FROM public.payment_proofs AS proof
    WHERE proof.bill_id = p_bill_id
      AND proof.participant_id = p_participant_id;

    INSERT INTO public.storage_cleanup_jobs (
        owner_id,
        source_bill_id,
        storage_path
    )
    SELECT
        v_user_id,
        p_bill_id,
        paths.storage_path
    FROM pg_catalog.unnest(v_storage_paths) AS paths(storage_path)
    WHERE paths.storage_path IS NOT NULL
      AND pg_catalog.btrim(paths.storage_path) <> ''
    ON CONFLICT (storage_path) DO NOTHING;

    DELETE FROM public.payment_proofs
    WHERE bill_id = p_bill_id
      AND participant_id = p_participant_id;

    UPDATE public.participant_payments
    SET
        status = 'Unpaid',
        confirmed_at = NULL,
        paid_at = NULL
    WHERE bill_id = p_bill_id
      AND participant_id = p_participant_id
      AND status = 'Waiting Confirmation';

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        RAISE EXCEPTION 'Participant payment could not be reset';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'decision', 'reject',
        'billId', p_bill_id,
        'participantId', p_participant_id,
        'paymentStatus', 'Unpaid',
        'storageCleanupQueued', TRUE,
        'completed', FALSE
    );
END;
$function$;


-- ============================================================
-- 3. KEEP LEGACY PROOF-BASED RPC CONSISTENT
--
-- This wrapper supports any existing caller that still sends
-- p_proof_id instead of p_participant_id.
-- ============================================================

CREATE OR REPLACE FUNCTION public.review_participant_payment_proof(
    p_bill_id UUID,
    p_proof_id UUID,
    p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_participant_id UUID;
    v_result JSONB;
BEGIN
    SELECT proof.participant_id
    INTO v_participant_id
    FROM public.payment_proofs AS proof
    WHERE proof.id = p_proof_id
      AND proof.bill_id = p_bill_id
      AND proof.status = 'Waiting Confirmation'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment proof not found or already reviewed';
    END IF;

    v_result := public.review_participant_payment_confirmation(
        p_bill_id,
        v_participant_id,
        p_decision
    );

    RETURN v_result || pg_catalog.jsonb_build_object(
        'proofId', p_proof_id
    );
END;
$function$;


-- ============================================================
-- 4. RPC PERMISSIONS
-- ============================================================

REVOKE ALL
ON FUNCTION public.try_complete_bill(UUID, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.try_complete_bill(UUID, UUID)
TO service_role;


REVOKE ALL
ON FUNCTION public.organizer_mark_participant_paid(UUID, UUID)
FROM PUBLIC, anon;

GRANT EXECUTE
ON FUNCTION public.organizer_mark_participant_paid(UUID, UUID)
TO authenticated;


REVOKE ALL
ON FUNCTION public.review_participant_payment_confirmation(UUID, UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE
ON FUNCTION public.review_participant_payment_confirmation(UUID, UUID, TEXT)
TO authenticated;


REVOKE ALL
ON FUNCTION public.review_participant_payment_proof(UUID, UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE
ON FUNCTION public.review_participant_payment_proof(UUID, UUID, TEXT)
TO authenticated;


-- ============================================================
-- END OF MIGRATION 025
-- ============================================================
