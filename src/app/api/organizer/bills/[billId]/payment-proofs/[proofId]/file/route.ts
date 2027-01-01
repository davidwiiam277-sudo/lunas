
import { createClient } from "@/lib/supabase/server";
import { downloadPaymentProof } from "@/server/storage/r2";

type RouteContext = {
  params: Promise<{
    billId: string;
    proofId: string;
  }>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const MAX_FILE_SIZE = 3 * 1024 * 1024;

function createContentDisposition(fileName: string) {
  const safeName = fileName
    .replace(/[\r\n"\\]/g, "_")
    .replace(/[^\x20-\x7E]/g, "_")
    .slice(0, 200) || "payment-proof";

  const encodedName = encodeURIComponent(
    fileName.replace(/[\r\n]/g, "_").slice(0, 200) ||
      "payment-proof"
  );

  return `inline; filename="${safeName}"; filename*=UTF-8''${encodedName}`;
}

export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { billId, proofId } = await params;

    if (
      !UUID_REGEX.test(billId) ||
      !UUID_REGEX.test(proofId)
    ) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_ID",
            message: "ID tagihan atau bukti pembayaran tidak valid.",
          },
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return Response.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Silakan login terlebih dahulu.",
          },
        },
        { status: 401 }
      );
    }

    const { data: bill, error: billError } = await supabase
      .from("bills")
      .select("id")
      .eq("id", billId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (billError) {
      console.error("[Organizer Payment Proof File] Bill lookup failed", {
        billId,
        code: billError.code,
        message: billError.message,
      });

      return Response.json(
        {
          success: false,
          error: {
            code: "BILL_LOOKUP_FAILED",
            message: "Tagihan tidak dapat diperiksa.",
          },
        },
        { status: 500 }
      );
    }

    if (!bill) {
      return Response.json(
        {
          success: false,
          error: {
            code: "BILL_NOT_FOUND",
            message: "Tagihan tidak ditemukan.",
          },
        },
        { status: 404 }
      );
    }

    const { data: proof, error: proofError } = await supabase
      .from("payment_proofs")
      .select(
        "id, participant_id, storage_path, original_file_name, mime_type, file_size"
      )
      .eq("id", proofId)
      .eq("bill_id", billId)
      .maybeSingle();

    if (proofError) {
      console.error("[Organizer Payment Proof File] Proof lookup failed", {
        billId,
        proofId,
        code: proofError.code,
        message: proofError.message,
      });

      return Response.json(
        {
          success: false,
          error: {
            code: "PROOF_LOOKUP_FAILED",
            message: "Bukti pembayaran tidak dapat diperiksa.",
          },
        },
        { status: 500 }
      );
    }

    if (!proof) {
      return Response.json(
        {
          success: false,
          error: {
            code: "PROOF_NOT_FOUND",
            message: "Bukti pembayaran tidak ditemukan.",
          },
        },
        { status: 404 }
      );
    }

    const { data: participant, error: participantError } =
      await supabase
        .from("participants")
        .select("id")
        .eq("id", proof.participant_id)
        .eq("bill_id", billId)
        .eq("is_organizer", false)
        .maybeSingle();

    if (participantError) {
      console.error(
        "[Organizer Payment Proof File] Participant lookup failed",
        {
          billId,
          proofId,
          code: participantError.code,
          message: participantError.message,
        }
      );

      return Response.json(
        {
          success: false,
          error: {
            code: "PARTICIPANT_LOOKUP_FAILED",
            message: "Data peserta tidak dapat diperiksa.",
          },
        },
        { status: 500 }
      );
    }

    if (!participant) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PROOF_OWNER",
            message: "Bukti pembayaran tidak valid.",
          },
        },
        { status: 404 }
      );
    }

    if (
      !ALLOWED_MIME_TYPES.has(proof.mime_type) ||
      !Number.isInteger(proof.file_size) ||
      proof.file_size <= 0 ||
      proof.file_size > MAX_FILE_SIZE
    ) {
      console.error(
        "[Organizer Payment Proof File] Invalid proof metadata",
        {
          billId,
          proofId,
          mimeType: proof.mime_type,
          fileSize: proof.file_size,
        }
      );

      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PROOF_FILE",
            message: "Format atau ukuran file bukti pembayaran tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const parts = String(proof.storage_path).split("/");
    if (parts.length !== 4 || parts[0] !== "payment-proofs" ||
        parts[1].toLowerCase() !== billId.toLowerCase() ||
        parts[2].toLowerCase() !== proof.participant_id.toLowerCase() ||
        !/^[a-f0-9-]{36}\.(jpg|jpeg|png|webp|pdf)$/i.test(parts[3])) {
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    const file = await downloadPaymentProof(proof.storage_path);

    if (
      file.byteLength <= 0 ||
      file.byteLength > MAX_FILE_SIZE ||
      file.byteLength !== proof.file_size
    ) {
      console.error(
        "[Organizer Payment Proof File] File size mismatch",
        {
          billId,
          proofId,
          expectedSize: proof.file_size,
          actualSize: file.byteLength,
        }
      );

      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_STORED_FILE",
            message: "File bukti pembayaran tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const fileBuffer = new ArrayBuffer(file.byteLength);
    new Uint8Array(fileBuffer).set(file);

    return new Response(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": proof.mime_type,
        "Content-Length": String(file.byteLength),
        "Content-Disposition": createContentDisposition(
          proof.original_file_name
        ),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Referrer-Policy": "no-referrer",
        "Referrer-Policy": "no-referrer",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch (error) {
    console.error("[Organizer Payment Proof File] GET failed", error);

    return Response.json(
      {
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Gagal membuka file bukti pembayaran.",
        },
      },
      { status: 500 }
    );
  }
}
