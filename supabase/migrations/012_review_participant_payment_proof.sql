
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

  SELECT b.owner_id
  INTO v_owner_id
  FROM public.bills b
  WHERE b.id = p_bill_id
  FOR UPDATE;

  IF v_owner_id IS NULL OR v_owner_id <> auth.uid() THEN
    RAISE EXCEPTION 'BILL_NOT_FOUND_OR_FORBIDDEN';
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
    SET status = 'Accepted'
    WHERE id = p_proof_id
      AND bill_id = p_bill_id;

    UPDATE public.participant_payments
    SET
      status = 'Paid',
      paid_at = now()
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
        share_token_hash = NULL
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

  RETURN jsonb_build_object(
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
