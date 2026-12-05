
import "server-only";

const OCR_SPACE_ENDPOINT = "https://api.ocr.space/parse/image";
const MAX_FILE_SIZE = 1_000_000;
const REQUEST_TIMEOUT_MS = 45_000;

const SUPPORTED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
] as const;

type SupportedMimeType =
  (typeof SUPPORTED_MIME_TYPES)[number];

interface OcrSpaceWordResponse {
  WordText?: unknown;
  Left?: unknown;
  Top?: unknown;
  Width?: unknown;
  Height?: unknown;
}

interface OcrSpaceLineResponse {
  Words?: OcrSpaceWordResponse[];
  MaxHeight?: unknown;
  MinTop?: unknown;
}

interface OcrSpaceOverlayResponse {
  Lines?: OcrSpaceLineResponse[];
  HasOverlay?: boolean;
  Message?: string | null;
}

interface OcrSpaceParsedResult {
  ParsedText?: unknown;
  FileParseExitCode?: number | string;
  ErrorMessage?: unknown;
  ErrorDetails?: unknown;
  TextOverlay?: OcrSpaceOverlayResponse | null;
}

interface OcrSpaceResponse {
  ParsedResults?: OcrSpaceParsedResult[];
  OCRExitCode?: number | string;
  IsErroredOnProcessing?: boolean;
  ErrorMessage?: unknown;
  ErrorDetails?: unknown;
  ProcessingTimeInMilliseconds?: number | string;
}

export interface OcrSpaceInput {
  file: Uint8Array;
  mimeType: SupportedMimeType;
  fileName: string;
}

export interface OcrSpaceWord {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface OcrSpaceLine {
  text: string;
  minTop: number | null;
  maxHeight: number | null;
  words: OcrSpaceWord[];
}

export interface OcrSpaceResult {
  rawText: string;
  lines: OcrSpaceLine[];
  hasOverlay: boolean;
  engine: 2;
  processingTimeMs: number | null;
}

export class OcrSpaceError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "OcrSpaceError";
  }
}

function getApiKey(): string {
  const apiKey = process.env.OCR_SPACE_API_KEY;

  if (!apiKey?.trim()) {
    throw new OcrSpaceError(
      "OCR.space API key belum dikonfigurasi.",
      "OCR_NOT_CONFIGURED",
    );
  }

  return apiKey.trim();
}

function isSupportedMimeType(
  mimeType: string,
): mimeType is SupportedMimeType {
  return SUPPORTED_MIME_TYPES.includes(
    mimeType as SupportedMimeType,
  );
}

function getProviderErrorMessage(
  value: unknown,
): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (Array.isArray(value)) {
    const messages = value.filter(
      (item): item is string =>
        typeof item === "string" &&
        item.trim().length > 0,
    );

    if (messages.length > 0) {
      return messages.join("; ");
    }
  }

  return null;
}

function parseResponse(
  value: unknown,
): OcrSpaceResponse {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new OcrSpaceError(
      "Respons OCR provider tidak valid.",
      "OCR_INVALID_RESPONSE",
    );
  }

  return value as OcrSpaceResponse;
}

function toFiniteNumber(
  value: unknown,
): number | null {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;

  return Number.isFinite(number) ? number : null;
}

function normalizeOverlay(
  overlay: OcrSpaceOverlayResponse | null | undefined,
): OcrSpaceLine[] {
  if (!Array.isArray(overlay?.Lines)) {
    return [];
  }

  return overlay.Lines.map((line) => {
    const words = Array.isArray(line.Words)
      ? line.Words
          .map((word): OcrSpaceWord | null => {
            const text =
              typeof word.WordText === "string"
                ? word.WordText.trim()
                : "";

            if (!text) return null;

            const left = toFiniteNumber(word.Left);
            const top = toFiniteNumber(word.Top);
            const width = toFiniteNumber(word.Width);
            const height = toFiniteNumber(word.Height);

            if (
              left === null ||
              top === null ||
              width === null ||
              height === null
            ) {
              return null;
            }

            return {
              text,
              left,
              top,
              width,
              height,
            };
          })
          .filter(
            (word): word is OcrSpaceWord =>
              word !== null,
          )
          .sort((a, b) => a.left - b.left)
      : [];

    return {
      text: words.map((word) => word.text).join(" "),
      minTop: toFiniteNumber(line.MinTop),
      maxHeight: toFiniteNumber(line.MaxHeight),
      words,
    };
  }).filter((line) => line.words.length > 0);
}

