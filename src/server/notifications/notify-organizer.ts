
import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { sendWebPush } from "@/server/notifications/web-push";

type NotificationEvent =
    | "payment_confirmation"
    | "payment_proof";

type NotifyOrganizerInput = {
    shareTokenHash: string;
    participantId: string;
    event: NotificationEvent;
};

type BillNotificationRecord = {
    id: string;
    name: string | null;
    owner_id: string | null;
};

type ParticipantNotificationRecord = {
    name: string | null;
};

type PushSubscriptionRecord = {
    id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
};

type WebPushError = {
    statusCode?: number;
};

export async function notifyOrganizerOfParticipantPayment({
    shareTokenHash,
    participantId,
    event,
}: NotifyOrganizerInput): Promise<void> {
    try {
        const admin = createAdminClient();

        const { data: billData, error: billError } = await admin
            .from("bills")
            .select("id, name, owner_id")
            .eq("share_token_hash", shareTokenHash)
            .maybeSingle();

        if (billError) {
            console.error(
                "[Web Push] Failed to resolve bill owner:",
                billError,
            );
            return;
        }

        const bill =
            billData as unknown as BillNotificationRecord | null;

        if (!bill?.id || !bill.owner_id) {
            console.warn(
                "[Web Push] Bill or organizer owner not found.",
            );
            return;
        }

        const { data: participantData, error: participantError } =
            await admin
                .from("participants")
                .select("name")
                .eq("id", participantId)
                .eq("bill_id", bill.id)
                .maybeSingle();

        if (participantError) {
            console.error(
                "[Web Push] Failed to resolve participant:",
                participantError,
            );
            return;
        }

        const participant =
            participantData as unknown as ParticipantNotificationRecord | null;

        if (!participant) {
            console.warn(
                "[Web Push] Participant not found in bill.",
            );
            return;
        }

        const { data: subscriptions, error: subscriptionError } =
            await admin
                .from("push_subscriptions")
                .select("id, endpoint, p256dh, auth")
                .eq("user_id", bill.owner_id);

        if (subscriptionError) {
            console.error(
                "[Web Push] Failed to load subscriptions:",
                subscriptionError,
            );
            return;
        }

        if (!subscriptions?.length) {
            return;
        }

        const subscriptionRecords =
            subscriptions as unknown as PushSubscriptionRecord[];

        const participantName =
            participant.name?.trim() || "Seorang peserta";

        const billName =
            bill.name?.trim() || "tagihan";

        const isProof = event === "payment_proof";

        const payload = {
            title: isProof
                ? "Bukti pembayaran baru"
                : "Konfirmasi pembayaran baru",
            body: isProof
                ? `${participantName} mengunggah bukti pembayaran untuk ${billName}.`
                : `${participantName} mengirim konfirmasi pembayaran untuk ${billName}.`,
            url: `/?billId=${encodeURIComponent(bill.id)}`,
        };

        const results = await Promise.allSettled(
            subscriptionRecords.map((subscription) =>
                sendWebPush(
                    {
                        endpoint: subscription.endpoint,
                        p256dh: subscription.p256dh,
                        auth: subscription.auth,
                    },
                    payload,
                ),
            ),
        );

        const expiredIds: string[] = [];

        results.forEach((result, index) => {
            if (result.status === "fulfilled") {
                return;
            }

            const error = result.reason as WebPushError;
            const subscription = subscriptionRecords[index];

            if (
                error?.statusCode === 404 ||
                error?.statusCode === 410
            ) {
                expiredIds.push(subscription.id);
                return;
            }

            console.error(
                "[Web Push] Delivery failed:",
                {
                    subscriptionId: subscription.id,
                    statusCode: error?.statusCode,
                    error: result.reason,
                },
            );
        });

        if (expiredIds.length > 0) {
            const { error: deleteError } = await admin
                .from("push_subscriptions")
                .delete()
                .in("id", expiredIds);

            if (deleteError) {
                console.error(
                    "[Web Push] Failed to remove expired subscriptions:",
                    deleteError,
                );
            }
        }
    } catch (error) {
        console.error(
            "[Web Push] Organizer notification failed:",
            error,
        );
    }
}
