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

export async function POST(request: NextRequest) {
    const origin = request.headers.get("origin");

    if (!origin || origin !== request.nextUrl.origin) {
        return NextResponse.json(
            {
                success: false,
                message: "Origin tidak valid.",
            },
            { status: 403 },
        );
    }

    const rawTicket =
        request.cookies.get(COOKIE_NAME)?.value;

    if (!rawTicket) {
        return NextResponse.json(
            {
                success: false,
                code: "MIGRATION_TICKET_MISSING",
                message:
                    "Tiket migrasi tidak ditemukan atau sudah kedaluwarsa.",
            },
            { status: 400 },
        );
    }

    try {
        const supabase = await createClient();

        const {
            data: { user },
            error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Sesi tidak valid.",
                },
                { status: 401 },
            );
        }

        if (user.is_anonymous === true) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Masuk dengan Google atau email terlebih dahulu.",
                },
                { status: 403 },
            );
        }

        const tokenHash = createHash("sha256")
            .update(rawTicket)
            .digest("hex");

        const { data, error } = await supabase.rpc(
            "consume_guest_migration_ticket",
            {
                p_token_hash: tokenHash,
            },
        );

        if (error || data?.success !== true) {
            console.error(
                "[LUNAS] Guest migration retry failed:",
                error?.message ??
                    "Migration RPC returned unsuccessful result.",
            );

            return NextResponse.json(
                {
                    success: false,
                    code: "MIGRATION_RETRY_FAILED",
                    message:
                        "Migrasi belum berhasil. Silakan coba kembali.",
                },
                { status: 409 },
            );
        }

        return clearMigrationCookie(
            NextResponse.json({
                success: true,
                data,
            }),
        );
    } catch (error) {
        console.error(
            "[LUNAS] Guest migration retry error:",
            error,
        );

        return NextResponse.json(
            {
                success: false,
                message:
                    "Terjadi kesalahan saat mengulang migrasi.",
            },
            { status: 500 },
        );
    }
}