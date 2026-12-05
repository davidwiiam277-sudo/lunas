
create or replace function public.organizer_correct_participant_payment(
  p_bill_id uuid,
  p_participant_id uuid,
  p_share_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_bill_status text;
  v_updated_count integer := 0;
  v_storage_paths text[] := '{}';
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  if p_share_token_hash is null
     or length(p_share_token_hash) <> 64
     or p_share_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid share token hash';
  end if;

  select status
  into v_bill_status
  from public.bills
  where id = p_bill_id
    and owner_id = v_user_id
  for update;

  if not found then
    raise exception 'Bill not found or access denied';
  end if;

  if v_bill_status <> 'completed' then
    raise exception 'Only completed bills can be corrected';
  end if;

  update public.participant_payments
  set
    status = 'Unpaid',
    paid_at = null,
    confirmed_at = null
  where bill_id = p_bill_id
    and participant_id = p_participant_id
    and status = 'Paid';

  get diagnostics v_updated_count = row_count;

  if v_updated_count = 0 then
    raise exception 'Paid participant payment not found';
  end if;

  -- Ambil lokasi seluruh bukti Accepted milik peserta.
  select coalesce(array_agg(storage_path), '{}')
  into v_storage_paths
  from public.payment_proofs
  where bill_id = p_bill_id
    and participant_id = p_participant_id;

  -- Hapus metadata bukti dari database.
  delete from public.payment_proofs
  where bill_id = p_bill_id
    and participant_id = p_participant_id;

  -- Aktifkan kembali bill dan share link lama.
  update public.bills
  set
    status = 'active',
    share_token_hash = p_share_token_hash,
    completed_at = null
  where id = p_bill_id
    and owner_id = v_user_id;

  return jsonb_build_object(
    'success', true,
    'billId', p_bill_id,
    'participantId', p_participant_id,
    'billStatus', 'active',
    'paymentStatus', 'Unpaid',
    'shareLinkReactivated', true,
    'storagePaths', to_jsonb(v_storage_paths)
  );
end;
$$;

revoke all on function public.organizer_correct_participant_payment(uuid, uuid, text)
from public;

grant execute on function public.organizer_correct_participant_payment(uuid, uuid, text)
to authenticated;
