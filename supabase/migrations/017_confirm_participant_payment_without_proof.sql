
CREATE OR REPLACE FUNCTION public.submit_participant_payment_confirmation(
  p_share_token_hash TEXT,
  p_participant_id UUID
)
RETURNS JSONB
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill_id UUID;
  v_payment_data JSONB;
  v_updated_count INTEGER := 0;
  v_confirmed_at TIMESTAMPTZ;
BEGIN
  IF p_share_token_hash IS NULL
     OR length(p_share_token_hash) <> 64 THEN
    RAISE EXCEPTION 'INVALID_SHARE_TOKEN';
  END IF;

  IF p_participant_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_PARTICIPANT';
  END IF;

  -- Pastikan token mengarah ke tagihan yang masih aktif.
  -- Lock tagihan untuk mencegah konfirmasi bersamaan
  -- dengan perubahan status tagihan.
  SELECT b.id
  INTO v_bill_id
  FROM public.bills AS b
  WHERE b.share_token_hash = p_share_token_hash
    AND b.status = 'active'
  FOR UPDATE;

  IF v_bill_id IS NULL THEN
    RAISE EXCEPTION 'BILL_NOT_ACTIVE';
  END IF;

  -- Gunakan fungsi pembacaan pembayaran yang sudah ada
  -- untuk memastikan bukti pembayaran memang tidak diwajibkan.
  v_payment_data :=
    public.get_bill_payment_data_by_share_token_hash(
      p_share_token_hash
    );

  IF v_payment_data IS NULL
     OR (v_payment_data ->> 'billId') IS DISTINCT FROM v_bill_id::TEXT THEN
    RAISE EXCEPTION 'INVALID_SHARE_TOKEN';
  END IF;

  IF (v_payment_data ->> 'proofRequired') IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'PROOF_REQUIRED';
  END IF;

  -- Pastikan peserta merupakan bagian dari tagihan.
  IF NOT EXISTS (
    SELECT 1
    FROM public.participants AS p
    WHERE p.id = p_participant_id
      AND p.bill_id = v_bill_id
  ) THEN
    RAISE EXCEPTION 'PARTICIPANT_NOT_FOUND';
  END IF;

  -- Konfirmasi hanya boleh dilakukan dari status Unpaid.
  UPDATE public.participant_payments
  SET
    status = 'Waiting Confirmation',
    confirmed_at = now(),
    paid_at = NULL
  WHERE bill_id = v_bill_id
    AND participant_id = p_participant_id
    AND status = 'Unpaid'
  RETURNING confirmed_at
  INTO v_confirmed_at;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  IF v_updated_count = 0 THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.participant_payments AS pp
      WHERE pp.bill_id = v_bill_id
        AND pp.participant_id = p_participant_id
    ) THEN
      RAISE EXCEPTION 'PAYMENT_NOT_FOUND';
    END IF;

    RAISE EXCEPTION 'PAYMENT_NOT_UNPAID';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'billId', v_bill_id,
    'participantId', p_participant_id,
    'status', 'Waiting Confirmation',
    'confirmedAt', v_confirmed_at
  );
END;
$$;

REVOKE ALL
ON FUNCTION public.submit_participant_payment_confirmation(
  TEXT,
  UUID
)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.submit_participant_payment_confirmation(
  TEXT,
  UUID
)
TO anon, authenticated;
