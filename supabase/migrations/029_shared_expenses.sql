begin;
-- Access only through verified organizer handlers. No direct client reads of group records.
create table public.expense_groups (
 id uuid primary key,
 revision integer not null default 1,
 members uuid[] not null,
 document jsonb not null,
 updated_at timestamptz not null default now()
);
create unique index expense_groups_invite on public.expense_groups ((document->>'invite'));
create index expense_groups_members on public.expense_groups using gin(members);
create table public.lunas_events (
 id bigint generated always as identity primary key,
 recipients uuid[] not null,
 group_id uuid,
 bill_id uuid,
 title text not null,
 message text not null,
 created_at timestamptz not null default now()
);
create index lunas_events_recipients on public.lunas_events using gin(recipients);
alter table public.expense_groups enable row level security;
alter table public.lunas_events enable row level security;
revoke all on public.expense_groups,public.lunas_events from public,anon,authenticated;
grant select on public.expense_groups,public.lunas_events to service_role;

-- Optimistic concurrency and the corresponding activity are one transaction.
create function public.save_expense_group(gid uuid, expected integer, doc jsonb, audience uuid[], note text)
returns void language plpgsql security definer set search_path = '' as $$
declare ids uuid[];
begin
 select array_agg((m->>'id')::uuid) into ids from jsonb_array_elements(doc->'members') m;
 if expected = 0 then
   insert into public.expense_groups(id,members,document) values(gid,ids,doc);
 else
   update public.expense_groups set members=ids,document=doc,revision=revision+1,updated_at=now()
   where id=gid and revision=expected;
   if not found then raise exception 'stale' using errcode='40001'; end if;
 end if;
 insert into public.lunas_events(recipients,group_id,title,message)
 values(audience,gid,doc->>'name',note);
end $$;
revoke all on function public.save_expense_group(uuid,integer,jsonb,uuid[],text) from public,anon,authenticated;
grant execute on function public.save_expense_group(uuid,integer,jsonb,uuid[],text) to service_role;

create function public.log_split_payment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
 insert into public.lunas_events(recipients,bill_id,title,message)
 select array[b.owner_id],b.id,coalesce(b.name,'Split Bill'),p.name || case new.status
 when 'Paid' then ' sudah lunas'
 when 'Waiting Confirmation' then ' mengirim konfirmasi pembayaran'
 else ' belum lunas' end
 from public.bills b join public.participants p on p.bill_id=b.id and p.id=new.participant_id
 where b.id=new.bill_id and b.owner_id is not null and p.name is not null and not p.is_organizer;
 return new;
end $$;
revoke all on function public.log_split_payment() from public,anon,authenticated;
create trigger log_split_payment after insert or update of status on public.participant_payments
for each row execute function public.log_split_payment();
commit;
