-- Both deployed clients publish and review via controlled RPCs.
-- Preserve guest ownership policies, account draft sync and push subscriptions.
set local lock_timeout = '3s';

revoke truncate, references, trigger on table
  public.push_subscriptions, public.payment_proofs, public.participant_payments,
  public.bill_items, public.bill_item_allocations, public.bill_charges,
  public.bill_payment_destinations
from public, anon, authenticated;

-- Child records of a published bill are read under owner RLS.
-- Publication, changes of payment state and cleanup run as their function owner.
revoke insert, update, delete on table
  public.payment_proofs, public.participant_payments, public.bill_items,
  public.bill_item_allocations, public.bill_charges, public.bill_payment_destinations
from public, anon, authenticated;

-- Trigger handlers are internal. Trigger bindings and owners are unchanged.
revoke execute on function public.enforce_organizer_payment_paid(),
  public.rls_auto_enable() from public, anon, authenticated;

-- Only expose the current publication and confirmation entry points.
-- publish_bill_with_payment_settings still calls its helper as its owner.
revoke execute on function
  public.publish_bill(text,date,text,text,boolean,boolean,jsonb,text,text),
  public.publish_bill_with_items(text,date,text,text,boolean,boolean,jsonb,jsonb,text,text),
  public.review_participant_payment_proof(uuid,uuid,text)
from public, anon, authenticated;

-- Server-side, verified guest transfer and tax handling for shared links.
grant select (id,source_user_id,consumed_by_user_id,consumed_at)
  on public.guest_migration_tickets to service_role;
grant select (bill_id,tax_treatment) on public.bill_charges to service_role;

notify pgrst, 'reload schema';
