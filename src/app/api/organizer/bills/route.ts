import { validBillDate } from "@/features/bill/lib/billDate";

import { apiErrorResponse } from "@/server/errors/api-error";
import { requireOrganizer } from "@/server/auth/require-organizer";
import {
    getOrganizerBills,
    publishOrganizerBill,
    type PublishBillCharges,
    type PublishBillItem,
    type PublishBillParticipant,
    type PublishBillPaymentDestination,
} from "@/server/dal/organizer-dal";

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    );
}

function isSafeNonNegativeInteger(value: unknown): value is number {
    return (
        typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value >= 0
    );
}

function getNonEmptyString(
    value: unknown,
    maxLength: number,
): string | null {
    if (typeof value !== "string") return null;

    const normalized = value.trim();

    if (!normalized || normalized.length > maxLength) {
        return null;
    }

    return normalized;
}


function parseCharges(value: unknown): PublishBillCharges | null {
    // Biaya tambahan bersifat opsional.
    // Jika tidak ada data, status pajak tetap unknown.
    if (value === undefined || value === null) {
        return {
            taxAmount: 0,
            taxTreatment: "unknown",
            serviceChargeAmount: 0,
            discountAmount: 0,
        };
    }

    if (!isRecord(value)) return null;

    // Mendukung dua format:
    // 1. Format flat dari page.tsx
    // 2. Format nested dari implementasi sebelumnya
    function parseAmount(
        flatValue: unknown,
        nestedSection: unknown,
    ): number | null {
        const amount = isRecord(nestedSection)
            ? nestedSection.amount
            : flatValue;

        if (
            amount === undefined ||
            amount === null ||
            amount === ""
        ) {
            return 0;
        }

        return isSafeNonNegativeInteger(amount)
            ? amount
            : null;
    }

    const taxAmount = parseAmount(
        value.taxAmount,
        value.tax,
    );

    const serviceChargeAmount = parseAmount(
        value.serviceChargeAmount,
        value.serviceCharge,
    );

    const discountAmount = parseAmount(
        value.discountAmount,
        value.discount,
    );

    const taxTreatment =
        value.taxTreatment === undefined ||
        value.taxTreatment === null ||
        value.taxTreatment === ""
            ? "unknown"
            : value.taxTreatment;

    if (
        taxAmount === null ||
        serviceChargeAmount === null ||
        discountAmount === null ||
        (
            taxTreatment !== "included" &&
            taxTreatment !== "excluded" &&
            taxTreatment !== "unknown"
        )
    ) {
        return null;
    }

    return {
        taxAmount,
        taxTreatment,
        serviceChargeAmount,
        discountAmount,
    };
}

function parsePaymentDestination(
    value: unknown,
): PublishBillPaymentDestination | null | undefined {
    // undefined = payload tidak valid; null = tidak ada destination.
    if (value === undefined || value === null) return null;

    if (!isRecord(value)) return undefined;

    if (value.type === "Bank" || value.type === "E-Wallet") {
        const provider = getNonEmptyString(value.provider, 120);
        const accountNumber = getNonEmptyString(
            value.accountNumber,
            120,
        );
        const accountHolderName = getNonEmptyString(
            value.accountHolderName,
            160,
        );

        if (!provider || !accountNumber || !accountHolderName) {
            return undefined;
        }

        return {
            type: value.type,
            provider,
            accountNumber,
            accountHolderName,
        };
    }

    // Format legacy: { id, details }.
    if (typeof value.details === "string") {
        const details = getNonEmptyString(value.details, 1000);

        if (!details) return undefined;

        return {
            type: "Other",
            details,
        };
    }

    return undefined;
}

export async function GET() {
    const auth = await requireOrganizer();

    if (!auth.ok) return auth.response;

    try {
        const bills = await getOrganizerBills(auth.context);

        return Response.json(
            {
                success: true,
                data: { bills },
            },
            {
                status: 200,
                headers: { "Cache-Control": "no-store" },
            },
        );
    } catch {
        return apiErrorResponse({
            status: 500,
            code: "ORGANIZER_BILLS_FETCH_FAILED",
            message: "Gagal memuat daftar tagihan.",
        });
    }
}

