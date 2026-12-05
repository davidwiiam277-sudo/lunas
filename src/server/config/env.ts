
import "server-only";

const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

function parseLogLevel(value: string | undefined): LogLevel {
    const candidate = (value ?? "info").trim().toLowerCase();

    if (!LOG_LEVELS.includes(candidate as LogLevel)) {
        throw new Error(
            `Invalid LOG_LEVEL: "${candidate}". Expected: ${LOG_LEVELS.join(", ")}.`,
        );
    }

    return candidate as LogLevel;
}

function parseShareTokenEncryptionKey(
    value: string | undefined,
): Buffer {
    if (!value) {
        throw new Error(
            "Missing SHARE_TOKEN_ENCRYPTION_KEY. Generate a 32-byte base64 key.",
        );
    }

    const normalized = value.trim();
    const key = Buffer.from(normalized, "base64");

    if (
        key.length !== 32 ||
        key.toString("base64") !== normalized
    ) {
        throw new Error(
            "Invalid SHARE_TOKEN_ENCRYPTION_KEY. Expected exactly 32 bytes encoded as base64.",
        );
    }

    return key;
}

const nodeEnv = process.env.NODE_ENV;

if (
    nodeEnv !== "development" &&
    nodeEnv !== "test" &&
    nodeEnv !== "production"
) {
    throw new Error("Invalid or missing NODE_ENV.");
}

export const serverEnv = Object.freeze({
    nodeEnv,
    logLevel: parseLogLevel(process.env.LOG_LEVEL),
    shareTokenEncryptionKey: parseShareTokenEncryptionKey(
        process.env.SHARE_TOKEN_ENCRYPTION_KEY,
    ),
});
