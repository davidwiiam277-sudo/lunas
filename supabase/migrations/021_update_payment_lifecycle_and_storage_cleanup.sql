
-- ============================================================
-- 021_update_payment_lifecycle_and_storage_cleanup.sql
--
-- Final payment lifecycle + durable R2 cleanup integration.
--
-- Preserves:
--   - Migration 016 storage_cleanup_jobs schema and worker RPCs
--   - Migration 019 payment lifecycle RPC signatures
--   - Migration 020 completed-bill correction GUC:
--       app.lunas_completed_bill_correction
--   - Existing bills_guard_updates trigger
--
-- Does NOT create or replace any trigger.
-- ============================================================


-- ============================================================
-- 1. ORGANIZER MARK PARTICIPANT PAID / MARK AS DONE
--
-- p_participant_id supplied:
--   Mark only that participant as Paid.
--   Bill remains Active.
--
-- p_participant_id NULL:
--   Explicit Mark as Done.
--   Mark all non-organizer participants as Paid.
--   Accept pending proofs without deleting them.
--   Set bill to Completed.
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


    -- --------------------------------------------------------
    -- A. Individual participant: Mark as Paid
    -- --------------------------------------------------------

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

        -- Accept any pending proof for this participant.
        -- Preserve proof metadata and R2 files.
        UPDATE public.payment_proofs AS proof
        SET
            status = 'Accepted',
            reviewed_at = pg_catalog.now()
        WHERE proof.bill_id = p_bill_id
          AND proof.participant_id = p_participant_id
          AND proof.status = 'Waiting Confirmation';

        -- Deliberately do not complete the bill here.
        SELECT COUNT(*)::INTEGER
        INTO v_unpaid_count
        FROM public.participant_payments AS pp
        JOIN public.participants AS p
          ON p.bill_id = pp.bill_id
         AND p.id = pp.participant_id
        WHERE pp.bill_id = p_bill_id
          AND p.is_organizer = FALSE
          AND pp.status <> 'Paid';

        RETURN pg_catalog.jsonb_build_object(
            'success', TRUE,
            'billId', p_bill_id,
            'participantId', p_participant_id,
            'updatedCount', v_updated_count,
            'completed', FALSE,
            'unpaidCount', v_unpaid_count
        );
    END IF;


    -- --------------------------------------------------------
    -- B. Explicit Mark as Done
    -- --------------------------------------------------------

    -- Prevent completing a bill with a participant who has no
    -- corresponding payment row.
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

    -- Mark every non-organizer participant as Paid.
    UPDATE public.participant_payments AS pp
    SET
        status = 'Paid',
        paid_at = COALESCE(pp.paid_at, pg_catalog.now())
    FROM public.participants AS p
    WHERE pp.bill_id = p_bill_id
      AND pp.participant_id = p.id
      AND p.bill_id = p_bill_id
      AND p.is_organizer = FALSE
      AND pp.status <> 'Paid';

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    -- Accept pending proofs but preserve them for Organizer review.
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

    -- Explicitly complete the bill.
    UPDATE public.bills
    SET
        status = 'completed',
        completed_at = pg_catalog.now()
    WHERE id = p_bill_id
      AND owner_id = v_user_id
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unable to complete bill';
    END IF;

    v_completed := TRUE;

    SELECT COUNT(*)::INTEGER
    INTO v_unpaid_count
    FROM public.participant_payments AS pp
    JOIN public.participants AS p
      ON p.bill_id = pp.bill_id
     AND p.id = pp.participant_id
    WHERE pp.bill_id = p_bill_id
      AND p.is_organizer = FALSE
      AND pp.status <> 'Paid';

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'billId', p_bill_id,
        'participantId', NULL,
        'updatedCount', v_updated_count,
        'completed', v_completed,
        'unpaidCount', v_unpaid_count
    );
END;
$function$;


