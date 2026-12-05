
import { getOrganizerAuth } from "@/server/auth/organizer-auth";

type SubscriptionKeys = {
    p256dh: string;
    auth: string;
};

type SubscriptionPayload = {
    endpoint: string;
    keys: SubscriptionKeys;
};

function errorResponse(
    code: string,
    message: string,
    status: number,
) {
    return Response.json(
        {
            success: false,
            error: { code, message },
        },
        {
            status,
            headers: { "Cache-Control": "no-store" },
        },
    );
}

function isRecord(
    value: unknown,
): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    );
}

function parseSubscription(
    value: unknown,
): SubscriptionPayload | null {
    if (!isRecord(value) || !isRecord(value.keys)) {
        return null;
    }

    const { endpoint, keys } = value;

    if (
        typeof endpoint !== "string" ||
        endpoint.length > 2048 ||
        !endpoint.startsWith("https://") ||
        typeof keys.p256dh !== "string" ||
        keys.p256dh.length < 20 ||
        keys.p256dh.length > 256 ||
        typeof keys.auth !== "string" ||
        keys.auth.length < 10 ||
        keys.auth.length > 256
    ) {
        return null;
    }

    return {
        endpoint,
        keys: {
            p256dh: keys.p256dh,
            auth: keys.auth,
        },
    };
}

export async function POST(request: Request) {
    try {
        const authResult = await getOrganizerAuth();

        if (authResult.status !== "authenticated") {
            return errorResponse(
                "UNAUTHORIZED",
                "Silakan masuk kembali untuk mengaktifkan notifikasi.",
                401,
            );
        }

        let body: unknown;

        try {
            body = await request.json();
        } catch {
            return errorResponse(
                "INVALID_REQUEST",
                "Data subscription tidak valid.",
                400,
            );
        }

        const subscription = parseSubscription(body);

        if (!subscription) {
            return errorResponse(
                "INVALID_SUBSCRIPTION",
                "Data subscription browser tidak valid.",
                400,
            );
        }

        const { error } = await authResult.context.supabase
            .from("push_subscriptions")
            .upsert(
                {
                    user_id: authResult.context.user.id,
                    endpoint: subscription.endpoint,
                    p256dh: subscription.keys.p256dh,
                    auth: subscription.keys.auth,
                    updated_at: new Date().toISOString(),
                },
                {
                    onConflict: "endpoint",
                },
            );

        if (error) {
            console.error(
                "[Push Subscription] Save failed",
                error,
            );

            return errorResponse(
                "SUBSCRIPTION_SAVE_FAILED",
                "Pengaturan notifikasi gagal disimpan.",
                500,
            );
        }

        return Response.json(
            { success: true },
            {
                status: 200,
                headers: { "Cache-Control": "no-store" },
            },
        );
    } catch (error) {
        console.error("[Push Subscription POST]", error);

        return errorResponse(
            "INTERNAL_SERVER_ERROR",
            "Terjadi kesalahan saat mengaktifkan notifikasi.",
            500,
        );
    }
}

export async function DELETE(request: Request) {
    try {
        const authResult = await getOrganizerAuth();

        if (authResult.status !== "authenticated") {
            return errorResponse(
                "UNAUTHORIZED",
                "Silakan masuk kembali untuk mengatur notifikasi.",
                401,
            );
        }

        let body: unknown;

        try {
            body = await request.json();
        } catch {
            return errorResponse(
                "INVALID_REQUEST",
                "Data subscription tidak valid.",
                400,
            );
        }

        if (
            !isRecord(body) ||
            typeof body.endpoint !== "string" ||
            body.endpoint.length > 2048 ||
            !body.endpoint.startsWith("https://")
        ) {
            return errorResponse(
                "INVALID_SUBSCRIPTION",
                "Endpoint subscription tidak valid.",
                400,
            );
        }

        const { error } = await authResult.context.supabase
            .from("push_subscriptions")
            .delete()
            .eq("user_id", authResult.context.user.id)
            .eq("endpoint", body.endpoint);

        if (error) {
            console.error(
                "[Push Subscription] Delete failed",
                error,
            );

            return errorResponse(
                "SUBSCRIPTION_DELETE_FAILED",
                "Pengaturan notifikasi gagal diperbarui.",
                500,
            );
        }

        return Response.json(
            { success: true },
            {
                status: 200,
                headers: { "Cache-Control": "no-store" },
            },
        );
    } catch (error) {
        console.error("[Push Subscription DELETE]", error);

        return errorResponse(
            "INTERNAL_SERVER_ERROR",
            "Terjadi kesalahan saat menonaktifkan notifikasi.",
            500,
        );
    }
}
