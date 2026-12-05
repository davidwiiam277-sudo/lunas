
-- Prevent direct Organizer writes to fields that must be
-- published atomically through publish_bill().

REVOKE INSERT (bill_date, merchant, notes)
ON public.bills
FROM authenticated;

REVOKE UPDATE (bill_date, merchant, notes)
ON public.bills
FROM authenticated;

REVOKE INSERT (is_organizer)
ON public.participants
FROM authenticated;

REVOKE UPDATE (is_organizer)
ON public.participants
FROM authenticated;

-- Enforce case-insensitive participant-name uniqueness
-- at database level, including writes outside the publish RPC.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.participants
        GROUP BY
            bill_id,
            lower(btrim(name))
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Cannot create participant name index: duplicate names exist within a bill.';
    END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS
    participants_bill_normalized_name_unique
ON public.participants (
    bill_id,
    lower(btrim(name))
);
