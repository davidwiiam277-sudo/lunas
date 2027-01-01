-- Account drafts only. Guest drafts stay local until their transfer is verified.
create table public.lunas_manual_drafts (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  draft_id uuid not null,
  revision integer not null default 1 check (revision > 0),
  payload jsonb,
  primary key(owner_id, draft_id),
  constraint own_manual_draft check (payload is null or (
    jsonb_typeof(payload) = 'object' and
    payload @> jsonb_build_object('ownerId', owner_id::text, 'draftId', draft_id::text,
      'status', 'Draft', 'flowMode', 'manual') and
    octet_length(payload::text) <= 524288
  ))
);
alter table public.lunas_manual_drafts enable row level security;
revoke all on public.lunas_manual_drafts from public, anon, authenticated;
grant select, insert, update on public.lunas_manual_drafts to authenticated;
create policy own_account_drafts on public.lunas_manual_drafts
for all to authenticated using (
  owner_id = (select auth.uid()) and ((select auth.jwt()) ->> 'is_anonymous') = 'false'
) with check (
  owner_id = (select auth.uid()) and ((select auth.jwt()) ->> 'is_anonymous') = 'false'
);
