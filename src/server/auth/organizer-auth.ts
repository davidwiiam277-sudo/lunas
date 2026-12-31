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

    const verifiedEmail = !!user.email_confirmed_at && user.identities?.some(i=>i.provider==="email");
    if (!isAnonymous && !isGoogleLinked && !verifiedEmail) {
        return { status: "unsupported" };
    }

    const identityType = isAnonymous ? "anonymous" : isGoogleLinked?"google":"email";

    const metadata = user.user_metadata ?? {};

    const displayName =
        (typeof metadata.lunas_name==="string" && metadata.lunas_name.trim().slice(0,32)) || (typeof metadata.full_name === "string" &&
            metadata.full_name.trim()) ||
        (typeof metadata.name === "string" && metadata.name.trim()) ||
        (identityType === "anonymous"
            ? "Pengguna LUNAS"
            : user.email?.split("@")[0]||"Pengguna LUNAS");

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
