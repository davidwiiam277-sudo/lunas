
-- 020_fix_completed_bill_correction_guard.sql
--
-- Allow only the organizer correction RPC to reactivate a completed bill.
-- All other updates to completed bills remain blocked.

CREATE OR REPLACE FUNCTION public.guard_bill_updates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_correction_bill_id TEXT;
    v_is_authorized_correction BOOLEAN := FALSE;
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
$function$;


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
       OR p_share_token_hash !~ '^[a-f0-9]{64}$'
    THEN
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

    SELECT COALESCE(
        ARRAY_AGG(pp.storage_path),
        '{}'::TEXT[]
    )
    INTO v_storage_paths
    FROM public.payment_proofs pp
    WHERE pp.bill_id = p_bill_id
      AND pp.participant_id = p_participant_id;

    DELETE FROM public.payment_proofs
    WHERE bill_id = p_bill_id
      AND participant_id = p_participant_id;

    -- Transaction-local authorization for this exact bill.
    -- The trigger also verifies the SECURITY DEFINER execution context.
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
      AND owner_id = v_user_id;

    -- Clear the temporary authorization after the protected update.
    PERFORM pg_catalog.set_config(
        'app.lunas_completed_bill_correction',
        '',
        TRUE
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'billId', p_bill_id,
        'participantId', p_participant_id,
        'billStatus', 'active',
        'paymentStatus', 'Unpaid',
        'shareLinkReactivated', TRUE,
        'storagePaths', pg_catalog.to_jsonb(v_storage_paths)
    );
END;
$function$;
