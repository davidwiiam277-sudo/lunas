import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

const COOKIE_NAME = "lunas_guest_migration_ticket";
const TICKET_TTL_SECONDS = 15 * 60;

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

        if (user.is_anonymous !== true) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "Tiket migrasi hanya dapat dibuat oleh Guest.",
                },
                { status: 403 },
            );
        }

        const rawToken = randomBytes(32).toString("hex");

        const tokenHash = createHash("sha256")
            .update(rawToken)
            .digest("hex");

        const { error: ticketError } = await supabase.rpc(
            "create_guest_migration_ticket",
            {
                p_token_hash: tokenHash,
            },
        );

        if (ticketError) {
            console.error(
                "[LUNAS] Failed to create Guest migration ticket:",
                ticketError.message,
            );

            return NextResponse.json(
                {
                    success: false,
                    message: "Gagal menyiapkan migrasi akun.",
                },
                { status: 500 },
            );
        }

        const response = NextResponse.json({
            success: true,
        });

        response.cookies.set({
            name: COOKIE_NAME,
            value: rawToken,
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: TICKET_TTL_SECONDS,
        });

        return response;
    } catch (error) {
        console.error(
            "[LUNAS] Migration ticket endpoint failed:",
            error,
        );

        return NextResponse.json(
            {
                success: false,
                message: "Gagal menyiapkan migrasi akun.",
            },
            { status: 500 },
        );
    }
}