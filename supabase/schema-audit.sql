


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."activate_bill"("p_bill_id" "uuid", "p_share_token_hash" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
    caller_id UUID;
    current_status TEXT;
    participant_count BIGINT;
BEGIN
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF p_share_token_hash IS NULL
       OR p_share_token_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid share token hash'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT b.status
      INTO current_status
      FROM public.bills AS b
     WHERE b.id = p_bill_id
       AND b.owner_id = caller_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill not found or access denied'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF current_status <> 'draft' THEN
        RAISE EXCEPTION 'Only Draft bills can be activated'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT pg_catalog.count(*)
      INTO participant_count
      FROM public.participants AS p
     WHERE p.bill_id = p_bill_id;

    IF participant_count < 1 THEN
        RAISE EXCEPTION 'At least one participant is required'
            USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.bills
       SET status = 'active',
           share_token_hash = p_share_token_hash,
           shared_at = pg_catalog.now()
     WHERE id = p_bill_id
       AND owner_id = caller_id
       AND status = 'draft';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill activation failed'
            USING ERRCODE = 'serialization_failure';
    END IF;
END;
$_$;


ALTER FUNCTION "public"."activate_bill"("p_bill_id" "uuid", "p_share_token_hash" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."activate_bill"("p_bill_id" "uuid", "p_share_token_hash" "text") IS 'Atomically activates an owned Draft bill using a server-generated SHA-256 token hash.';



CREATE OR REPLACE FUNCTION "public"."delete_bill"("p_bill_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    caller_id UUID;
    current_status TEXT;
BEGIN
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT b.status
      INTO current_status
      FROM public.bills AS b
     WHERE b.id = p_bill_id
       AND b.owner_id = caller_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill not found or access denied'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF current_status NOT IN ('draft', 'completed') THEN
        RAISE EXCEPTION 'Only Draft or Completed bills can be deleted'
            USING ERRCODE = 'check_violation';
    END IF;

    DELETE FROM public.bills
     WHERE id = p_bill_id
       AND owner_id = caller_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bill deletion failed'
            USING ERRCODE = 'serialization_failure';
    END IF;
END;
$$;


ALTER FUNCTION "public"."delete_bill"("p_bill_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_bill"("p_bill_id" "uuid") IS 'Deletes an owned Draft or Completed bill. Related participants are cascade-deleted.';



CREATE OR REPLACE FUNCTION "public"."guard_bill_updates"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
        RAISE EXCEPTION 'Bill ID cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        RAISE EXCEPTION 'Bill owner cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Bill creation timestamp cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;

    IF OLD.status = 'completed' THEN
        RAISE EXCEPTION 'Completed bills are read-only'
            USING ERRCODE = 'check_violation';
    END IF;

    IF OLD.status <> 'draft'
       AND (
           NEW.split_evenly_enabled
               IS DISTINCT FROM OLD.split_evenly_enabled
           OR
           NEW.proof_required
               IS DISTINCT FROM OLD.proof_required
       )
    THEN
        RAISE EXCEPTION 'Bill configuration can only change while Draft'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_bill_updates"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_participant_mutations"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
    target_bill_id UUID;
    parent_status TEXT;
BEGIN
    IF TG_OP = 'DELETE'
       AND pg_catalog.pg_trigger_depth() > 1
    THEN
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.id IS DISTINCT FROM OLD.id THEN
            RAISE EXCEPTION 'Participant ID cannot be changed'
                USING ERRCODE = 'check_violation';
        END IF;

        IF NEW.bill_id IS DISTINCT FROM OLD.bill_id THEN
            RAISE EXCEPTION 'Participant bill cannot be changed'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        target_bill_id := OLD.bill_id;
    ELSE
        target_bill_id := NEW.bill_id;
    END IF;

    SELECT b.status
      INTO parent_status
      FROM public.bills AS b
     WHERE b.id = target_bill_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Parent bill does not exist'
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF parent_status <> 'draft' THEN
        RAISE EXCEPTION 'Participants can only be changed while bill is Draft'
            USING ERRCODE = 'check_violation';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    NEW.name := pg_catalog.btrim(NEW.name);

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_participant_mutations"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."bills" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "owner_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "name" "text",
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "share_token_hash" "text",
    "split_evenly_enabled" boolean DEFAULT false NOT NULL,
    "proof_required" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "shared_at" timestamp with time zone,
    "completed_at" timestamp with time zone,
    CONSTRAINT "bills_lifecycle_consistency" CHECK (((("status" = 'draft'::"text") AND ("share_token_hash" IS NULL) AND ("shared_at" IS NULL) AND ("completed_at" IS NULL)) OR (("status" = 'active'::"text") AND ("share_token_hash" IS NOT NULL) AND ("shared_at" IS NOT NULL) AND ("completed_at" IS NULL)) OR (("status" = 'completed'::"text") AND ("share_token_hash" IS NOT NULL) AND ("shared_at" IS NOT NULL) AND ("completed_at" IS NOT NULL)))),
    CONSTRAINT "bills_name_not_blank" CHECK ((("name" IS NULL) OR ("btrim"("name") <> ''::"text"))),
    CONSTRAINT "bills_status_valid" CHECK (("status" = ANY (ARRAY['draft'::"text", 'active'::"text", 'completed'::"text"]))),
    CONSTRAINT "bills_token_hash_format" CHECK ((("share_token_hash" IS NULL) OR ("share_token_hash" ~ '^[0-9a-f]{64}$'::"text")))
);


ALTER TABLE "public"."bills" OWNER TO "postgres";


COMMENT ON TABLE "public"."bills" IS 'Organizer-owned bill records. Lifecycle mutations are controlled by database functions.';



CREATE TABLE IF NOT EXISTS "public"."participants" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "bill_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "participants_name_not_blank" CHECK (("btrim"("name") <> ''::"text")),
    CONSTRAINT "participants_name_trimmed" CHECK (("name" = "btrim"("name"))),
    CONSTRAINT "participants_sort_order_nonnegative" CHECK (("sort_order" >= 0))
);


ALTER TABLE "public"."participants" OWNER TO "postgres";


COMMENT ON TABLE "public"."participants" IS 'Participants belonging to a bill. Organizer mutations are Draft-only.';



ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_share_token_hash_key" UNIQUE ("share_token_hash");



ALTER TABLE ONLY "public"."participants"
    ADD CONSTRAINT "participants_pkey" PRIMARY KEY ("id");



CREATE INDEX "bills_owner_id_idx" ON "public"."bills" USING "btree" ("owner_id");



CREATE INDEX "bills_status_idx" ON "public"."bills" USING "btree" ("status");



CREATE INDEX "participants_bill_id_idx" ON "public"."participants" USING "btree" ("bill_id");



CREATE UNIQUE INDEX "participants_bill_name_unique_idx" ON "public"."participants" USING "btree" ("bill_id", "lower"("btrim"("name")));



CREATE OR REPLACE TRIGGER "bills_guard_updates" BEFORE UPDATE ON "public"."bills" FOR EACH ROW EXECUTE FUNCTION "public"."guard_bill_updates"();



CREATE OR REPLACE TRIGGER "bills_set_updated_at" BEFORE UPDATE ON "public"."bills" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "participants_guard_mutations" BEFORE INSERT OR DELETE OR UPDATE ON "public"."participants" FOR EACH ROW EXECUTE FUNCTION "public"."guard_participant_mutations"();



CREATE OR REPLACE TRIGGER "participants_set_updated_at" BEFORE UPDATE ON "public"."participants" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."participants"
    ADD CONSTRAINT "participants_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE CASCADE;



ALTER TABLE "public"."bills" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bills_insert_own_draft" ON "public"."bills" FOR INSERT TO "authenticated" WITH CHECK ((("owner_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("status" = 'draft'::"text") AND ("share_token_hash" IS NULL) AND ("shared_at" IS NULL) AND ("completed_at" IS NULL)));



