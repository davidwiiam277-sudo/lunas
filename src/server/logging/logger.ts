import { serverEnv, type LogLevel } from "../config/env";

const LOG_PRIORITY: Record<LogLevel, number> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
};

type LogContext = Record<string, unknown>;

function shouldLog(level: LogLevel): boolean {
    return LOG_PRIORITY[level] >= LOG_PRIORITY[serverEnv.logLevel];
}

function writeLog(
    level: LogLevel,
    message: string,
    context?: LogContext,
): void {
    if (!shouldLog(level)) {
        return;
    }

    const entry = {
        timestamp: new Date().toISOString(),
        level,
        service: "lunas",
        message,
        ...(context ? { context } : {}),
    };

    const output = JSON.stringify(entry);

    switch (level) {
        case "debug":
        case "info":
            console.info(output);
            break;
        case "warn":
            console.warn(output);
            break;
        case "error":
            console.error(output);
            break;
    }
}

export const logger = Object.freeze({
    debug: (message: string, context?: LogContext) =>
        writeLog("debug", message, context),

    info: (message: string, context?: LogContext) =>
        writeLog("info", message, context),

    warn: (message: string, context?: LogContext) =>
        writeLog("warn", message, context),

    error: (message: string, context?: LogContext) =>
        writeLog("error", message, context),
});
