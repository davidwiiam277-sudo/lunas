
import "server-only";

import type { OrganizerAuthContext } from "@/server/auth/auth-types";
import { logger } from "@/server/logging/logger";
import { generateShareToken } from "@/server/security/share-token";

const ORGANIZER_BILL_COLUMNS = [
    "id",
    "owner_id",
    "name",
    "status",
    "split_evenly_enabled",
    "proof_required",
    "created_at",
    "updated_at",
    "shared_at",
    "completed_at",
].join(",");

export async function getOrganizerBills(
    context: OrganizerAuthContext,
) {
    const { data, error } = await context.supabase
        .from("bills")
        .select(ORGANIZER_BILL_COLUMNS)
        .eq("owner_id", context.user.id)
        .order("updated_at", { ascending: false });

    if (error) {
        logger.error("Failed to retrieve Organizer bills.", {
            operation: "getOrganizerBills",
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint,
        });

        throw new Error("Failed to retrieve Organizer bills.");
    }

    return data;
}

export async function getOrganizerBillById(
    context: OrganizerAuthContext,
    billId: string,
) {
    const { data, error } = await context.supabase
        .from("bills")
        .select(ORGANIZER_BILL_COLUMNS)
        .eq("owner_id", context.user.id)
        .eq("id", billId)
        .maybeSingle();

    if (error) {
        logger.error("Failed to retrieve Organizer bill.", {
            operation: "getOrganizerBillById",
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint,
        });

        throw new Error("Failed to retrieve Organizer bill.");
    }

    return data;
}

export type PublishBillParticipant = {
    id: string;
    name: string;
    isOrganizer: boolean;
};

export type PublishBillItem = {
    id: string;
    name: string;
    quantity: number;
    unitPrice: number;
    allocations: Array<{
        participantId: string;
        amount: number;
    }>;
};

export type PublishBillCharges = {
    taxAmount: number;
    taxTreatment: "included" | "excluded" | "unknown";
    serviceChargeAmount: number;
    discountAmount: number;
};

export type PublishBillPaymentDestination =
    | {
          type: "Bank" | "E-Wallet";
          provider: string;
          accountNumber: string;
          accountHolderName: string;
      }
    | {
          type: "Other";
          details: string;
      };

export type PublishBillInput = {
    // API memastikan judul selalu berupa string melalui fallback.
    billTitle: string;
    billDate: string | null;
    merchant: string | null;
    notes: string | null;
    splitEvenlyEnabled: boolean;
    proofRequired: boolean;
    participants: PublishBillParticipant[];
    items: PublishBillItem[];
    charges: PublishBillCharges;
    paymentDestination: PublishBillPaymentDestination | null;
};

export async function publishOrganizerBill(
    context: OrganizerAuthContext,
    input: PublishBillInput,
) {
    const token = generateShareToken();

    const { data, error } = await context.supabase.rpc(
        "publish_bill_with_payment_settings",
        {
            p_bill_title: input.billTitle,
            p_bill_date: input.billDate,
            p_merchant: input.merchant,
            p_notes: input.notes,
            p_split_evenly_enabled: input.splitEvenlyEnabled,
            p_proof_required: input.proofRequired,

            p_participants: input.participants.map((participant) => ({
                id: participant.id,
                name: participant.name,
                isOrganizer: participant.isOrganizer,
            })),

            p_items: input.items.map((item) => ({
                id: item.id,
                name: item.name,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                allocations: item.allocations.map((allocation) => ({
                    participantId: allocation.participantId,
                    amount: allocation.amount,
                })),
            })),

            p_share_token_hash: token.tokenHash,
            p_share_token_ciphertext: token.ciphertext,

            p_charges: {
                taxAmount: input.charges.taxAmount,
                taxTreatment: input.charges.taxTreatment,
                serviceChargeAmount:
                    input.charges.serviceChargeAmount,
                discountAmount: input.charges.discountAmount,
            },

            p_payment_destination: input.paymentDestination
                ? { ...input.paymentDestination }
                : null,
        },
    );

    if (error) {
        logger.error("Failed to publish Organizer bill.", {
            operation: "publishOrganizerBill",
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint,
        });

        throw new Error("Failed to publish Organizer bill.");
    }

    if (typeof data !== "string" || !data) {
        logger.error("Publish Organizer bill returned an invalid ID.", {
            operation: "publishOrganizerBill",
        });

        throw new Error("Failed to publish Organizer bill.");
    }

    return {
        billId: data,
        shareToken: token.rawToken,
    };
}

export async function getOrganizerBillShareToken(
    context: OrganizerAuthContext,
    billId: string,
) {
    const { data, error } = await context.supabase.rpc(
        "get_owned_bill_share_token_ciphertext",
        {
            p_bill_id: billId,
        },
    );

    if (error || typeof data !== "string" || !data) {
        logger.error("Failed to retrieve Organizer share token.", {
            operation: "getOrganizerBillShareToken",
            code: error?.code,
            message: error?.message,
        });

        throw new Error("Failed to retrieve Organizer share token.");
    }

    return data;
}
