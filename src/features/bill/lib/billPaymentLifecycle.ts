
import {
  getSharedBill,
  updateSharedBillStatus,
} from "@/features/bill/lib/sharedBillStorage";

import {
  getParticipantPaymentStatuses,
  setParticipantPaymentStatus,
  updatePaymentProofStatus,
  resetParticipantPaymentForCorrection,
  savePaymentProof,
  type ParticipantPaymentStatus,
  type PaymentProofRecord,
} from "@/features/bill/lib/paymentProofStorage";

/**
 * Menyinkronkan lifecycle tagihan berdasarkan status seluruh peserta
 * non-Organizer.
 *
 * Aturan:
 * - Semua peserta non-Organizer Paid → Completed.
 * - Minimal satu peserta belum Paid → Active.
 * - Organizer tidak masuk perhitungan.
 * - Draft tidak diubah.
 */
export function syncBillLifecycleStatus(
  shareId: string
): boolean {
  try {
    const bill = getSharedBill(shareId);

    if (!bill) return false;

    if (bill.status === "Draft") return true;

    const participants = bill.participants.filter(
      (participant) => !participant.isOrganizer
    );

    // Tidak mengubah lifecycle jika tidak ada peserta pembayaran.
    if (participants.length === 0) return true;

    const statuses = getParticipantPaymentStatuses(shareId);

    const allPaid = participants.every(
      (participant) => statuses[participant.id] === "Paid"
    );

    const nextStatus = allPaid ? "Completed" : "Active";

    if (bill.status === nextStatus) return true;

    return updateSharedBillStatus(shareId, nextStatus);
  } catch (error) {
    console.error(
      "[LUNAS] Lifecycle synchronization failed:",
      error
    );
    return false;
  }
}

/**
 * Memastikan peserta benar-benar ada dan bukan Organizer
 * sebelum status pembayarannya diubah.
 */
function isEligibleParticipant(
  shareId: string,
  participantId: string
): boolean {
  const bill = getSharedBill(shareId);

  if (!bill || bill.status !== "Active") {
    return false;
  }

  const participant = bill.participants.find(
    (item) => item.id === participantId
  );

  return Boolean(participant && !participant.isOrganizer);
}

/**
 * Mengubah status pembayaran peserta sekaligus menyinkronkan
 * lifecycle tagihan.
 */
export function setParticipantPaymentStatusAndSync(
  shareId: string,
  participantId: string,
  status: ParticipantPaymentStatus
): boolean {
  try {
    if (!isEligibleParticipant(shareId, participantId)) {
      return false;
    }

    const saved = setParticipantPaymentStatus(
      shareId,
      participantId,
      status
    );

    if (!saved) return false;

    return syncBillLifecycleStatus(shareId);
  } catch (error) {
    console.error(
      "[LUNAS] Set payment status and sync failed:",
      error
    );
    return false;
  }
}

/**
 * Menerima atau menolak bukti pembayaran sekaligus menyinkronkan
 * lifecycle tagihan.
 *
 * Accepted → Paid
 * Rejected → Unpaid
 */
export function updatePaymentProofStatusAndSync(
  shareId: string,
  participantId: string,
  status: "Accepted" | "Rejected"
): boolean {
  try {
    if (!isEligibleParticipant(shareId, participantId)) {
      return false;
    }

    const updated = updatePaymentProofStatus(
      shareId,
      participantId,
      status
    );

    if (!updated) return false;

    return syncBillLifecycleStatus(shareId);
  } catch (error) {
    console.error(
      "[LUNAS] Update proof status and sync failed:",
      error
    );
    return false;
  }
}

/**
 * Mengoreksi pembayaran peserta yang sebelumnya Paid.
 *
 * Bukti peserta tersebut dihapus dan status menjadi Unpaid.
 * Lifecycle tagihan otomatis kembali menjadi Active.
 */

export function resetParticipantPaymentForCorrectionAndSync(
  shareId: string,
  participantId: string
): boolean {
  try {
    const bill = getSharedBill(shareId);

    // Koreksi hanya berlaku untuk tagihan Active atau Completed.
    if (
      !bill ||
      (bill.status !== "Active" && bill.status !== "Completed")
    ) {
      return false;
    }

    const participant = bill.participants.find(
      (item) => item.id === participantId
    );

    // Organizer tidak boleh dikoreksi.
    if (!participant || participant.isOrganizer) {
      return false;
    }

    const statuses = getParticipantPaymentStatuses(shareId);

    // Hanya peserta yang benar-benar Paid yang bisa dikoreksi.
    if (statuses[participantId] !== "Paid") {
      return false;
    }

    const corrected = resetParticipantPaymentForCorrection(
      shareId,
      participantId
    );

    if (!corrected) return false;

    // Completed otomatis kembali menjadi Active.
    // Active tetap Active.
    return syncBillLifecycleStatus(shareId);
  } catch (error) {
    console.error(
      "[LUNAS] Payment correction and sync failed:",
      error
    );
    return false;
  }
}

/**
 * Menyimpan bukti pembayaran peserta sekaligus menyinkronkan
 * lifecycle tagihan.
 *
 * Status pembayaran akan menjadi Waiting Confirmation.
 */
export function savePaymentProofAndSync(
  proof: PaymentProofRecord
): boolean {
  try {
    if (
      !isEligibleParticipant(
        proof.shareId,
        proof.participantId
      )
    ) {
      return false;
    }

    const saved = savePaymentProof(proof);

    if (!saved) return false;

    return syncBillLifecycleStatus(proof.shareId);
  } catch (error) {
    console.error(
      "[LUNAS] Save payment proof and sync failed:",
      error
    );
    return false;
  }
}