-- ============================================================
-- 2. REVIEW PARTICIPANT PAYMENT PROOF
--
-- Accept:
--   Set payment to Paid.
--   Preserve proof.
--   Do not auto-complete bill.
--
-- Reject:
--   Queue R2 file for cleanup.
--   Delete proof metadata.
--   Reset payment to Unpaid.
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
    v_user_id UUID;
    v_bill_owner UUID;
    v_bill_status TEXT;
    v_participant_id UUID;
    v_storage_path TEXT;
    v_proof_status TEXT;
    v_updated_count INTEGER := 0;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    IF p_bill_id IS NULL OR p_proof_id IS NULL THEN
        RAISE EXCEPTION 'Bill ID and proof ID are required';
    END IF;

    IF p_decision IS NULL
       OR p_decision NOT IN ('accept', 'reject')
    THEN
        RAISE EXCEPTION 'Invalid proof decision';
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
        RAISE EXCEPTION 'Only active bills can review payment proofs';
    END IF;

    SELECT
        proof.participant_id,
        proof.storage_path,
        proof.status
    INTO
        v_participant_id,
        v_storage_path,
        v_proof_status
    FROM public.payment_proofs AS proof
    JOIN public.participants AS p
      ON p.bill_id = proof.bill_id
     AND p.id = proof.participant_id
    WHERE proof.id = p_proof_id
      AND proof.bill_id = p_bill_id
      AND p.is_organizer = FALSE
    FOR UPDATE OF proof;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment proof not found';
    END IF;

    IF v_proof_status <> 'Waiting Confirmation' THEN
        RAISE EXCEPTION 'Payment proof is no longer awaiting confirmation';
    END IF;


    -- --------------------------------------------------------
    -- A. Accept proof
    -- --------------------------------------------------------

    IF p_decision = 'accept' THEN

        UPDATE public.payment_proofs
        SET
            status = 'Accepted',
            reviewed_at = pg_catalog.now()
        WHERE id = p_proof_id
          AND bill_id = p_bill_id;

        UPDATE public.participant_payments AS pp
        SET
            status = 'Paid',
            paid_at = COALESCE(pp.paid_at, pg_catalog.now())
        WHERE pp.bill_id = p_bill_id
          AND pp.participant_id = v_participant_id;

        GET DIAGNOSTICS v_updated_count = ROW_COUNT;

        IF v_updated_count = 0 THEN
            RAISE EXCEPTION 'Participant payment record not found';
        END IF;

        -- No automatic bill completion.
        RETURN pg_catalog.jsonb_build_object(
            'success', TRUE,
            'decision', 'accept',
            'billId', p_bill_id,
            'proofId', p_proof_id,
            'participantId', v_participant_id,
            'paymentStatus', 'Paid',
            'completed', FALSE
        );
    END IF;


    -- --------------------------------------------------------
    -- B. Reject proof
    -- --------------------------------------------------------

    -- Queue the R2 object before deleting proof metadata.
    INSERT INTO public.storage_cleanup_jobs (
        owner_id,
        source_bill_id,
        storage_path
    )
    VALUES (
        v_user_id,
        p_bill_id,
        v_storage_path
    )
    ON CONFLICT (storage_path) DO NOTHING;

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

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        RAISE EXCEPTION 'Participant payment record not found';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'decision', 'reject',
        'billId', p_bill_id,
        'proofId', p_proof_id,
        'participantId', v_participant_id,
        'paymentStatus', 'Unpaid',
        'storagePath', v_storage_path,
        'storageCleanupQueued', TRUE,
        'completed', FALSE
    );
END;
$function$;


-- ============================================================
-- 3. CORRECT PARTICIPANT PAYMENT
--
-- Supports Active and Completed bills.
--
-- Active:
--   Set selected Paid participant to Unpaid.
--   Keep bill Active and share link unchanged.
--
-- Completed:
--   Set selected Paid participant to Unpaid.
--   Reactivate bill through migration 020 GUC authorization.
--   Restore share token hash.
--
-- Both:
--   Queue proof files before deleting proof metadata.
-- ============================================================

