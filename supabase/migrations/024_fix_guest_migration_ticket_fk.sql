
-- Fix guest migration ticket historical reference.
-- Keep consumed_by_user_id as a historical UUID.
-- Do not null it when the target auth user is deleted.

ALTER TABLE public.guest_migration_tickets
DROP CONSTRAINT IF EXISTS
    guest_migration_tickets_consumed_by_user_id_fkey;
