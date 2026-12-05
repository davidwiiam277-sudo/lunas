
BEGIN;

-- ============================================================
-- LUNAS
-- Migration 027: Monthly OCR Quota
-- Free tier: 10 successful OCR scans per Jakarta calendar month
-- ============================================================

CREATE TABLE public.ocr_monthly_usage (
    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    month_start DATE NOT NULL,

    scan_count INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    PRIMARY KEY (user_id, month_start),

    CONSTRAINT ocr_monthly_usage_count_valid
        CHECK (scan_count >= 0 AND scan_count <= 10)
);

ALTER TABLE public.ocr_monthly_usage
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ocr_monthly_usage
    FROM PUBLIC, anon, authenticated, service_role;


-- ------------------------------------------------------------
-- GET OCR QUOTA
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_ocr_quota()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_is_anonymous BOOLEAN;
    v_has_google BOOLEAN;
    v_month_start DATE;
    v_used INTEGER := 0;
    v_limit CONSTANT INTEGER := 10;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT u.is_anonymous
      INTO v_is_anonymous
      FROM auth.users AS u
     WHERE u.id = v_user_id;

    IF NOT FOUND OR v_is_anonymous IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Google authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM auth.identities AS i
         WHERE i.user_id = v_user_id
           AND i.provider = 'google'
    )
    INTO v_has_google;

    IF NOT v_has_google THEN
        RAISE EXCEPTION 'Google identity required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    v_month_start :=
        pg_catalog.date_trunc(
            'month',
            pg_catalog.now() AT TIME ZONE 'Asia/Jakarta'
        )::DATE;

    SELECT COALESCE(
        (
            SELECT u.scan_count
            FROM public.ocr_monthly_usage AS u
            WHERE u.user_id = v_user_id
            AND u.month_start = v_month_start
        ),
        0
    )
    INTO v_used;

    RETURN pg_catalog.jsonb_build_object(
        'limit', v_limit,
        'used', v_used,
        'remaining', v_limit - v_used,
        'monthStart', v_month_start
    );
END;
$$;


-- ------------------------------------------------------------
-- CONSUME OCR QUOTA
-- Called only after OCR + Gemini parsing succeeds.
-- Row locking prevents concurrent requests from overspending.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.consume_ocr_quota()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_is_anonymous BOOLEAN;
    v_has_google BOOLEAN;
    v_month_start DATE;
    v_used INTEGER;
    v_limit CONSTANT INTEGER := 10;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT u.is_anonymous
      INTO v_is_anonymous
      FROM auth.users AS u
     WHERE u.id = v_user_id;

    IF NOT FOUND OR v_is_anonymous IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Google authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM auth.identities AS i
         WHERE i.user_id = v_user_id
           AND i.provider = 'google'
    )
    INTO v_has_google;

    IF NOT v_has_google THEN
        RAISE EXCEPTION 'Google identity required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    v_month_start :=
        pg_catalog.date_trunc(
            'month',
            pg_catalog.now() AT TIME ZONE 'Asia/Jakarta'
        )::DATE;

    INSERT INTO public.ocr_monthly_usage (
        user_id,
        month_start,
        scan_count
    )
    VALUES (
        v_user_id,
        v_month_start,
        0
    )
    ON CONFLICT (user_id, month_start)
    DO NOTHING;

    SELECT u.scan_count
      INTO v_used
      FROM public.ocr_monthly_usage AS u
     WHERE u.user_id = v_user_id
       AND u.month_start = v_month_start
     FOR UPDATE;

    IF v_used >= v_limit THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', FALSE,
            'limit', v_limit,
            'used', v_used,
            'remaining', 0,
            'monthStart', v_month_start
        );
    END IF;

    UPDATE public.ocr_monthly_usage
       SET scan_count = scan_count + 1,
           updated_at = pg_catalog.now()
     WHERE user_id = v_user_id
       AND month_start = v_month_start
    RETURNING scan_count INTO v_used;

    RETURN pg_catalog.jsonb_build_object(
        'success', TRUE,
        'limit', v_limit,
        'used', v_used,
        'remaining', v_limit - v_used,
        'monthStart', v_month_start
    );
END;
$$;


-- ------------------------------------------------------------
-- FUNCTION PRIVILEGES
-- ------------------------------------------------------------

ALTER FUNCTION public.get_ocr_quota()
    OWNER TO postgres;

ALTER FUNCTION public.consume_ocr_quota()
    OWNER TO postgres;

REVOKE ALL ON FUNCTION public.get_ocr_quota()
    FROM PUBLIC, anon, service_role;

REVOKE ALL ON FUNCTION public.consume_ocr_quota()
    FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.get_ocr_quota()
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.consume_ocr_quota()
    TO authenticated;


COMMENT ON TABLE public.ocr_monthly_usage IS
    'Tracks successful OCR scans per Google-authenticated Supabase user and Jakarta calendar month.';

COMMENT ON FUNCTION public.get_ocr_quota() IS
    'Returns the current monthly OCR quota for the authenticated Google user.';

COMMENT ON FUNCTION public.consume_ocr_quota() IS
    'Atomically consumes one successful OCR scan from the authenticated Google user monthly quota.';

COMMIT;