CREATE OR REPLACE FUNCTION public.organizer_correct_participant_payment(
    p_bill_id UUID,
    p_participant_id UUID,
    p_share_token_hash TEXT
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
    v_storage_paths TEXT[] := '{}'::TEXT[];
    v_share_link_reactivated BOOLEAN := FALSE;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    IF p_bill_id IS NULL OR p_participant_id IS NULL THEN
        RAISE EXCEPTION 'Bill ID and participant ID are required';
    END IF;

    IF p_share_token_hash IS NULL
       OR pg_catalog.length(p_share_token_hash) <> 64
       OR p_share_token_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid share token hash';
    END IF;

    SELECT b.owner_id, b.status
    INTO v_bill_owner, v_bill_status
    FROM public.bills AS b
    WHERE b.id = p_bill_id
    FOR UPDATE;

    IF NOT FOUND OR v_bill_owner IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status NOT IN ('active', 'completed') THEN
        RAISE EXCEPTION 'Only active or completed bills can be corrected';
    END IF;

    -- Only a non-organizer participant with Paid status can be corrected.
    UPDATE public.participant_payments AS pp
    SET
        status = 'Unpaid',
        paid_at = NULL,
        confirmed_at = NULL
    FROM public.participants AS p
    WHERE pp.bill_id = p_bill_id
      AND pp.participant_id = p_participant_id
      AND p.bill_id = p_bill_id
      AND p.id = pp.participant_id
      AND p.is_organizer = FALSE
      AND pp.status = 'Paid';

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        RAISE EXCEPTION 'Paid participant payment not found';
    END IF;

    -- Collect proof paths before deleting metadata.
    SELECT COALESCE(
        pg_catalog.array_agg(proof.storage_path),
        '{}'::TEXT[]
    )
    INTO v_storage_paths
    FROM public.payment_proofs AS proof
    WHERE proof.bill_id = p_bill_id
      AND proof.participant_id = p_participant_id;

    -- Queue every proof file for durable cleanup.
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

    -- Remove proof metadata after paths have been queued.
    DELETE FROM public.payment_proofs
    WHERE bill_id = p_bill_id
      AND participant_id = p_participant_id;

    -- Reactivate only if the bill was Completed.
    IF v_bill_status = 'completed' THEN

        -- Exact transaction-local GUC from migration 020.
        PERFORM pg_catalog.set_config(
            'app.lunas_completed_bill_correction',
            p_bill_id::TEXT,
            TRUE
        );

        UPDATE public.bills
        SET
            status = 'active',
            share_token_hash = p_share_token_hash,
            completed_at = NULL
        WHERE id = p_bill_id
          AND owner_id = v_user_id
          AND status = 'completed';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Unable to reactivate completed bill';
        END IF;

        -- Clear temporary authorization.
        PERFORM pg_catalog.set_config(
            'app.lunas_completed_bill_correction',
            '',
            TRUE
        );

        v_share_link_reactivated := TRUE;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'billId', p_bill_id,
        'participantId', p_participant_id,
        'billStatus', 'active',
        'paymentStatus', 'Unpaid',
        'shareLinkReactivated', v_share_link_reactivated,
        'storagePaths', pg_catalog.to_jsonb(v_storage_paths),
        'storageCleanupQueued', TRUE
    );
END;
$function$;


-- ============================================================
-- 4. DELETE BILL + QUEUE ALL PROOF FILES
--
-- Allows Draft, Active, and Completed bills.
-- Keeps cleanup jobs after bill and proof metadata deletion.
-- ============================================================

CREATE OR REPLACE FUNCTION public.delete_bill_with_cleanup(
    p_bill_id UUID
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

    IF NOT FOUND OR v_bill_owner IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'Bill not found or access denied';
    END IF;

    IF v_bill_status NOT IN ('draft', 'active', 'completed') THEN
        RAISE EXCEPTION 'Bill cannot be deleted in its current status';
    END IF;

    -- Preserve proof paths before cascading proof metadata deletion.
    INSERT INTO public.storage_cleanup_jobs (
        owner_id,
        source_bill_id,
        storage_path
    )
    SELECT
        v_user_id,
        p_bill_id,
        proof.storage_path
    FROM public.payment_proofs AS proof
    WHERE proof.bill_id = p_bill_id
      AND proof.storage_path IS NOT NULL
      AND pg_catalog.btrim(proof.storage_path) <> ''
    ON CONFLICT (storage_path) DO NOTHING;

    GET DIAGNOSTICS v_queued_count = ROW_COUNT;

    DELETE FROM public.bills
    WHERE id = p_bill_id
      AND owner_id = v_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unable to delete bill';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'billId', p_bill_id,
        'queuedCount', v_queued_count
    );
END;
$function$;


-- ============================================================
-- 5. RPC PERMISSIONS
-- ============================================================

REVOKE ALL ON FUNCTION public.organizer_mark_participant_paid(UUID, UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.organizer_mark_participant_paid(UUID, UUID)
TO authenticated;


REVOKE ALL ON FUNCTION public.review_participant_payment_proof(UUID, UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.review_participant_payment_proof(UUID, UUID, TEXT)
TO authenticated;


REVOKE ALL ON FUNCTION public.organizer_correct_participant_payment(UUID, UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.organizer_correct_participant_payment(UUID, UUID, TEXT)
TO authenticated;


REVOKE ALL ON FUNCTION public.delete_bill_with_cleanup(UUID)
FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.delete_bill_with_cleanup(UUID)
TO authenticated;


-- Keep the legacy delete RPC disabled.
REVOKE EXECUTE ON FUNCTION public.delete_bill(UUID)
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- END OF MIGRATION 021
-- ============================================================
