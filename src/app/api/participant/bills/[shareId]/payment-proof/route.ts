
import { createClient } from "@/lib/supabase/server";
import { hashShareToken } from "@/server/security/share-token";
import {
  deletePaymentProof,
  uploadPaymentProof,
} from "@/server/storage/r2";
import { notifyOrganizerOfParticipantPayment } from "@/server/notifications/notify-organizer";

type RouteContext = {
  params: Promise<{ shareId: string }>;
};

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_FILE_SIZE = 3 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function errorResponse(
  code: string,
  message: string,
  status: number
) {
  return Response.json(
    {
      success: false,
      error: { code, message },
    },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function getSafeFileName(value: string): string {
  const normalized = value
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    ?.replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();

  return (normalized || "payment-proof").slice(0, 255);
}

function isValidFileSignature(
  fileBuffer: Uint8Array,
  mimeType: string
): boolean {
  const signature = Array.from(fileBuffer.slice(0, 12))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  if (mimeType === "image/jpeg") {
    return signature.startsWith("ffd8ff");
  }

  if (mimeType === "image/png") {
    return signature.startsWith("89504e470d0a1a0a");
  }

  if (mimeType === "image/webp") {
    return (
      signature.startsWith("52494646") &&
      signature.slice(16, 24) === "57454250"
    );
  }

  if (mimeType === "application/pdf") {
    return signature.startsWith("25504446");
  }

  return false;
}

async function findCommittedProof(
  supabase: SupabaseClient,
  storagePath: string,
  billId: string,
  participantId: string
): Promise<string | null | "unknown"> {
  const { data, error } = await supabase
    .from("payment_proofs")
    .select("id, bill_id, participant_id, status")
    .eq("storage_path", storagePath)
    .maybeSingle();

  if (error) {
    console.error(
      "[Payment Proof Commit Verification] Database lookup failed",
      {
        storagePath,
        code: error.code,
        message: error.message,
      }
    );

    return "unknown";
  }

  if (!data) {
    return null;
  }

  if (
    data.bill_id !== billId ||
    data.participant_id !== participantId ||
    data.status !== "Waiting Confirmation"
  ) {
    console.error(
      "[Payment Proof Commit Verification] Unexpected proof record",
      {
        storagePath,
        proofId: data.id,
        billId: data.bill_id,
        participantId: data.participant_id,
        status: data.status,
      }
    );

    return "unknown";
  }

  return data.id;
}

async function cleanupIfUnreferenced(
  supabase: SupabaseClient,
  storagePath: string
): Promise<void> {
  const { data, error } = await supabase
    .from("payment_proofs")
    .select("id")
    .eq("storage_path", storagePath)
    .maybeSingle();

  if (error) {
    console.error(
      "[Payment Proof Cleanup] Cannot verify database reference; file retained",
      {
        storagePath,
        code: error.code,
        message: error.message,
      }
    );

    return;
  }

  if (data) {
    console.warn(
      "[Payment Proof Cleanup] File retained because database record exists",
      {
        storagePath,
        proofId: data.id,
      }
    );

    return;
  }

  try {
    await deletePaymentProof(storagePath);
  } catch (cleanupError) {
    console.error(
      "[Payment Proof Cleanup] R2 deletion failed",
      {
        storagePath,
        error: cleanupError,
      }
    );
  }
}

function successResponse(
  proofId: string,
  participantId: string,
  fileName: string,
  fileSize: number
) {
  return Response.json(
    {
      success: true,
      data: {
        proofId,
        participantId,
        status: "Waiting Confirmation",
        fileName,
        fileSize,
      },
    },
    {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function POST(
  request: Request,
  { params }: RouteContext
) {
  let uploadedStoragePath: string | null = null;
  let supabase: SupabaseClient | null = null;

  let billId: string | null = null;
  let participantId: string | null = null;
  let tokenHash: string | null = null;

  let safeFileName = "";
  let fileSize = 0;

  try {
    const { shareId } = await params;

    if (!TOKEN_PATTERN.test(shareId)) {
      return errorResponse(
        "BILL_NOT_FOUND",
        "Tagihan tidak ditemukan.",
        404
      );
    }

    const formData = await request.formData();

    const participantEntries = formData.getAll("participantId");
    const proofEntries = formData.getAll("proof");

    if (
      participantEntries.length !== 1 ||
      typeof participantEntries[0] !== "string" ||
      !UUID_REGEX.test(participantEntries[0])
    ) {
      return errorResponse(
        "INVALID_PARTICIPANT",
        "Peserta belum dipilih atau ID peserta tidak valid.",
        400
      );
    }

    participantId = participantEntries[0];

    if (
      proofEntries.length !== 1 ||
      !(proofEntries[0] instanceof File)
    ) {
      return errorResponse(
        "INVALID_FILE",
        "Unggah tepat satu file bukti pembayaran.",
        400
      );
    }

    const file = proofEntries[0];

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return errorResponse(
        "INVALID_FILE_SIZE",
        "Ukuran file maksimal 3 MB.",
        400
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return errorResponse(
        "INVALID_FILE_TYPE",
        "Format file harus JPEG, PNG, WebP, atau PDF.",
        400
      );
    }

    safeFileName = getSafeFileName(file.name);
    fileSize = file.size;

    const fileBuffer = new Uint8Array(
      await file.arrayBuffer()
    );

    if (
      fileBuffer.byteLength !== file.size ||
      !isValidFileSignature(fileBuffer, file.type)
    ) {
      return errorResponse(
        "INVALID_FILE_CONTENT",
        "Isi file tidak sesuai dengan format yang diizinkan.",
        400
      );
    }

    const resolvedTokenHash = hashShareToken(shareId);
    tokenHash = resolvedTokenHash;

    supabase = await createClient();

    const [billResult, paymentResult] = await Promise.all([
      supabase.rpc("get_bill_by_share_token_hash", {
        p_share_token_hash: resolvedTokenHash,
      }),
      supabase.rpc(
        "get_bill_payment_data_by_share_token_hash",
        {
          p_share_token_hash: resolvedTokenHash,
        }
      ),
    ]);

    if (
      billResult.error ||
      paymentResult.error ||
      !isRecord(billResult.data) ||
      !isRecord(paymentResult.data)
    ) {
      return errorResponse(
        "BILL_NOT_FOUND",
        "Tagihan tidak ditemukan atau link tidak valid.",
        404
      );
    }

    const resolvedBillId = billResult.data.billId;
    const status = String(billResult.data.status);

    if (
      typeof resolvedBillId !== "string" ||
      !UUID_REGEX.test(resolvedBillId) ||
      !["active", "Active"].includes(status) ||
      paymentResult.data.billId !== resolvedBillId
    ) {
      return errorResponse(
        "BILL_NOT_ACTIVE",
        "Tagihan ini tidak menerima pembayaran.",
        409
      );
    }

    billId = resolvedBillId;

    if (paymentResult.data.proofRequired !== true) {
      return errorResponse(
        "PROOF_NOT_REQUIRED",
        "Tagihan ini tidak memerlukan bukti pembayaran.",
        409
      );
    }

    const participants = billResult.data.participants;
    const payments = paymentResult.data.payments;

    if (
      !Array.isArray(participants) ||
      !participants.some(
        (participant) =>
          isRecord(participant) &&
          participant.id === participantId &&
          participant.isOrganizer !== true
      )
    ) {
      return errorResponse(
        "PARTICIPANT_NOT_FOUND",
        "Peserta tidak ditemukan dalam tagihan ini.",
        404
      );
    }

    if (!Array.isArray(payments)) {
      return errorResponse(
        "INVALID_PAYMENT_DATA",
        "Data pembayaran tidak valid.",
        500
      );
    }

    const participantPayment = payments.find(
      (payment) =>
        isRecord(payment) &&
        payment.participantId === participantId
    );

    if (!isRecord(participantPayment)) {
      return errorResponse(
        "PAYMENT_NOT_FOUND",
        "Data pembayaran peserta tidak ditemukan.",
        404
      );
    }

    if (participantPayment.status !== "Unpaid") {
      return errorResponse(
        "PAYMENT_NOT_UNPAID",
        "Peserta hanya dapat mengunggah bukti saat status pembayaran Unpaid.",
        409
      );
    }

    // Decode only after validating the bill, participant and payment state.
    if (file.type === "application/pdf") {
      const pdf = Buffer.from(fileBuffer).toString("latin1");
      const names = pdf.replace(/#([0-9a-f]{2})/gi, (_: string, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)));
      if (!/^%PDF-\d\.\d/.test(pdf) || !/startxref\s+\d+\s+%%EOF\s*$/.test(pdf) ||
          /\/(?:JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/i.test(names)) {
        return errorResponse("INVALID_FILE_CONTENT", "Gunakan PDF bukti pembayaran biasa atau gambar.", 400);
      }
    } else {
      const bytes = Buffer.from(fileBuffer);
      const intact = file.type === "image/jpeg"
        ? bytes.lastIndexOf(Buffer.from([0xff, 0xd9])) > 3
        : file.type === "image/png"
          ? bytes.length >= 45 && bytes.toString("ascii", 12, 16) === "IHDR" &&
            bytes.subarray(-12).toString("hex") === "0000000049454e44ae426082"
          : bytes.length >= 20 && bytes.readUInt32LE(4) + 8 === bytes.length &&
            ["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("ascii", 12, 16));
      if (!intact) {
        return errorResponse("INVALID_FILE_CONTENT", "Gambar bukti pembayaran tidak valid.", 400);
      }
    }

    const storagePath = [
      "payment-proofs",
      billId,
      participantId,
      `${crypto.randomUUID()}.${MIME_EXTENSIONS[file.type]}`,
    ].join("/");

    uploadedStoragePath = storagePath;

    await uploadPaymentProof({
      storagePath,
      file: fileBuffer,
      mimeType: file.type,
    });

    const { data: proofId, error: submitError } =
      await supabase.rpc(
        "submit_participant_payment_proof",
        {
          p_share_token_hash: resolvedTokenHash,
          p_participant_id: participantId,
          p_storage_path: storagePath,
          p_original_file_name: safeFileName,
          p_mime_type: file.type,
          p_file_size: file.size,
        }
      );

    if (submitError || typeof proofId !== "string") {
      console.error("[Participant Payment Proof Upload] RPC failed", {
        billId,
        participantId,
        code: submitError?.code,
        message: submitError?.message,
      });

      const committedProofId = await findCommittedProof(
        supabase,
        storagePath,
        billId,
        participantId
      );

      if (committedProofId !== null) {
        if (committedProofId === "unknown") {
          return errorResponse(
            "PAYMENT_SUBMISSION_UNCERTAIN",
            "Status unggahan belum dapat dipastikan. Periksa aktivitas pembayaran sebelum mencoba kembali.",
            503
          );
        }

        uploadedStoragePath = null;

        await notifyOrganizerOfParticipantPayment({
          shareTokenHash: resolvedTokenHash,
          participantId,
          event: "payment_proof",
        });

        return successResponse(
          committedProofId,
          participantId,
          safeFileName,
          file.size
        );
      }

      await cleanupIfUnreferenced(supabase, storagePath);
      uploadedStoragePath = null;

      return errorResponse(
        "PAYMENT_SUBMISSION_FAILED",
        "Bukti pembayaran gagal disimpan. Silakan coba kembali.",
        409
      );
    }

    uploadedStoragePath = null;

    await notifyOrganizerOfParticipantPayment({
      shareTokenHash: resolvedTokenHash,
      participantId,
      event: "payment_proof",
    });

    return successResponse(
      proofId,
      participantId,
      safeFileName,
      file.size
    );
  } catch (error) {
    console.error(
      "[Participant Payment Proof Upload]",
      error
    );

    if (uploadedStoragePath && supabase) {
      if (billId && participantId) {
        const committedProofId = await findCommittedProof(
          supabase,
          uploadedStoragePath,
          billId,
          participantId
        );

        if (committedProofId !== null) {
          if (committedProofId === "unknown") {
            return errorResponse(
              "PAYMENT_SUBMISSION_UNCERTAIN",
              "Status unggahan belum dapat dipastikan. Periksa aktivitas pembayaran sebelum mencoba kembali.",
              503
            );
          }

          uploadedStoragePath = null;

          if (tokenHash) {
            await notifyOrganizerOfParticipantPayment({
              shareTokenHash: tokenHash,
              participantId,
              event: "payment_proof",
            });
          }

          return successResponse(
            committedProofId,
            participantId,
            safeFileName,
            fileSize
          );
        }
      }

      await cleanupIfUnreferenced(
        supabase,
        uploadedStoragePath
      );

      uploadedStoragePath = null;
    }

    return errorResponse(
      "INTERNAL_SERVER_ERROR",
      "Terjadi kesalahan saat mengunggah bukti pembayaran.",
      500
    );
  }
}
