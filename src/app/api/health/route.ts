import { apiErrorResponse } from "@/server/errors/api-error";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

export async function GET(): Promise<Response> {
    try {
        return Response.json(
            {
                success: true,
                data: {
                    status: "ok",
                    service: "lunas-api",
                    environment: serverEnv.nodeEnv,
                    timestamp: new Date().toISOString(),
                },
            },
            {
                status: 200,
                headers: {
                    "Cache-Control": "no-store",
                },
            },
        );
    } catch (error) {
        logger.error("Health check failed", {
            error: error instanceof Error ? error.message : "Unknown error",
        });

        return apiErrorResponse({
            status: 500,
            code: "HEALTH_CHECK_FAILED",
            message: "The health check could not be completed.",
        });
    }
}
