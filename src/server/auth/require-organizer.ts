import "server-only";

import { apiErrorResponse } from "@/server/errors/api-error";
import { getOrganizerAuth } from "./organizer-auth";

export async function requireOrganizer() {
    try {
        const result = await getOrganizerAuth();

        if (result.status === "unauthenticated") {
            return {
                ok: false as const,
                response: apiErrorResponse({
                    status: 401,
                    code: "UNAUTHENTICATED",
                    message: "Silakan masuk kembali untuk melanjutkan.",
                }),
            };
        }

        if (result.status === "unsupported") {
            return {
                ok: false as const,
                response: apiErrorResponse({
                    status: 403,
                    code: "ORGANIZER_ACCESS_DENIED",
                    message: "Identitas ini tidak memiliki akses Organizer.",
                }),
            };
        }

        return {
            ok: true as const,
            context: result.context,
        };
    } catch {
        return {
            ok: false as const,
            response: apiErrorResponse({
                status: 503,
                code: "AUTH_SERVICE_UNAVAILABLE",
                message: "Layanan autentikasi sedang tidak tersedia.",
            }),
        };
    }
}