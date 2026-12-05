
-- Migration 018
-- Ensure organizer payment status is always Paid.

-- 1. Create trigger function.
CREATE OR REPLACE FUNCTION public.enforce_organizer_payment_paid()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_organizer BOOLEAN;
BEGIN
    SELECT p.is_organizer
    INTO v_is_organizer
    FROM public.participants p
    WHERE p.bill_id = NEW.bill_id
      AND p.id = NEW.participant_id;

    IF COALESCE(v_is_organizer, FALSE) THEN
        NEW.status := 'Paid';
        NEW.confirmed_at := NULL;
        NEW.paid_at := COALESCE(NEW.paid_at, NOW());
        NEW.updated_at := NOW();
    END IF;

    RETURN NEW;
END;
$$;

-- 2. Install trigger.
DROP TRIGGER IF EXISTS trg_enforce_organizer_payment_paid
ON public.participant_payments;

CREATE TRIGGER trg_enforce_organizer_payment_paid
BEFORE INSERT OR UPDATE
ON public.participant_payments
FOR EACH ROW
EXECUTE FUNCTION public.enforce_organizer_payment_paid();

-- 3. Fix existing organizer payment records.
UPDATE public.participant_payments pp
SET
    status = 'Paid',
    confirmed_at = NULL,
    paid_at = COALESCE(pp.paid_at, NOW()),
    updated_at = NOW()
FROM public.participants p
WHERE p.bill_id = pp.bill_id
  AND p.id = pp.participant_id
  AND p.is_organizer = TRUE
  AND (
      pp.status <> 'Paid'
      OR pp.paid_at IS NULL
      OR pp.confirmed_at IS NOT NULL
  );
