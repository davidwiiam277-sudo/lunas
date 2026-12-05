
export type PaymentProofStatus =
  | "Waiting Confirmation"
  | "Accepted"
  | "Rejected";

export type ParticipantPaymentStatus =
  | "Unpaid"
  | "Waiting Confirmation"
  | "Paid";

export interface PaymentProofRecord {
  shareId: string;
  participantId: string;
  participantName: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
  status: PaymentProofStatus;
  rejectionReason?: string;
}

const PROOF_STORAGE_PREFIX = "lunas:payment-proofs:";
const PAYMENT_STATUS_PREFIX = "lunas:participant-payment-status:";

type ParticipantPaymentStatuses = Record<
  string,
  ParticipantPaymentStatus
>;

function getProofStorageKey(shareId: string): string {
  return `${PROOF_STORAGE_PREFIX}${shareId}`;
}

function getPaymentStatusKey(shareId: string): string {
  return `${PAYMENT_STATUS_PREFIX}${shareId}`;
}

function readProofMap(
  shareId: string
): Record<string, PaymentProofRecord> {
  try {
    const value = localStorage.getItem(getProofStorageKey(shareId));

    if (!value) return {};

    const parsed: unknown = JSON.parse(value);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }

    return parsed as Record<string, PaymentProofRecord>;
  } catch {
    return {};
  }
}

function readPaymentStatuses(
  shareId: string
): ParticipantPaymentStatuses {
  try {
    const value = localStorage.getItem(getPaymentStatusKey(shareId));

    if (!value) return {};

    const parsed: unknown = JSON.parse(value);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }

    return parsed as ParticipantPaymentStatuses;
  } catch {
    return {};
  }
}


function writePaymentStatus(
  shareId: string,
  participantId: string,
  status: ParticipantPaymentStatus
): boolean {
  try {
    const statuses = readPaymentStatuses(shareId);

    statuses[participantId] = status;

    const key = getPaymentStatusKey(shareId);

    localStorage.setItem(key, JSON.stringify(statuses));

    const saved = readPaymentStatuses(shareId);

    if (saved[participantId] !== status) {
      console.error("[LUNAS] Payment status verification failed", {
        shareId,
        participantId,
        expected: status,
        actual: saved[participantId],
      });
      return false;
    }

    return true;
  } catch (error) {
    console.error("[LUNAS] Payment status write error", error);
    return false;
  }
}


export function getParticipantPaymentStatuses(
  shareId: string
): ParticipantPaymentStatuses {
  if (typeof window === "undefined") return {};

  return readPaymentStatuses(shareId);
}

/**
 * Mengubah status pembayaran langsung.
 * Digunakan untuk aksi Organizer "Set as Paid".
 * Tidak membutuhkan bukti pembayaran.
 */
export function setParticipantPaymentStatus(
  shareId: string,
  participantId: string,
  status: ParticipantPaymentStatus
): boolean {
  if (typeof window === "undefined") return false;

  return writePaymentStatus(shareId, participantId, status);
}

/**
 * Menyimpan bukti pembayaran peserta.
 * Setiap upload baru otomatis mengembalikan status ke Waiting Confirmation.
 */
export function savePaymentProof(
  proof: PaymentProofRecord
): boolean {
  try {
    if (typeof window === "undefined") return false;

    const proofs = readProofMap(proof.shareId);

    const updatedProof: PaymentProofRecord = {
      ...proof,
      status: "Waiting Confirmation",
      rejectionReason: undefined,
    };

    proofs[proof.participantId] = updatedProof;

    localStorage.setItem(
      getProofStorageKey(proof.shareId),
      JSON.stringify(proofs)
    );

    return writePaymentStatus(
      proof.shareId,
      proof.participantId,
      "Waiting Confirmation"
    );
  } catch {
    return false;
  }
}

/**
 * Mengambil seluruh bukti pembayaran untuk satu tagihan.
 */
export function getPaymentProofs(
  shareId: string
): PaymentProofRecord[] {
  if (typeof window === "undefined") return [];

  return Object.values(readProofMap(shareId));
}

/**
 * Mengambil bukti pembayaran satu peserta.
 */
export function getParticipantPaymentProof(
  shareId: string,
  participantId: string
): PaymentProofRecord | null {
  if (typeof window === "undefined") return null;

  return readProofMap(shareId)[participantId] ?? null;
}


