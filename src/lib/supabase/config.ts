export type SupabasePublicConfig = {
    url: string;
    publishableKey: string;
};

export function getSupabasePublicConfig(): SupabasePublicConfig {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

    if (!supabaseUrl) {
        throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL environment variable.");
    }

    if (!publishableKey) {
        throw new Error(
            "Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY environment variable.",
        );
    }

    let parsedUrl: URL;

    try {
        parsedUrl = new URL(supabaseUrl);
    } catch {
        throw new Error("NEXT_PUBLIC_SUPABASE_URL must be a valid URL.");
    }

    const isHttps = parsedUrl.protocol === "https:";
    const isLocalHttp =
        parsedUrl.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(parsedUrl.hostname);

    if (!isHttps && !isLocalHttp) {
        throw new Error(
            "Supabase URL must use HTTPS, except for localhost development.",
        );
    }

    if (
        parsedUrl.pathname !== "/" ||
        parsedUrl.search ||
        parsedUrl.hash
    ) {
        throw new Error(
            "NEXT_PUBLIC_SUPABASE_URL must be the project base URL without a path, query, or hash.",
        );
    }

    return {
        url: parsedUrl.origin,
        publishableKey,
    };
}