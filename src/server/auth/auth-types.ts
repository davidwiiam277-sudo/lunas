import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";

export type OrganizerIdentityType = "anonymous" | "google" | "email";

export type OrganizerAuthContext = {
    supabase: Awaited<ReturnType<typeof createClient>>;
    user: User;
    identityType: OrganizerIdentityType;
    displayName: string;
};

export type OrganizerAuthResult =
    | { status: "unauthenticated" }
    | { status: "unsupported" }
    | {
          status: "authenticated";
          context: OrganizerAuthContext;
      };
