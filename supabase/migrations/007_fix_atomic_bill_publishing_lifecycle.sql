
CREATE OR REPLACE FUNCTION public.publish_bill_with_items(
  p_bill_title TEXT,
  p_bill_date DATE,
  p_merchant TEXT,
  p_notes TEXT,
  p_split_evenly_enabled BOOLEAN,
  p_proof_required BOOLEAN,
  p_participants JSONB,
  p_items JSONB,
  p_share_token_hash TEXT,
  p_share_token_ciphertext TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner_id UUID;
  v_bill_id UUID;
  v_participant JSONB;
  v_item JSONB;
  v_allocation JSONB;
  v_item_id UUID;
  v_participant_id UUID;
  v_item_name TEXT;
  v_quantity INTEGER;
  v_unit_price BIGINT;
  v_allocation_total BIGINT;
  v_expected_total BIGINT;
  v_sort_order INTEGER := 0;
  v_participant_sort_order INTEGER := 0;
  v_participant_count INTEGER := 0;
  v_organizer_count INTEGER := 0;
BEGIN
  v_owner_id := auth.uid();

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING errcode = '42501';
  END IF;

  IF nullif(btrim(p_bill_title), '') IS NULL
     OR length(btrim(p_bill_title)) > 160 THEN
    RAISE EXCEPTION 'Invalid bill title'
      USING errcode = '22023';
  END IF;

  IF jsonb_typeof(p_participants) <> 'array'
     OR jsonb_array_length(p_participants) < 2 THEN
    RAISE EXCEPTION 'At least two participants are required'
      USING errcode = '22023';
  END IF;

  IF jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1 THEN
    RAISE EXCEPTION 'At least one bill item is required'
      USING errcode = '22023';
  END IF;

  IF p_share_token_hash IS NULL
     OR p_share_token_hash !~ '^[a-f0-9]{64}$'
     OR nullif(p_share_token_ciphertext, '') IS NULL THEN
    RAISE EXCEPTION 'Invalid share token data'
      USING errcode = '22023';
  END IF;

  -- Validate participants and organizer count.
  FOR v_participant IN
    SELECT value
    FROM jsonb_array_elements(p_participants)
  LOOP
    IF jsonb_typeof(v_participant) <> 'object'
       OR nullif(btrim(v_participant->>'name'), '') IS NULL
       OR length(btrim(v_participant->>'name')) > 80
       OR nullif(v_participant->>'id', '') IS NULL THEN
      RAISE EXCEPTION 'Invalid participant data'
        USING errcode = '22023';
    END IF;

    PERFORM (v_participant->>'id')::UUID;

    IF coalesce(
      (v_participant->>'isOrganizer')::BOOLEAN,
      false
    ) THEN
      v_organizer_count := v_organizer_count + 1;
    END IF;

    v_participant_count := v_participant_count + 1;
  END LOOP;

  IF v_organizer_count <> 1 THEN
    RAISE EXCEPTION 'Exactly one organizer is required'
      USING errcode = '22023';
  END IF;

  IF (
    SELECT count(DISTINCT (value->>'id')::UUID)
    FROM jsonb_array_elements(p_participants)
  ) <> v_participant_count THEN
    RAISE EXCEPTION 'Duplicate participant IDs'
      USING errcode = '22023';
  END IF;

  IF (
    SELECT count(DISTINCT lower(btrim(value->>'name')))
    FROM jsonb_array_elements(p_participants)
  ) <> v_participant_count THEN
    RAISE EXCEPTION 'Duplicate participant names'
      USING errcode = '22023';
  END IF;

  -- Create a valid Draft bill.
  -- The share token hash must remain NULL until activation.
  INSERT INTO public.bills (
    owner_id,
    name,
    status,
    bill_date,
    merchant,
    notes,
    split_evenly_enabled,
    proof_required,
    share_token_hash,
    share_token_ciphertext,
    shared_at
  )
  VALUES (
    v_owner_id,
    btrim(p_bill_title),
    'draft',
    p_bill_date,
    nullif(btrim(p_merchant), ''),
    nullif(btrim(p_notes), ''),
    coalesce(p_split_evenly_enabled, false),
    coalesce(p_proof_required, false),
    NULL,
    p_share_token_ciphertext,
    NULL
  )
  RETURNING id INTO v_bill_id;

  -- Insert participants while preserving their original order.
  v_participant_sort_order := 0;

  FOR v_participant IN
    SELECT value
    FROM jsonb_array_elements(p_participants)
  LOOP
    INSERT INTO public.participants (
      id,
      bill_id,
      name,
      sort_order,
      is_organizer
    )
    VALUES (
      (v_participant->>'id')::UUID,
      v_bill_id,
      btrim(v_participant->>'name'),
      v_participant_sort_order,
      coalesce(
        (v_participant->>'isOrganizer')::BOOLEAN,
        false
      )
    );

    v_participant_sort_order :=
      v_participant_sort_order + 1;
  END LOOP;

  -- Insert bill items and allocations.
  v_sort_order := 0;

  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR nullif(btrim(v_item->>'name'), '') IS NULL
       OR length(btrim(v_item->>'name')) > 160 THEN
      RAISE EXCEPTION 'Invalid item data'
        USING errcode = '22023';
    END IF;

    v_item_id := (v_item->>'id')::UUID;
    v_item_name := btrim(v_item->>'name');
    v_quantity := (v_item->>'quantity')::INTEGER;
    v_unit_price := (v_item->>'unitPrice')::BIGINT;

    IF v_quantity < 1 OR v_unit_price < 0 THEN
      RAISE EXCEPTION 'Invalid item quantity or unit price'
        USING errcode = '22023';
    END IF;

    IF v_unit_price > 9000000000000
       OR v_quantity::BIGINT * v_unit_price > 9000000000000000 THEN
      RAISE EXCEPTION 'Item amount exceeds supported limit'
        USING errcode = '22003';
    END IF;

    IF jsonb_typeof(v_item->'allocations') <> 'array'
       OR jsonb_array_length(v_item->'allocations') < 1 THEN
      RAISE EXCEPTION 'Each item requires at least one allocation'
        USING errcode = '22023';
    END IF;

    INSERT INTO public.bill_items (
      id,
      bill_id,
      name,
      quantity,
      unit_price,
      sort_order
    )
    VALUES (
      v_item_id,
      v_bill_id,
      v_item_name,
      v_quantity,
      v_unit_price,
      v_sort_order
    );

    v_expected_total := v_quantity::BIGINT * v_unit_price;
    v_allocation_total := 0;

    FOR v_allocation IN
      SELECT value
      FROM jsonb_array_elements(v_item->'allocations')
    LOOP
      v_participant_id :=
        (v_allocation->>'participantId')::UUID;

      IF nullif(v_allocation->>'amount', '') IS NULL THEN
        RAISE EXCEPTION 'Allocation amount is required'
          USING errcode = '22023';
      END IF;

      IF (v_allocation->>'amount')::BIGINT < 0 THEN
        RAISE EXCEPTION 'Allocation amount cannot be negative'
          USING errcode = '22023';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.participants p
        WHERE p.id = v_participant_id
          AND p.bill_id = v_bill_id
      ) THEN
        RAISE EXCEPTION 'Allocation references an invalid participant'
          USING errcode = '22023';
      END IF;

      INSERT INTO public.bill_item_allocations (
        bill_id,
        item_id,
        participant_id,
        amount
      )
      VALUES (
        v_bill_id,
        v_item_id,
        v_participant_id,
        (v_allocation->>'amount')::BIGINT
      );

      v_allocation_total :=
        v_allocation_total +
        (v_allocation->>'amount')::BIGINT;
    END LOOP;

    IF v_allocation_total <> v_expected_total THEN
      RAISE EXCEPTION 'Item allocations must equal item total'
        USING errcode = '22023';
    END IF;

    v_sort_order := v_sort_order + 1;
  END LOOP;

  -- Every participant must receive at least one allocation.
  IF EXISTS (
    SELECT 1
    FROM public.participants p
    WHERE p.bill_id = v_bill_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.bill_item_allocations a
        WHERE a.bill_id = v_bill_id
          AND a.participant_id = p.id
      )
  ) THEN
    RAISE EXCEPTION 'Every participant must have at least one allocated item'
      USING errcode = '22023';
  END IF;

  -- Activate only after all data has passed validation.
  -- The lifecycle constraint is now satisfied.
  UPDATE public.bills
  SET
    status = 'active',
    share_token_hash = p_share_token_hash,
    shared_at = pg_catalog.now()
  WHERE id = v_bill_id
    AND owner_id = v_owner_id
    AND status = 'draft';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Failed to activate bill'
      USING errcode = '23514';
  END IF;

  RETURN v_bill_id;
END;
$function$;
