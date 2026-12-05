import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

const COOKIE_NAME = "lunas_guest_migration_ticket";

function clearMigrationCookie(response: NextResponse) {
    response.cookies.set({
        name: COOKIE_NAME,
        value: "",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
    });

    return response;
}

export async function GET(request: NextRequest) {
    const requestUrl = new URL(request.url);

    const code = requestUrl.searchParams.get("code");
    const authError = requestUrl.searchParams.get("error");
    const errorCode = requestUrl.searchParams.get("error_code");
    const next = requestUrl.searchParams.get("next");

    const nextPath =
        next && next.startsWith("/") && !next.startsWith("//")
            ? next
            : "/";

    const redirectUrl = new URL(nextPath, requestUrl.origin);

    if (errorCode === "identity_already_exists") {
        redirectUrl.searchParams.set(
            "googleAuthError",
            "identity_already_exists",
        );

        // Jangan hapus migration ticket.
        // Sesi Guest dan tiket masih diperlukan untuk fallback
        // ke signInWithOAuth() dan migrasi tagihan.
        return NextResponse.redirect(redirectUrl);
    }

    if (authError || !code) {
        console.error("[LUNAS] OAuth provider error:", {
            authError,
            errorCode,
            description: requestUrl.searchParams.get(
                "error_description",
            ),
        });

        redirectUrl.searchParams.set(
            "googleAuthError",
            errorCode || "callback_failed",
        );

        return NextResponse.redirect(redirectUrl);
    }

    try {
        const supabase = await createClient();

        const { error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(code);

        if (exchangeError) {
            console.error(
                "[LUNAS] Google OAuth callback failed:",
                exchangeError.message,
            );

            redirectUrl.searchParams.set(
                "googleAuthError",
                "session_exchange_failed",
            );

            return NextResponse.redirect(redirectUrl);
        }

        const {
            data: { user },
            error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
            throw new Error(
                "Authenticated user could not be verified.",
            );
        }

        const rawTicket =
            request.cookies.get(COOKIE_NAME)?.value;

        /*
         * Semua proses Google authentication yang dimulai
         * melalui alur migrasi LUNAS wajib memiliki tiket.
         *
         * Jika user masih Anonymous, berarti proses linking
         * belum mengubah status user. Jangan klaim migrasi.
         */
        if (user.is_anonymous !== true) {
            if (!rawTicket) {
                console.error(
                    "[LUNAS] Migration ticket missing after Google authentication.",
                );

                redirectUrl.searchParams.set(
                    "googleMigrationError",
                    "migration_ticket_missing",
                );

                return NextResponse.redirect(redirectUrl);
            }

            const tokenHash = createHash("sha256")
                .update(rawTicket)
                .digest("hex");

            const {
                data: migrationData,
                error: migrationError,
            } = await supabase.rpc(
                "consume_guest_migration_ticket",
                {
                    p_token_hash: tokenHash,
                },
            );

            if (
                migrationError ||
                migrationData?.success !== true
            ) {
                console.error(
                    "[LUNAS] Guest bill migration failed:",
                    migrationError?.message ??
                        "Migration RPC returned unsuccessful result.",
                );

                redirectUrl.searchParams.set(
                    "googleMigrationError",
                    "migration_failed",
                );

                // Cookie sengaja dipertahankan agar retry bisa dilakukan.
                return NextResponse.redirect(redirectUrl);
            }

            redirectUrl.searchParams.set(
                "googleMigration",
                "success",
            );
        }

        redirectUrl.searchParams.delete("googleAuthError");

        return clearMigrationCookie(
            NextResponse.redirect(redirectUrl),
        );
    } catch (error) {
        console.error(
            "[LUNAS] Google OAuth callback error:",
            error,
        );

        redirectUrl.searchParams.set(
            "googleAuthError",
            "callback_failed",
        );

        return NextResponse.redirect(redirectUrl);
    }
}