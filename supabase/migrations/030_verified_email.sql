
DO $migration$
DECLARE
  fn regprocedure;
  definition text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.get_ocr_quota()'::regprocedure,
    'public.consume_ocr_quota()'::regprocedure,
    'public.consume_guest_migration_ticket(text)'::regprocedure
  ] LOOP
    definition := pg_get_functiondef(fn);
    IF strpos(definition, $old$i.provider = 'google'$old$) = 0 THEN
      RAISE EXCEPTION 'Unexpected identity check in %', fn;
    END IF;
    EXECUTE replace(definition, $old$i.provider = 'google'$old$,
      $new$(i.provider = 'google' OR (i.provider = 'email' AND EXISTS (
        SELECT 1 FROM auth.users u WHERE u.id = i.user_id
          AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE
      )))$new$);
  END LOOP;
END;
$migration$;