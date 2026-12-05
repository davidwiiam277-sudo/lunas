create or replace function public.organizer_mark_participant_paid(
  p_bill_id uuid,
  p_participant_id uuid default null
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
  v_unpaid_count integer := 0;
  v_completed boolean := false;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Pastikan tagihan dimiliki oleh organizer yang sedang login.
  select status
  into v_bill_status
  from public.bills
  where id = p_bill_id
    and owner_id = v_user_id
  for update;

  if not found then
    raise exception 'Bill not found or access denied';
  end if;

  if v_bill_status <> 'active' then
    raise exception 'Only active bills can be manually marked as paid';
  end if;

  if p_participant_id is not null then
    -- Tandai satu peserta.
    update public.participant_payments
    set
      status = 'Paid',
      paid_at = coalesce(paid_at, now()),
      confirmed_at = coalesce(confirmed_at, now())
    where bill_id = p_bill_id
      and participant_id = p_participant_id;

    get diagnostics v_updated_count = row_count;

    if v_updated_count = 0 then
      raise exception 'Participant payment not found';
    end if;

    -- Jika ada bukti yang menunggu, tandai Accepted.
    update public.payment_proofs
    set status = 'Accepted'
    where bill_id = p_bill_id
      and participant_id = p_participant_id
      and status = 'Waiting Confirmation';
  else
    -- Tandai semua peserta.
    update public.participant_payments
    set
      status = 'Paid',
      paid_at = coalesce(paid_at, now()),
      confirmed_at = coalesce(confirmed_at, now())
    where bill_id = p_bill_id;

    get diagnostics v_updated_count = row_count;

    if v_updated_count = 0 then
      raise exception 'No participant payments found';
    end if;

    update public.payment_proofs
    set status = 'Accepted'
    where bill_id = p_bill_id
      and status = 'Waiting Confirmation';
  end if;

  -- Hitung peserta yang belum Paid.
  select count(*)
  into v_unpaid_count
  from public.participant_payments
  where bill_id = p_bill_id
    and status <> 'Paid';

  -- Otomatis selesaikan tagihan jika seluruh peserta sudah Paid.
  if v_unpaid_count = 0 then
    update public.bills
    set
      status = 'completed',
      share_token_hash = null
    where id = p_bill_id
      and owner_id = v_user_id;

    v_completed := true;
  end if;

  return jsonb_build_object(
    'success', true,
    'updatedCount', v_updated_count,
    'completed', v_completed,
    'unpaidCount', v_unpaid_count
  );
end;
$$;

revoke all on function public.organizer_mark_participant_paid(uuid, uuid)
from public;

grant execute on function public.organizer_mark_participant_paid(uuid, uuid)
to authenticated;