export async function POST(request: Request) {
    const auth = await requireOrganizer();

    if (!auth.ok) return auth.response;

    try {
        const body: unknown = await request.json();

        if (!isRecord(body)) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_REQUEST",
                message: "Data tagihan tidak valid.",
            });
        }

        // Judul tagihan opsional.
        const billTitle =
            typeof body.billTitle === "string"
                ? body.billTitle.trim() || null
                : null;

        if (
            (billTitle !== null && billTitle.length > 160) ||
            !Array.isArray(body.participants) ||
            !Array.isArray(body.items) ||
            typeof body.splitEvenlyEnabled !== "boolean" ||
            typeof body.proofRequired !== "boolean"
        ) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_BILL_DATA",
                message: "Informasi tagihan belum lengkap atau tidak valid.",
            });
        }

        // =================================================
        // PARTICIPANTS
        // =================================================

        const participants: PublishBillParticipant[] = [];

        for (const value of body.participants) {
            if (!isRecord(value)) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_PARTICIPANTS",
                    message: "Data peserta tidak valid.",
                });
            }

            if (
                typeof value.id !== "string" ||
                !UUID_REGEX.test(value.id) ||
                typeof value.name !== "string" ||
                typeof value.isOrganizer !== "boolean"
            ) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_PARTICIPANTS",
                    message: "Data peserta tidak valid.",
                });
            }

            const name = value.name.trim();

            if (!name || name.length > 100) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_PARTICIPANT_NAME",
                    message:
                        "Nama peserta harus diisi dan maksimal 100 karakter.",
                });
            }

            participants.push({
                id: value.id,
                name,
                isOrganizer: value.isOrganizer,
            });
        }

        const organizerCount = participants.filter(
            (participant) => participant.isOrganizer,
        ).length;

        const normalizedNames = participants.map(
            (participant) =>
                participant.name.toLocaleLowerCase("id-ID"),
        );

        if (
            participants.length < 2 ||
            organizerCount !== 1 ||
            new Set(
                participants.map((participant) => participant.id),
            ).size !== participants.length ||
            new Set(normalizedNames).size !== normalizedNames.length
        ) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_PARTICIPANTS",
                message:
                    "Pastikan ada satu Organizer dan minimal satu peserta, tanpa nama atau ID duplikat.",
            });
        }

        const participantIds = new Set(
            participants.map((participant) => participant.id),
        );

        // =================================================
        // BILL ITEMS & ALLOCATIONS
        // =================================================

        if (body.items.length === 0) {
            return apiErrorResponse({
                status: 400,
                code: "BILL_ITEMS_REQUIRED",
                message: "Tagihan harus memiliki minimal satu item.",
            });
        }

        const items: PublishBillItem[] = [];
        const itemIds = new Set<string>();
        const allocatedParticipantIds = new Set<string>();

        for (const value of body.items) {
            if (!isRecord(value)) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_BILL_ITEMS",
                    message: "Data item tagihan tidak valid.",
                });
            }

            if (
                typeof value.id !== "string" ||
                !UUID_REGEX.test(value.id) ||
                typeof value.name !== "string" ||
                typeof value.quantity !== "number" ||
                !Number.isSafeInteger(value.quantity) ||
                value.quantity <= 0 ||
                !isSafeNonNegativeInteger(value.unitPrice) ||
                !Array.isArray(value.allocations)
            ) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_BILL_ITEMS",
                    message: "Data item tagihan tidak valid.",
                });
            }

            if (itemIds.has(value.id)) {
                return apiErrorResponse({
                    status: 400,
                    code: "DUPLICATE_BILL_ITEMS",
                    message: "ID item tidak boleh duplikat.",
                });
            }

            const name = value.name.trim();

            if (!name || name.length > 160) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_ITEM_NAME",
                    message:
                        "Nama item harus diisi dan maksimal 160 karakter.",
                });
            }

            const itemTotal = value.quantity * value.unitPrice;

            if (!Number.isSafeInteger(itemTotal)) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_ITEM_TOTAL",
                    message:
                        "Total harga item melebihi batas angka yang didukung.",
                });
            }

            if (value.allocations.length === 0) {
                return apiErrorResponse({
                    status: 400,
                    code: "INVALID_ITEM_ALLOCATIONS",
                    message: `Item "${name}" belum memiliki alokasi peserta.`,
                });
            }

            const allocations: PublishBillItem["allocations"] = [];
            const itemParticipantIds = new Set<string>();

            let allocationTotal = 0;

            for (const allocationValue of value.allocations) {
                if (!isRecord(allocationValue)) {
                    return apiErrorResponse({
                        status: 400,
                        code: "INVALID_ITEM_ALLOCATIONS",
                        message: "Data pembagian item tidak valid.",
                    });
                }

                if (
                    typeof allocationValue.participantId !== "string" ||
                    !UUID_REGEX.test(allocationValue.participantId) ||
                    !participantIds.has(allocationValue.participantId) ||
                    itemParticipantIds.has(allocationValue.participantId) ||
                    !isSafeNonNegativeInteger(allocationValue.amount)
                ) {
                    return apiErrorResponse({
                        status: 400,
                        code: "INVALID_ITEM_ALLOCATIONS",
                        message:
                            "Alokasi item memiliki peserta atau nominal yang tidak valid.",
                    });
                }

                allocationTotal += allocationValue.amount;

                if (!Number.isSafeInteger(allocationTotal)) {
                    return apiErrorResponse({
                        status: 400,
                        code: "INVALID_ITEM_ALLOCATIONS",
                        message:
                            "Total alokasi melebihi batas angka yang didukung.",
                    });
                }

                itemParticipantIds.add(allocationValue.participantId);
                allocatedParticipantIds.add(
                    allocationValue.participantId,
                );

                allocations.push({
                    participantId: allocationValue.participantId,
                    amount: allocationValue.amount,
                });
            }

            if (allocationTotal !== itemTotal) {
                return apiErrorResponse({
                    status: 400,
                    code: "ITEM_ALLOCATION_MISMATCH",
                    message:
                        `Total pembagian item "${name}" tidak sama dengan total harga item.`,
                });
            }

            itemIds.add(value.id);

            items.push({
                id: value.id,
                name,
                quantity: value.quantity,
                unitPrice: value.unitPrice,
                allocations,
            });
        }

        if (allocatedParticipantIds.size !== participantIds.size) {
            return apiErrorResponse({
                status: 400,
                code: "PARTICIPANT_WITHOUT_ALLOCATION",
                message:
                    "Setiap peserta harus mendapatkan minimal satu alokasi item.",
            });
        }

        // =================================================
        // BILL METADATA
        // =================================================

        const billDate =
            typeof body.billDate === "string" && body.billDate.trim()
                ? body.billDate.trim()
                : null;

        if (!validBillDate(billDate)) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_BILL_DATE",
                message: "Tanggal tagihan wajib diisi dengan tanggal yang valid.",
            });
        }

        const merchant =
            typeof body.merchant === "string"
                ? body.merchant.trim() || null
                : null;

        const notes =
            typeof body.notes === "string"
                ? body.notes.trim() || null
                : null;

        if (
            (merchant && merchant.length > 160) ||
            (notes && notes.length > 2000)
        ) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_BILL_METADATA",
                message:
                    "Informasi tambahan tagihan terlalu panjang.",
            });
        }

        // Judul kosong menggunakan merchant, lalu fallback "Tagihan".
        const normalizedBillTitle =
            billTitle ?? merchant ?? "Tagihan";

        // =================================================
        // CHARGES
        // =================================================

        const charges = parseCharges(body.charges);

        if (!charges) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_BILL_CHARGES",
                message:
                    "Nominal biaya atau perlakuan pajak tidak valid. Pastikan status pajak sudah ditentukan.",
            });
        }

        // =================================================
        // PAYMENT DESTINATION
        // =================================================

        const paymentSettings = isRecord(body.paymentSettings)
            ? body.paymentSettings
            : null;

        const destinationInput =
            body.paymentDestination !== undefined
                ? body.paymentDestination
                : paymentSettings?.destination;

        const paymentDestination =
            parsePaymentDestination(destinationInput);

        if (paymentDestination === undefined) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_PAYMENT_DESTINATION",
                message: "Tujuan pembayaran tidak valid atau belum lengkap.",
            });
        }

        // =================================================
        // ATOMIC PUBLISH
        // =================================================

        const result = await publishOrganizerBill(auth.context, {
            billTitle: normalizedBillTitle,
            billDate,
            merchant,
            notes,
            splitEvenlyEnabled: body.splitEvenlyEnabled,
            proofRequired: body.proofRequired,
            participants,
            items,
            charges,
            paymentDestination,
        });

        return Response.json(
            {
                success: true,
                data: {
                    billId: result.billId,
                    shareToken: result.shareToken,
                },
            },
            {
                status: 201,
                headers: { "Cache-Control": "no-store" },
            },
        );
    } catch {
        return apiErrorResponse({
            status: 400,
            code: "BILL_PUBLISH_FAILED",
            message:
                "Tagihan gagal dipublikasikan. Periksa data dan coba kembali.",
        });
    }
}
