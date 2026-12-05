
import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "./config";

let adminClient: ReturnType<typeof createSupabaseClient> | null = null;

export function createAdminClient() {
    if (adminClient) {
        return adminClient;
    }

    const { url } = getSupabasePublicConfig();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!serviceRoleKey) {
        throw new Error(
            "SUPABASE_SERVICE_ROLE_KEY environment variable is missing."
        );
    }

    adminClient = createSupabaseClient(url, serviceRoleKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
        },
    });

    return adminClient;
}
