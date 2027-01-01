-- One server-issued slot per account. No changes to monthly counters or old clients.
create table public.ocr_scan_slots (
  account_id uuid primary key references auth.users(id) on delete cascade,
  lease_id uuid not null,
  busy_until timestamptz not null,
  window_start timestamptz not null,
  attempts integer not null
);
alter table public.ocr_scan_slots enable row level security;
revoke all on public.ocr_scan_slots from public, anon, authenticated;
grant select, insert, update on public.ocr_scan_slots to service_role;

create function public.reserve_ocr_slot(account uuid, lease uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare t timestamptz := clock_timestamp();
begin
  insert into public.ocr_scan_slots as s
    values (account, lease, t + interval '5 minutes', t, 1)
  on conflict (account_id) do update set
    lease_id = excluded.lease_id, busy_until = excluded.busy_until,
    window_start = case when s.window_start <= t - interval '1 minute' then t else s.window_start end,
    attempts = case when s.window_start <= t - interval '1 minute' then 1 else s.attempts + 1 end
  where s.busy_until <= t and (s.attempts < 5 or s.window_start <= t - interval '1 minute');
  return found;
end $$;
revoke all on function public.reserve_ocr_slot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_ocr_slot(uuid,uuid) to service_role;

-- Enforce ownership of the object namespace on new writes, including direct RPC writes.
alter table public.payment_proofs add constraint proof_object_scope check (
 storage_path is not null and lower(storage_path) ~
 ('^payment-proofs/' || bill_id::text || '/' || participant_id::text || '/[0-9a-f-]{36}[.](jpg|jpeg|png|webp|pdf)$')
) not valid;
