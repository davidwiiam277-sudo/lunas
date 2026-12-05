
DO $$
DECLARE
  constraint_record RECORD;
BEGIN
  FOR constraint_record IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.payment_proofs'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%file_size%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.payment_proofs DROP CONSTRAINT %I',
      constraint_record.conname
    );
  END LOOP;
END;
$$;

ALTER TABLE public.payment_proofs
ADD CONSTRAINT payment_proofs_file_size_3mb_check
CHECK (
  file_size > 0
  AND file_size <= 3145728
);
