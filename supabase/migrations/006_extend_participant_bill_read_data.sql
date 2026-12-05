CREATE OR REPLACE FUNCTION public.get_bill_by_share_token_hash(
    p_share_token_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_bill public.bills%ROWTYPE;
    v_result JSONB;
BEGIN
    -- Hanya tagihan Active dan Completed yang dapat diakses
    -- melalui share link.
    SELECT b.*
    INTO v_bill
    FROM public.bills AS b
    WHERE b.share_token_hash = p_share_token_hash
      AND b.status IN ('active', 'completed')
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT jsonb_build_object(
        'billId',
        v_bill.id,

        'billTitle',
        v_bill.name,

        'date',
        v_bill.bill_date,

        'merchant',
        v_bill.merchant,

        'notes',
        v_bill.notes,

        'status',
        v_bill.status,

        'participants',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', p.id,
                        'name', p.name,
                        'isOrganizer', p.is_organizer
                    )
                    ORDER BY p.sort_order, p.created_at, p.id
                )
                FROM public.participants AS p
                WHERE p.bill_id = v_bill.id
            ),
            '[]'::JSONB
        ),

        'items',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', i.id,
                        'name', i.name,
                        'unitPrice', i.unit_price,
                        'quantity', i.quantity,

                        'participantIds',
                        COALESCE(
                            (
                                SELECT jsonb_agg(
                                    a.participant_id
                                    ORDER BY p.sort_order, p.created_at, p.id
                                )
                                FROM public.bill_item_allocations AS a
                                INNER JOIN public.participants AS p
                                    ON p.id = a.participant_id
                                   AND p.bill_id = a.bill_id
                                WHERE a.bill_id = i.bill_id
                                  AND a.item_id = i.id
                            ),
                            '[]'::JSONB
                        ),

                        'allocations',
                        COALESCE(
                            (
                                SELECT jsonb_agg(
                                    jsonb_build_object(
                                        'participantId', a.participant_id,
                                        'amount', a.amount
                                    )
                                    ORDER BY p.sort_order, p.created_at, p.id
                                )
                                FROM public.bill_item_allocations AS a
                                INNER JOIN public.participants AS p
                                    ON p.id = a.participant_id
                                   AND p.bill_id = a.bill_id
                                WHERE a.bill_id = i.bill_id
                                  AND a.item_id = i.id
                            ),
                            '[]'::JSONB
                        )
                    )
                    ORDER BY i.sort_order, i.created_at, i.id
                )
                FROM public.bill_items AS i
                WHERE i.bill_id = v_bill.id
            ),
            '[]'::JSONB
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.get_bill_by_share_token_hash(TEXT)
IS 'Returns public-safe bill metadata, participants, items, and allocations for an active or completed share token.';