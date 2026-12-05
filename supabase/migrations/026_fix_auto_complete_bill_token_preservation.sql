
BEGIN;

-- Migration 026
-- Fix auto-completion without clearing the share token.
-- Preserve the existing function logic, security settings, and permissions.

DO $migration$
DECLARE
    v_function_definition TEXT;
    v_updated_definition TEXT;
BEGIN
    SELECT pg_catalog.pg_get_functiondef(
        'public.try_complete_bill(uuid,uuid)'::pg_catalog.regprocedure
    )
    INTO v_function_definition;

    IF v_function_definition IS NULL THEN
        RAISE EXCEPTION
            'Migration 026 failed: try_complete_bill(uuid, uuid) was not found.';
    END IF;

    -- Ensure the expected faulty assignment exists exactly as expected.
    IF v_function_definition !~*
        ',[[:space:]]*share_token_hash[[:space:]]*=[[:space:]]*NULL'
    THEN
        RAISE EXCEPTION
            'Migration 026 aborted: expected share_token_hash = NULL assignment was not found. No changes applied.';
    END IF;

    -- Remove only the share_token_hash = NULL assignment.
    -- All other function logic remains unchanged.
    v_updated_definition := pg_catalog.regexp_replace(
        v_function_definition,
        ',[[:space:]]*share_token_hash[[:space:]]*=[[:space:]]*NULL',
        '',
        'i'
    );

    IF v_updated_definition = v_function_definition THEN
        RAISE EXCEPTION
            'Migration 026 failed: function definition was not changed.';
    END IF;

    EXECUTE v_updated_definition;
END;
$migration$;

COMMIT;
