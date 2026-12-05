
import { requireOrganizer } from "@/server/auth/require-organizer";
import { apiErrorResponse } from "@/server/errors/api-error";
import { getOrganizerBillShareToken } from "@/server/dal/organizer-dal";
import { decryptShareToken } from "@/server/security/share-token";

type RouteContext = {
    params: Promise<{ billId: string }>;
};

export async function GET(
    _request: Request,
    { params }: RouteContext,
) {
    const auth = await requireOrganizer();

    if (!auth.ok) return auth.response;

    try {
        const { billId } = await params;

        if (
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(billId)
        ) {
            return apiErrorResponse({
                status: 400,
                code: "INVALID_BILL_ID",
                message: "ID tagihan tidak valid.",
            });
        }

        const ciphertext = await getOrganizerBillShareToken(
            auth.context,
            billId,
        );

        const shareToken = decryptShareToken(ciphertext);

        return Response.json(
            {
                success: true,
                data: { shareToken },
            },
            {
                status: 200,
                headers: { "Cache-Control": "no-store" },
            },
        );
    } catch {
        return apiErrorResponse({
            status: 404,
            code: "SHARE_LINK_NOT_FOUND",
            message: "Link tagihan tidak ditemukan atau kamu tidak memiliki akses.",
        });
    }
}
