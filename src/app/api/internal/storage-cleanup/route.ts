
import "server-only";

import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createServiceClient } from "@/lib/supabase/service";
import { deletePaymentProof } from "@/server/storage/r2";

type CleanupJob = {
    job_id: string;
    storage_path: string;
};

function isCleanupJob(value: unknown): value is CleanupJob {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const job = value as Record<string, unknown>;

    return (
        typeof job.job_id === "string" &&
        job.job_id.trim().length > 0 &&
        typeof job.storage_path === "string" &&
        job.storage_path.trim().length > 0
    );
}

function isAuthorized(request: Request): boolean {
    const secret = process.env.CRON_SECRET?.trim();

    if (!secret) return false;

    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) return false;

    const providedSecret = authorization.slice(7);

    const expected = Buffer.from(secret);
    const provided = Buffer.from(providedSecret);

    if (expected.length !== provided.length) return false;

    return timingSafeEqual(expected, provided);
}

function noStoreHeaders() {
    return {
        "Cache-Control": "no-store",
    };
}

export async function POST(request: Request) {
    if (!isAuthorized(request)) {
        return Response.json(
            {
                success: false,
                error: "Unauthorized.",
            },
            {
                status: 401,
                headers: noStoreHeaders(),
            },
        );
    }

    let supabase: SupabaseClient;

    try {
        supabase = createServiceClient();
    } catch (error) {
        console.error(
            "[LUNAS] Storage cleanup service configuration error.",
            error,
        );

        return Response.json(
            {
                success: false,
                error: "Cleanup service configuration is unavailable.",
            },
            {
                status: 503,
                headers: noStoreHeaders(),
            },
        );
    }

    const { data, error: claimError } = await supabase.rpc(
        "claim_storage_cleanup_jobs",
    );

    if (claimError) {
        console.error(
            "[LUNAS] Failed to claim storage cleanup jobs.",
            claimError,
        );

        return Response.json(
            {
                success: false,
                error: "Failed to claim cleanup jobs.",
            },
            {
                status: 500,
                headers: noStoreHeaders(),
            },
        );
    }

    if (!Array.isArray(data)) {
        return Response.json(
            {
                success: false,
                error: "Invalid cleanup job response.",
            },
            {
                status: 500,
                headers: noStoreHeaders(),
            },
        );
    }

    const validJobs = data.filter(isCleanupJob);
    const invalidJobs = data.length - validJobs.length;

    if (invalidJobs > 0) {
        console.error(
            "[LUNAS] Invalid storage cleanup jobs received.",
            { invalidJobs },
        );
    }

    let completed = 0;
    let failed = invalidJobs;

    for (const job of validJobs) {
        try {
            await deletePaymentProof(job.storage_path);

            const { data: completionResult, error } = await supabase.rpc(
                "complete_storage_cleanup_job",
                {
                    p_job_id: job.job_id,
                },
            );

            if (error || completionResult !== true) {
                throw new Error(
                    error?.message ??
                        "Failed to mark cleanup job as completed.",
                );
            }

            completed++;
        } catch (error) {
            failed++;

            const errorMessage =
                error instanceof Error
                    ? error.message
                    : "Unknown storage cleanup error.";

            try {
                const { error: failureUpdateError } = await supabase.rpc(
                    "fail_storage_cleanup_job",
                    {
                        p_job_id: job.job_id,
                        p_error: errorMessage.slice(0, 1000),
                    },
                );

                if (failureUpdateError) {
                    console.error(
                        "[LUNAS] Failed to persist cleanup job failure.",
                        {
                            jobId: job.job_id,
                            error: failureUpdateError.message,
                        },
                    );
                }
            } catch (failureError) {
                console.error(
                    "[LUNAS] Unexpected error while recording cleanup failure.",
                    {
                        jobId: job.job_id,
                        error: failureError,
                    },
                );
            }

            console.error(
                "[LUNAS] Storage cleanup job failed.",
                {
                    jobId: job.job_id,
                    error: errorMessage,
                },
            );
        }
    }

    const success = failed === 0;

    return Response.json(
        {
            success,
            data: {
                claimed: data.length,
                completed,
                failed,
            },
        },
        {
            status: success ? 200 : 500,
            headers: noStoreHeaders(),
        },
    );
}
