CREATE OR REPLACE FUNCTION public.submit_participant_payment_proof(
  p_share_token_hash TEXT,
  p_participant_id UUID,
  p_storage_path TEXT,
  p_original_file_name TEXT,
  p_mime_type TEXT,
  p_file_size BIGINT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill_id UUID;
  v_payment_status TEXT;
  v_proof_id UUID;
BEGIN
  IF p_share_token_hash IS NULL
     OR length(p_share_token_hash) <> 64 THEN
    RAISE EXCEPTION 'INVALID_SHARE_TOKEN';
  END IF;

  IF p_participant_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_PARTICIPANT';
  END IF;

  IF p_storage_path IS NULL
     OR length(trim(p_storage_path)) = 0 THEN
    RAISE EXCEPTION 'INVALID_STORAGE_PATH';
  END IF;

  IF p_original_file_name IS NULL
     OR length(trim(p_original_file_name)) = 0
     OR length(p_original_file_name) > 255 THEN
    RAISE EXCEPTION 'INVALID_FILE_NAME';
  END IF;

  IF p_mime_type NOT IN (
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf'
  ) THEN
    RAISE EXCEPTION 'INVALID_FILE_TYPE';
  END IF;

  IF p_file_size IS NULL
     OR p_file_size <= 0
     OR p_file_size > 3145728 THEN
    RAISE EXCEPTION 'INVALID_FILE_SIZE';
  END IF;

  SELECT b.id
  INTO v_bill_id
  FROM public.bills b
  WHERE b.share_token_hash = p_share_token_hash
    AND b.status = 'active'
  LIMIT 1;

  IF v_bill_id IS NULL THEN
    RAISE EXCEPTION 'BILL_NOT_ACTIVE_OR_NOT_FOUND';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.participants p
    WHERE p.id = p_participant_id
      AND p.bill_id = v_bill_id
  ) THEN
    RAISE EXCEPTION 'PARTICIPANT_NOT_FOUND';
  END IF;

  SELECT pp.status
  INTO v_payment_status
  FROM public.participant_payments pp
  WHERE pp.bill_id = v_bill_id
    AND pp.participant_id = p_participant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PARTICIPANT_PAYMENT_NOT_FOUND';
  END IF;

  IF v_payment_status <> 'Unpaid' THEN
    RAISE EXCEPTION 'PAYMENT_NOT_UNPAID';
  END IF;

  INSERT INTO public.payment_proofs (
    bill_id,
    participant_id,
    storage_path,
    original_file_name,
    mime_type,
    file_size,
    status
  )
  VALUES (
    v_bill_id,
    p_participant_id,
    p_storage_path,
    p_original_file_name,
    p_mime_type,
    p_file_size,
    'Waiting Confirmation'
  )
  RETURNING id INTO v_proof_id;

  UPDATE public.participant_payments
  SET
    status = 'Waiting Confirmation',
    confirmed_at = now(),
    paid_at = NULL
  WHERE bill_id = v_bill_id
    AND participant_id = p_participant_id;

  RETURN v_proof_id;
END;
$$;

REVOKE ALL
ON FUNCTION public.submit_participant_payment_proof(
  TEXT, UUID, TEXT, TEXT, TEXT, BIGINT
)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.submit_participant_payment_proof(
  TEXT, UUID, TEXT, TEXT, TEXT, BIGINT
)
TO anon, authenticated;