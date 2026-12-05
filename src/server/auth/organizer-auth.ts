import "server-only";

import { createClient } from "@/lib/supabase/server";
import type {
    OrganizerAuthContext,
    OrganizerAuthResult,
} from "./auth-types";

export async function getOrganizerAuth(): Promise<OrganizerAuthResult> {
    const supabase = await createClient();

    const {
        data: { user },
        error,
    } = await supabase.auth.getUser();

    if (error) {
        // Kesalahan autentikasi sementara tidak boleh dianggap
        // sebagai session yang valid.
        if (!error.status || error.status >= 500) {
            throw new Error("Organizer authentication service unavailable.");
        }

        return { status: "unauthenticated" };
    }

    if (!user) {
        return { status: "unauthenticated" };
    }

    const isAnonymous = user.is_anonymous === true;

    const isGoogleLinked =
        user.identities?.some(
            (identity) => identity.provider === "google",
        ) ?? false;

    if (!isAnonymous && !isGoogleLinked) {
        return { status: "unsupported" };
    }

    const identityType = isAnonymous ? "anonymous" : "google";

    const metadata = user.user_metadata ?? {};

    const displayName =
        (typeof metadata.full_name === "string" &&
            metadata.full_name.trim()) ||
        (typeof metadata.name === "string" && metadata.name.trim()) ||
        (identityType === "anonymous"
            ? "Pengguna LUNAS"
            : "Pengguna Google");

    const context: OrganizerAuthContext = {
        supabase,
        user,
        identityType,
        displayName,
    };

    return {
        status: "authenticated",
        context,
    };
}