
import "server-only";

import {
    createCipheriv,
    createDecipheriv,
    createHash,
    randomBytes,
} from "node:crypto";

import { serverEnv } from "../config/env";

const ALGORITHM = "aes-256-gcm";
const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const ENCRYPTION_VERSION = "v1";

export type GeneratedShareToken = {
    rawToken: string;
    tokenHash: string;
    ciphertext: string;
};

export function generateShareToken(): GeneratedShareToken {
    const rawToken = randomBytes(TOKEN_BYTES).toString("base64url");

    return {
        rawToken,
        tokenHash: hashShareToken(rawToken),
        ciphertext: encryptShareToken(rawToken),
    };
}

export function hashShareToken(rawToken: string): string {
    validateRawToken(rawToken);

    return createHash("sha256")
        .update(rawToken, "utf8")
        .digest("hex");
}

export function encryptShareToken(rawToken: string): string {
    validateRawToken(rawToken);

    const iv = randomBytes(12);

    const cipher = createCipheriv(
        ALGORITHM,
        serverEnv.shareTokenEncryptionKey,
        iv,
    );

    const encrypted = Buffer.concat([
        cipher.update(rawToken, "utf8"),
        cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    return [
        ENCRYPTION_VERSION,
        iv.toString("base64url"),
        authTag.toString("base64url"),
        encrypted.toString("base64url"),
    ].join(".");
}

export function decryptShareToken(ciphertext: string): string {
    const parts = ciphertext.split(".");

    if (parts.length !== 4 || parts[0] !== ENCRYPTION_VERSION) {
        throw new Error("Invalid encrypted share token format.");
    }

    const [, encodedIv, encodedTag, encodedData] = parts;

    const iv = Buffer.from(encodedIv, "base64url");
    const authTag = Buffer.from(encodedTag, "base64url");
    const encrypted = Buffer.from(encodedData, "base64url");

    if (iv.length !== 12 || authTag.length !== 16 || encrypted.length === 0) {
        throw new Error("Invalid encrypted share token payload.");
    }

    const decipher = createDecipheriv(
        ALGORITHM,
        serverEnv.shareTokenEncryptionKey,
        iv,
    );

    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
        decipher.update(encrypted),
        decipher.final(),
    ]);

    const rawToken = decrypted.toString("utf8");

    validateRawToken(rawToken);

    return rawToken;
}

function validateRawToken(rawToken: string): void {
    if (!TOKEN_PATTERN.test(rawToken)) {
        throw new Error("Invalid share token.");
    }
}
