export type ApiErrorOptions = {
    status: number;
    code: string;
    message: string;
};

export function apiErrorResponse({
    status,
    code,
    message,
}: ApiErrorOptions): Response {
    if (!Number.isInteger(status) || status < 400 || status > 599) {
        throw new Error("API error status must be an HTTP error status (400-599).");
    }

    if (!code.trim() || !message.trim()) {
        throw new Error("API error code and message cannot be empty.");
    }

    return Response.json(
        {
            success: false,
            error: {
                code,
                message,
            },
        },
        {
            status,
            headers: {
                "Cache-Control": "no-store",
            },
        },
    );
}