/**
 * Mengoreksi pembayaran peserta yang sebelumnya sudah Paid.
 * Status dikembalikan menjadi Unpaid dan bukti lama peserta tersebut
 * dihapus tanpa mengubah bukti peserta lain.
 */
export function resetParticipantPaymentForCorrection(
  shareId: string,
  participantId: string
): boolean {
  if (typeof window === "undefined") return false;

  try {
    const proofs = readProofMap(shareId);
    const previousProof = proofs[participantId];

    delete proofs[participantId];

    const proofKey = getProofStorageKey(shareId);
    const remainingProofs = Object.keys(proofs).length;

    if (remainingProofs > 0) {
      localStorage.setItem(proofKey, JSON.stringify(proofs));
    } else {
      localStorage.removeItem(proofKey);
    }

    const statusSaved = writePaymentStatus(
      shareId,
      participantId,
      "Unpaid"
    );

    if (!statusSaved) {
      // Pulihkan bukti jika perubahan status gagal.
      if (previousProof) {
        const currentProofs = readProofMap(shareId);
        currentProofs[participantId] = previousProof;

        localStorage.setItem(
          proofKey,
          JSON.stringify(currentProofs)
        );
      }

      return false;
    }

    return (
      getParticipantPaymentStatuses(shareId)[participantId] ===
        "Unpaid" &&
      getParticipantPaymentProof(shareId, participantId) === null
    );
  } catch (error) {
    console.error(
      "[LUNAS] Payment correction failed",
      error
    );
    return false;
  }
}

/**
 * Mengambil seluruh status pembayaran peserta dalam satu tagihan.
 */

export function updatePaymentProofStatus(
  shareId: string,
  participantId: string,
  status: "Accepted" | "Rejected"
): boolean {
  try {
    if (typeof window === "undefined") {
      console.error("[LUNAS] Window unavailable");
      return false;
    }

    const proofs = readProofMap(shareId);
    const existingProof = proofs[participantId];

    if (!existingProof) {
      console.error("[LUNAS] Proof not found", {
        shareId,
        participantId,
        availableParticipantIds: Object.keys(proofs),
      });
      return false;
    }

    console.log("[LUNAS] Updating proof", {
      shareId,
      participantId,
      previousStatus: existingProof.status,
      nextStatus: status,
    });

    proofs[participantId] = {
      ...existingProof,
      status,
      rejectionReason: undefined,
    };

    const proofKey = getProofStorageKey(shareId);

    localStorage.setItem(proofKey, JSON.stringify(proofs));

    const savedProof = readProofMap(shareId)[participantId];

    if (savedProof?.status !== status) {
      console.error("[LUNAS] Proof status verification failed", {
        expected: status,
        actual: savedProof?.status,
      });
      return false;
    }

    const paymentStatus: ParticipantPaymentStatus =
      status === "Accepted" ? "Paid" : "Unpaid";

    const paymentSaved = writePaymentStatus(
      shareId,
      participantId,
      paymentStatus
    );

    if (!paymentSaved) {
      console.error("[LUNAS] Proof saved, but payment status failed", {
        shareId,
        participantId,
        proofStatus: savedProof.status,
        paymentStatus,
      });
      return false;
    }

    console.log("[LUNAS] Payment proof update successful", {
      shareId,
      participantId,
      status,
      paymentStatus,
    });

    return true;
  } catch (error) {
    console.error("[LUNAS] Update proof error", error);
    return false;
  }
}


/**
 * Mengoreksi pembayaran peserta yang sebelumnya sudah Paid.
 * Status dikembalikan menjadi Unpaid dan bukti lama peserta tersebut
 * dihapus tanpa mengubah bukti peserta lain.
 */
/**
 * Menghapus seluruh bukti pembayaran dan status peserta
 * milik satu tagihan.
 */
export function deletePaymentDataForBill(
  shareId: string
): boolean {
  try {
    if (typeof window === "undefined") return false;

    localStorage.removeItem(getProofStorageKey(shareId));
    localStorage.removeItem(getPaymentStatusKey(shareId));

    const proofDeleted =
      localStorage.getItem(getProofStorageKey(shareId)) === null;

    const statusDeleted =
      localStorage.getItem(getPaymentStatusKey(shareId)) === null;

    return proofDeleted && statusDeleted;
  } catch (error) {
    console.error(
      "[LUNAS] Failed to delete payment data:",
      error
    );
    return false;
  }
}