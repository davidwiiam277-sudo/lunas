import { apiErrorResponse } from "@/server/errors/api-error";
import { requireOrganizer } from "@/server/auth/require-organizer";

export async function DELETE(request: Request) {
    const auth = await requireOrganizer();

    if (!auth.ok) {
        return auth.response;
    }

    let body: unknown;

    try {
        body = await request.json();
    } catch {
        return apiErrorResponse({
            status: 400,
            code: "INVALID_REQUEST_BODY",
            message: "Format permintaan tidak valid.",
        });
    }

    if (
        typeof body !== "object" ||
        body === null ||
        !("billId" in body) ||
        typeof body.billId !== "string"
    ) {
        return apiErrorResponse({
            status: 400,
            code: "INVALID_BILL_ID",
            message: "ID tagihan tidak valid.",
        });
    }

    const billId = body.billId.trim();

    const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidRegex.test(billId)) {
        return apiErrorResponse({
            status: 400,
            code: "INVALID_BILL_ID",
            message: "ID tagihan tidak valid.",
        });
    }

    try {
        const { data, error } = await auth.context.supabase.rpc(
            "delete_bill_with_cleanup",
            {
                p_bill_id: billId,
            },
        );

        if (error) {
            return apiErrorResponse({
                status: 400,
                code: "BILL_DELETE_FAILED",
                message:
                    "Tagihan gagal dihapus. Pastikan tagihan masih dapat dihapus.",
            });
        }

        if (
            typeof data !== "object" ||
            data === null ||
            !("success" in data) ||
            data.success !== true
        ) {
            return apiErrorResponse({
                status: 500,
                code: "BILL_DELETE_RESULT_INVALID",
                message: "Hasil penghapusan tagihan tidak valid.",
            });
        }

        return Response.json(
            {
                success: true,
                data,
            },
            {
                status: 200,
                headers: {
                    "Cache-Control": "no-store",
                },
            },
        );
    } catch {
        return apiErrorResponse({
            status: 500,
            code: "BILL_DELETE_FAILED",
            message: "Terjadi kesalahan saat menghapus tagihan.",
        });
    }
}