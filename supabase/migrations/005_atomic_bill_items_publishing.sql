
begin;

create or replace function public.publish_bill_with_items(
  p_bill_title text,
  p_bill_date date,
  p_merchant text,
  p_notes text,
  p_split_evenly_enabled boolean,
  p_proof_required boolean,
  p_participants jsonb,
  p_items jsonb,
  p_share_token_hash text,
  p_share_token_ciphertext text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_id uuid;
  v_bill_id uuid;
  v_participant jsonb;
  v_item jsonb;
  v_allocation jsonb;
  v_item_id uuid;
  v_participant_id uuid;
  v_item_name text;
  v_quantity integer;
  v_unit_price bigint;
  v_allocation_total bigint;
  v_expected_total bigint;
  v_sort_order integer := 0;
  v_participant_count integer := 0;
  v_organizer_count integer := 0;
begin
  v_owner_id := auth.uid();

  if v_owner_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if nullif(btrim(p_bill_title), '') is null
     or length(btrim(p_bill_title)) > 160 then
    raise exception 'Invalid bill title'
      using errcode = '22023';
  end if;

  if jsonb_typeof(p_participants) <> 'array'
     or jsonb_array_length(p_participants) < 2 then
    raise exception 'At least two participants are required'
      using errcode = '22023';
  end if;

  if jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 then
    raise exception 'At least one bill item is required'
      using errcode = '22023';
  end if;

  if nullif(p_share_token_hash, '') is null
     or nullif(p_share_token_ciphertext, '') is null then
    raise exception 'Share token data is required'
      using errcode = '22023';
  end if;

  -- Validate participant identity and organizer count.
  for v_participant in
    select value from jsonb_array_elements(p_participants)
  loop
    if jsonb_typeof(v_participant) <> 'object'
       or nullif(btrim(v_participant->>'name'), '') is null
       or length(btrim(v_participant->>'name')) > 80
       or nullif(v_participant->>'id', '') is null then
      raise exception 'Invalid participant data'
        using errcode = '22023';
    end if;

    perform (v_participant->>'id')::uuid;

    if coalesce((v_participant->>'isOrganizer')::boolean, false) then
      v_organizer_count := v_organizer_count + 1;
    end if;

    v_participant_count := v_participant_count + 1;
  end loop;

  if v_organizer_count <> 1 then
    raise exception 'Exactly one organizer is required'
      using errcode = '22023';
  end if;

  if (
    select count(distinct (value->>'id')::uuid)
    from jsonb_array_elements(p_participants)
  ) <> v_participant_count then
    raise exception 'Duplicate participant IDs'
      using errcode = '22023';
  end if;

  if (
    select count(distinct lower(btrim(value->>'name')))
    from jsonb_array_elements(p_participants)
  ) <> v_participant_count then
    raise exception 'Duplicate participant names'
      using errcode = '22023';
  end if;

  -- Create the bill as Draft first. It becomes Active only
  -- after all participant, item, and allocation inserts succeed.
  insert into public.bills (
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
  values (
    v_owner_id,
    btrim(p_bill_title),
    'draft',
    p_bill_date,
    nullif(btrim(p_merchant), ''),
    nullif(btrim(p_notes), ''),
    coalesce(p_split_evenly_enabled, false),
    coalesce(p_proof_required, false),
    p_share_token_hash,
    p_share_token_ciphertext,
    null
  )
  returning id into v_bill_id;

  -- Insert participants using client-generated UUIDs.
  for v_participant in
    select value from jsonb_array_elements(p_participants)
  loop
    insert into public.participants (
      id,
      bill_id,
      name,
      sort_order,
      is_organizer
    )
    values (
      (v_participant->>'id')::uuid,
      v_bill_id,
      btrim(v_participant->>'name'),
      v_participant_count,
      coalesce((v_participant->>'isOrganizer')::boolean, false)
    );

    v_participant_count := v_participant_count - 1;
  end loop;

  -- Insert items and their participant allocations.
  v_sort_order := 0;

  for v_item in
    select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or nullif(btrim(v_item->>'name'), '') is null
       or length(btrim(v_item->>'name')) > 160 then
      raise exception 'Invalid item data'
        using errcode = '22023';
    end if;

    v_item_id := (v_item->>'id')::uuid;
    v_item_name := btrim(v_item->>'name');
    v_quantity := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unitPrice')::bigint;

    if v_quantity < 1 or v_unit_price < 0 then
      raise exception 'Invalid item quantity or unit price'
        using errcode = '22023';
    end if;

    if v_unit_price > 9000000000000
       or v_quantity::bigint * v_unit_price > 9000000000000000 then
      raise exception 'Item amount exceeds supported limit'
        using errcode = '22003';
    end if;

    if jsonb_typeof(v_item->'allocations') <> 'array'
       or jsonb_array_length(v_item->'allocations') < 1 then
      raise exception 'Each item requires at least one allocation'
        using errcode = '22023';
    end if;

    insert into public.bill_items (
      id,
      bill_id,
      name,
      quantity,
      unit_price,
      sort_order
    )
    values (
      v_item_id,
      v_bill_id,
      v_item_name,
      v_quantity,
      v_unit_price,
      v_sort_order
    );

    v_expected_total := v_quantity::bigint * v_unit_price;
    v_allocation_total := 0;

    for v_allocation in
      select value from jsonb_array_elements(v_item->'allocations')
    loop
      v_participant_id := (v_allocation->>'participantId')::uuid;

      if nullif(v_allocation->>'amount', '') is null then
        raise exception 'Allocation amount is required'
          using errcode = '22023';
      end if;

      if (v_allocation->>'amount')::bigint < 0 then
        raise exception 'Allocation amount cannot be negative'
          using errcode = '22023';
      end if;

      if not exists (
        select 1
        from public.participants p
        where p.id = v_participant_id
          and p.bill_id = v_bill_id
      ) then
        raise exception 'Allocation references an invalid participant'
          using errcode = '22023';
      end if;

      insert into public.bill_item_allocations (
        bill_id,
        item_id,
        participant_id,
        amount
      )
      values (
        v_bill_id,
        v_item_id,
        v_participant_id,
        (v_allocation->>'amount')::bigint
      );

      v_allocation_total :=
        v_allocation_total + (v_allocation->>'amount')::bigint;
    end loop;

    if v_allocation_total <> v_expected_total then
      raise exception 'Item allocations must equal item total'
        using errcode = '22023';
    end if;

    v_sort_order := v_sort_order + 1;
  end loop;

  -- Every participant must receive at least one allocation.
  if exists (
    select 1
    from public.participants p
    where p.bill_id = v_bill_id
      and not exists (
        select 1
        from public.bill_item_allocations a
        where a.bill_id = v_bill_id
          and a.participant_id = p.id
      )
  ) then
    raise exception 'Every participant must have at least one allocated item'
      using errcode = '22023';
  end if;

  -- Publish only after all data has passed validation.
  update public.bills
  set
    status = 'active',
    shared_at = pg_catalog.now()
  where id = v_bill_id
    and owner_id = v_owner_id
    and status = 'draft';

  return v_bill_id;
end;
$function$;

revoke all on function public.publish_bill_with_items(
  text, date, text, text, boolean, boolean,
  jsonb, jsonb, text, text
) from public;

revoke all on function public.publish_bill_with_items(
  text, date, text, text, boolean, boolean,
  jsonb, jsonb, text, text
) from anon;

grant execute on function public.publish_bill_with_items(
  text, date, text, text, boolean, boolean,
  jsonb, jsonb, text, text
) to authenticated;

commit;
