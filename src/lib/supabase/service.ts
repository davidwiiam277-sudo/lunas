import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { getSupabasePublicConfig } from "./config";

let serviceClient: ReturnType<typeof createSupabaseClient> | null = null;

export function createServiceClient() {
    if (serviceClient) {
        return serviceClient;
    }

    const { url } = getSupabasePublicConfig();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!serviceRoleKey) {
        throw new Error(
            "Missing SUPABASE_SERVICE_ROLE_KEY environment variable.",
        );
    }

    serviceClient = createSupabaseClient(url, serviceRoleKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
        },
    });

    return serviceClient;
}