export async function extractRawTextWithOcrSpace(
  input: OcrSpaceInput,
): Promise<OcrSpaceResult> {
  const apiKey = getApiKey();

  if (!(input.file instanceof Uint8Array)) {
    throw new OcrSpaceError(
      "File gambar tidak valid.",
      "OCR_INVALID_FILE",
    );
  }

  if (input.file.byteLength === 0) {
    throw new OcrSpaceError(
      "File gambar kosong.",
      "OCR_EMPTY_FILE",
    );
  }

  if (input.file.byteLength > MAX_FILE_SIZE) {
    throw new OcrSpaceError(
      "Ukuran gambar melebihi batas OCR.space Free sebesar 1 MB.",
      "OCR_FILE_TOO_LARGE",
    );
  }

  if (!isSupportedMimeType(input.mimeType)) {
    throw new OcrSpaceError(
      "Format gambar OCR harus JPEG atau PNG.",
      "OCR_UNSUPPORTED_FILE_TYPE",
    );
  }

  const safeFileName =
    input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_") ||
    "receipt.jpg";

  const copiedBytes = new Uint8Array(
    input.file.byteLength,
  );

  copiedBytes.set(input.file);

  const imageBlob = new Blob(
    [copiedBytes.buffer],
    { type: input.mimeType },
  );

  const formData = new FormData();

  formData.append(
    "file",
    imageBlob,
    safeFileName,
  );

  formData.append("OCREngine", "2");
  formData.append("language", "auto");
  formData.append("isTable", "true");
  formData.append("detectOrientation", "true");

  // Meminta koordinat setiap kata dari OCR.space.
  formData.append("isOverlayRequired", "true");

  let response: Response;

  try {
    response = await fetch(OCR_SPACE_ENDPOINT, {
      method: "POST",
      headers: {
        apikey: apiKey,
      },
      body: formData,
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "TimeoutError"
    ) {
      throw new OcrSpaceError(
        "Proses OCR melewati batas waktu.",
        "OCR_TIMEOUT",
      );
    }

    throw new OcrSpaceError(
      "Tidak dapat menghubungi layanan OCR.",
      "OCR_PROVIDER_UNAVAILABLE",
    );
  }

  if (!response.ok) {
    throw new OcrSpaceError(
      `Layanan OCR mengembalikan HTTP ${response.status}.`,
      "OCR_PROVIDER_HTTP_ERROR",
    );
  }

  let payload: OcrSpaceResponse;

  try {
    payload = parseResponse(await response.json());
  } catch (error) {
    if (error instanceof OcrSpaceError) {
      throw error;
    }

    throw new OcrSpaceError(
      "Respons OCR tidak dapat dibaca.",
      "OCR_INVALID_RESPONSE",
    );
  }

  const parsedResults = Array.isArray(
    payload.ParsedResults,
  )
    ? payload.ParsedResults
    : [];

  const rawText = parsedResults
    .map((result) =>
      typeof result.ParsedText === "string"
        ? result.ParsedText.trim()
        : "",
    )
    .filter(Boolean)
    .join("\n\n")
    .trim();

  if (!rawText) {
    const providerMessage =
      getProviderErrorMessage(payload.ErrorMessage) ??
      getProviderErrorMessage(payload.ErrorDetails) ??
      getProviderErrorMessage(
        parsedResults[0]?.ErrorMessage,
      ) ??
      getProviderErrorMessage(
        parsedResults[0]?.ErrorDetails,
      );

    throw new OcrSpaceError(
      providerMessage ??
        "Tidak ada teks yang berhasil dibaca dari struk.",
      "OCR_NO_TEXT",
    );
  }

  const lines = parsedResults.flatMap((result) =>
    normalizeOverlay(result.TextOverlay),
  );

  const processingTime = Number(
    payload.ProcessingTimeInMilliseconds,
  );

  return {
    rawText,
    lines,
    hasOverlay: lines.length > 0,
    engine: 2,
    processingTimeMs:
      Number.isFinite(processingTime) &&
      processingTime >= 0
        ? processingTime
        : null,
  };
}
