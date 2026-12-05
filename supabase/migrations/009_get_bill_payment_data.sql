CREATE OR REPLACE FUNCTION public.get_bill_payment_data_by_share_token_hash(
  p_share_token_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF p_share_token_hash IS NULL OR length(p_share_token_hash) <> 64 THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'billId', b.id,

    'proofRequired',
      COALESCE(b.proof_required, FALSE),

    'charges',
      jsonb_build_object(
        'taxAmount',
          COALESCE(c.tax_amount, 0),
        'serviceChargeAmount',
          COALESCE(c.service_charge_amount, 0),
        'discountAmount',
          COALESCE(c.discount_amount, 0)
      ),

    'paymentDestination',
      CASE
        WHEN d.bill_id IS NULL THEN NULL
        ELSE jsonb_build_object(
          'type', d.destination_type,
          'provider', d.provider,
          'accountNumber', d.account_number,
          'accountHolderName', d.account_holder_name,
          'details', d.other_details
        )
      END,

    'payments',
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'participantId', pp.participant_id,
              'status', pp.status,
              'confirmedAt', pp.confirmed_at,
              'paidAt', pp.paid_at
            )
            ORDER BY p.sort_order, p.created_at, p.id
          )
          FROM public.participant_payments pp
          INNER JOIN public.participants p
            ON p.id = pp.participant_id
          WHERE pp.bill_id = b.id
        ),
        '[]'::JSONB
      )
  )
  INTO v_result
  FROM public.bills b
  LEFT JOIN public.bill_charges c
    ON c.bill_id = b.id
  LEFT JOIN public.bill_payment_destinations d
    ON d.bill_id = b.id
  WHERE b.share_token_hash = p_share_token_hash
    AND b.status IN ('active', 'completed')
  LIMIT 1;

  RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.get_bill_payment_data_by_share_token_hash(TEXT)
IS 'Returns payment settings, bill charges, payment destination, and participant payment statuses for a shared bill token.';

REVOKE ALL
ON FUNCTION public.get_bill_payment_data_by_share_token_hash(TEXT)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.get_bill_payment_data_by_share_token_hash(TEXT)
TO anon, authenticated;