
import "server-only";

import * as webpush from "web-push";

let vapidConfigured = false;

function configureWebPush() {
    if (vapidConfigured) {
        return;
    }

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;

    if (!publicKey || !privateKey || !subject) {
        throw new Error(
            "Web Push VAPID environment variables are missing.",
        );
    }

    webpush.setVapidDetails(
        subject,
        publicKey,
        privateKey,
    );

    vapidConfigured = true;
}

export function getVapidPublicKey(): string {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

    if (!publicKey) {
        throw new Error("VAPID public key is missing.");
    }

    return publicKey;
}

export async function sendWebPush(
    subscription: {
        endpoint: string;
        p256dh: string;
        auth: string;
    },
    payload: {
        title: string;
        body: string;
        url?: string;
    },
) {
    configureWebPush();

    try {
        return await webpush.sendNotification(
            {
                endpoint: subscription.endpoint,
                keys: {
                    p256dh: subscription.p256dh,
                    auth: subscription.auth,
                },
            },
            JSON.stringify({
                title: payload.title,
                body: payload.body,
                url: payload.url ?? "/",
            }),
            {
                TTL: 60 * 60,
            },
        );
    } catch (error) {
        const pushError = error as {
            statusCode?: number;
            body?: string;
            message?: string;
        };

        console.error("[Web Push] Delivery failed:", {
            statusCode: pushError.statusCode,
            message: pushError.message,
            body: pushError.body,
        });

        throw error;
    }
}