CREATE POLICY "bills_select_own" ON "public"."bills" FOR SELECT TO "authenticated" USING (("owner_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "bills_update_own" ON "public"."bills" FOR UPDATE TO "authenticated" USING (("owner_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("owner_id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."participants" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "participants_delete_own_draft_bill" ON "public"."participants" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."bills" "b"
  WHERE (("b"."id" = "participants"."bill_id") AND ("b"."owner_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("b"."status" = 'draft'::"text")))));



CREATE POLICY "participants_insert_own_draft_bill" ON "public"."participants" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."bills" "b"
  WHERE (("b"."id" = "participants"."bill_id") AND ("b"."owner_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("b"."status" = 'draft'::"text")))));



CREATE POLICY "participants_select_own_bill" ON "public"."participants" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."bills" "b"
  WHERE (("b"."id" = "participants"."bill_id") AND ("b"."owner_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "participants_update_own_draft_bill" ON "public"."participants" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."bills" "b"
  WHERE (("b"."id" = "participants"."bill_id") AND ("b"."owner_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("b"."status" = 'draft'::"text"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."bills" "b"
  WHERE (("b"."id" = "participants"."bill_id") AND ("b"."owner_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("b"."status" = 'draft'::"text")))));



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."activate_bill"("p_bill_id" "uuid", "p_share_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."activate_bill"("p_bill_id" "uuid", "p_share_token_hash" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."delete_bill"("p_bill_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_bill"("p_bill_id" "uuid") TO "authenticated";



GRANT ALL ON FUNCTION "public"."guard_bill_updates"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_bill_updates"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_bill_updates"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_participant_mutations"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_participant_mutations"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_participant_mutations"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



GRANT SELECT ON TABLE "public"."bills" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("owner_id") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("name"),INSERT("name"),UPDATE("name") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("status") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("split_evenly_enabled"),INSERT("split_evenly_enabled"),UPDATE("split_evenly_enabled") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("proof_required"),INSERT("proof_required"),UPDATE("proof_required") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("shared_at") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT("completed_at") ON TABLE "public"."bills" TO "authenticated";



GRANT SELECT ON TABLE "public"."participants" TO "service_role";
GRANT SELECT,DELETE ON TABLE "public"."participants" TO "authenticated";



GRANT INSERT("bill_id") ON TABLE "public"."participants" TO "authenticated";



GRANT INSERT("name"),UPDATE("name") ON TABLE "public"."participants" TO "authenticated";



GRANT INSERT("sort_order"),UPDATE("sort_order") ON TABLE "public"."participants" TO "authenticated";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
