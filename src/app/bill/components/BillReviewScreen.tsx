"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import AppNavigation from "@/components/layout/AppNavigation";

import type { BillInfoData } from "./BillInfoScreen";
import type { Participant } from "./ParticipantsScreen";
import type {
  BillItem,
  BillCharges,
} from "./ItemsAllocationScreen";

import {
  getAccountPaymentDestinations,
  getDefaultPaymentDestination,
  saveAccountPaymentDestination,
} from "@/features/bill/lib/sharedBillStorage";

import type {
  PaymentDestination,
  SharedBillPaymentSettings,
} from "@/features/bill/lib/sharedBillStorage";

import styles from "./BillReviewScreen.module.css";

interface BillReviewScreenProps {
  billInfo: BillInfoData;
  participants: Participant[];
  items: BillItem[];
  charges: BillCharges;
  isOrganizerAuthenticated: boolean;
  onBack: () => void;
  onEditInfo: () => void;
  onEditParticipants: () => void;
  onEditItems: () => void;
  onContinue: (
    settings: SharedBillPaymentSettings,
    resolvedCharges: BillCharges
  ) => void;
  initialPaymentSettings?: SharedBillPaymentSettings;
  onPaymentSettingsChange: (
    settings: SharedBillPaymentSettings
  ) => void;
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

type DestinationModalMode = "select" | "add";

type PaymentDestinationType = "Bank" | "E-Wallet";

const BANK_PROVIDERS = [
  "BCA",
  "Bank Mandiri",
  "BNI",
  "BRI",
  "BSI",
  "BTN",
  "CIMB Niaga",
  "Danamon",
  "PermataBank",
  "Maybank",
  "OCBC",
  "Panin Bank",
  "Bank Mega",
  "Bank Jago",
  "SeaBank",
  "Bank Neo Commerce",
  "Allo Bank",
  "Lainnya",
];

const EWALLET_PROVIDERS = [
  "GoPay",
  "OVO",
  "DANA",
  "ShopeePay",
  "LinkAja",
  "i.Saku",
  "Doku",
  "Lainnya",
];

function isStructuredDestination(
  destination: PaymentDestination
): destination is Extract<
  PaymentDestination,
  { type: PaymentDestinationType }
> {
  return "type" in destination;
}

function getDestinationProvider(
  destination: PaymentDestination
): string {
  return isStructuredDestination(destination)
    ? destination.provider
    : destination.details;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value: string): string {
  if (!value) return "—";

  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) return value;

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

/**
 * Membagi nominal biaya secara proporsional berdasarkan
 * subtotal masing-masing peserta.
 *
 * Sisa pembulatan diberikan berdasarkan urutan pecahan terbesar,
 * sehingga total alokasi tetap sama dengan nominal biaya.
 */
function distributeProportionally(
  amount: number,
  weights: number[]
): number[] {
  const totalWeight = weights.reduce(
    (total, weight) => total + weight,
    0
  );

  if (amount === 0 || totalWeight === 0) {
    return weights.map(() => 0);
  }

  const exactAmounts = weights.map(
    (weight) => (amount * weight) / totalWeight
  );

  const roundedAmounts = exactAmounts.map(Math.floor);

  const remainder =
    amount -
    roundedAmounts.reduce((total, value) => total + value, 0);

  const remainderOrder = exactAmounts
    .map((value, index) => ({
      index,
      fraction: value - Math.floor(value),
    }))
    .sort((a, b) => b.fraction - a.fraction);

  for (let index = 0; index < remainder; index += 1) {
    const target = remainderOrder[index % remainderOrder.length];

    if (target) {
      roundedAmounts[target.index] += 1;
    }
  }

  return roundedAmounts;
}

export default function BillReviewScreen({
  billInfo,
  participants,
  items,
  charges,
  isOrganizerAuthenticated,
  onBack,
  onEditInfo,
  onEditParticipants,
  onEditItems,
  onContinue,
  initialPaymentSettings,
  onPaymentSettingsChange,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: BillReviewScreenProps) {
  const [destination, setDestination] =
    useState<PaymentDestination | null>(
      initialPaymentSettings?.destination ?? null
    );

  const [destinationSelectionInitialized, setDestinationSelectionInitialized] =
    useState(
      initialPaymentSettings?.destinationSelectionInitialized ?? false
    );

  const [accountDestinations, setAccountDestinations] =
    useState<PaymentDestination[]>([]);

  const [isDestinationModalOpen, setIsDestinationModalOpen] =
    useState(false);

  const [destinationModalMode, setDestinationModalMode] =
    useState<DestinationModalMode>("select");

  const [destinationType, setDestinationType] =
  useState<PaymentDestinationType>("Bank");

  const [destinationProvider, setDestinationProvider] =
    useState("");

  const [customProvider, setCustomProvider] =
    useState("");

  const [accountNumber, setAccountNumber] =
    useState("");

  const [accountHolderName, setAccountHolderName] =
    useState("");

  const defaultDestinationInitialized = useRef(false);

  const [requirePaymentProof, setRequirePaymentProof] =
    useState(
      initialPaymentSettings?.requirePaymentProof ?? false
    );

  const [formError, setFormError] = useState("");

  type TaxTreatment = NonNullable<BillCharges["taxTreatment"]>;

  const [taxTreatment, setTaxTreatment] = useState<TaxTreatment>(
    charges.taxTreatment ?? "unknown"
  );

  useEffect(() => {
    setTaxTreatment(charges.taxTreatment ?? "unknown");
  }, [charges.taxTreatment]);

  useEffect(() => {
    if (defaultDestinationInitialized.current) return;

    // Jika draft sudah memiliki pilihan tujuan pembayaran,
    // pertahankan pilihan tersebut.
    if (
      destinationSelectionInitialized ||
      destination !== null
    ) {
      defaultDestinationInitialized.current = true;

      if (!destinationSelectionInitialized) {
        setDestinationSelectionInitialized(true);
      }

      return;
    }

    defaultDestinationInitialized.current = true;

    // Default dapat dibaca oleh Guest maupun Organizer.
    const defaultDestination = getDefaultPaymentDestination();

    if (defaultDestination) {
      setDestination(defaultDestination);
    }

    setDestinationSelectionInitialized(true);
  }, [
    destination,
    destinationSelectionInitialized,
  ]);

  useEffect(() => {
    onPaymentSettingsChange({
      destination,
      requirePaymentProof,
      destinationSelectionInitialized,
    });
  }, [
    destination,
    requirePaymentProof,
    destinationSelectionInitialized,
    onPaymentSettingsChange,
  ]);

  const subtotal = useMemo(
    () =>
      items.reduce(
        (total, item) =>
          total + item.unitPrice * item.quantity,
        0
      ),
    [items]
  );

  const shouldAddTax = taxTreatment === "excluded";

  const grandTotal =
    subtotal +
    (shouldAddTax ? charges.tax.amount : 0) +
    charges.serviceCharge.amount -
    charges.discount.amount;

  const participantDetails = useMemo(() => {
    const participantSubtotals = participants.map((participant) =>
      items.reduce((total, item) => {
        const allocation = item.allocations.find(
          (entry) => entry.participantId === participant.id
        );

        return total + (allocation?.amount ?? 0);
      }, 0)
    );

    const taxAllocations = distributeProportionally(
      charges.tax.amount,
      participantSubtotals
    );

    const serviceAllocations = distributeProportionally(
      charges.serviceCharge.amount,
      participantSubtotals
    );

    const discountAllocations = distributeProportionally(
      charges.discount.amount,
      participantSubtotals
    );

    return participants.map((participant, index) => {
      const participantItems = items
        .map((item) => {
          const allocation = item.allocations.find(
            (entry) => entry.participantId === participant.id
          );

          if (!allocation) return null;

          return {
            id: item.id,
            name: item.name,
            amount: allocation.amount,
          };
        })
        .filter(
          (
            item
          ): item is {
            id: string;
            name: string;
            amount: number;
          } => item !== null
        );

      const itemTotal = participantSubtotals[index] ?? 0;
      const tax = taxAllocations[index] ?? 0;
      const service = serviceAllocations[index] ?? 0;
      const discount = discountAllocations[index] ?? 0;

      return {
        participant,
        items: participantItems,
        itemTotal,
        tax,
        service,
        discount,
        total:
          itemTotal +
          (shouldAddTax ? tax : 0) +
          service -
          discount,
      };
    });
  }, [participants, items, charges, taxTreatment]);

  // Total keseluruhan dari rincian akhir setiap peserta.
  const participantGrandTotal = useMemo(
    () =>
      participantDetails.reduce(
        (total, detail) => total + detail.total,
        0
      ),
    [participantDetails]
  );

  // Validasi apakah total peserta sama dengan ringkasan tagihan.
  const isParticipantTotalMatching =
    participantGrandTotal === grandTotal;

  const participantTotalDifference =
    participantGrandTotal - grandTotal;

const resetDestinationForm = () => {
  setDestinationType("Bank");
  setDestinationProvider("");
  setCustomProvider("");
  setAccountNumber("");
  setAccountHolderName("");
  setFormError("");
};

const openDestinationModal = () => {
  setFormError("");

  // Guest dan Organizer sama-sama boleh membaca
  // daftar tujuan pembayaran yang tersimpan.
  const savedDestinations = getAccountPaymentDestinations();

  setAccountDestinations(savedDestinations);

  if (savedDestinations.length > 0) {
    setDestinationModalMode("select");
  } else {
    setDestinationModalMode("add");
    resetDestinationForm();
  }

  setIsDestinationModalOpen(true);
};



const handleAddNewDestination = () => {
  setFormError("");

  const provider =
    destinationProvider === "Lainnya"
      ? customProvider.trim()
      : destinationProvider.trim();

  const normalizedAccountNumber = accountNumber.trim();
  const normalizedAccountHolder = accountHolderName.trim();

  if (!provider) {
    setFormError("Pilih atau isi nama bank / E-Wallet.");
    return;
  }

  if (!normalizedAccountNumber) {
    setFormError("Nomor rekening atau akun wajib diisi.");
    return;
  }

  if (!normalizedAccountHolder) {
    setFormError("Nama pemilik rekening wajib diisi.");
    return;
  }

  const newDestination: PaymentDestination = {
    id: crypto.randomUUID(),
    type: destinationType,
    provider,
    accountNumber: normalizedAccountNumber,
    accountHolderName: normalizedAccountHolder,
    isDefault: false,
  };

  let selectedDestination: PaymentDestination = newDestination;

  if (isOrganizerAuthenticated) {
    const saved = saveAccountPaymentDestination(newDestination);

    if (!saved) {
      setFormError(
        "Tujuan pembayaran gagal disimpan. Coba kembali."
      );
      return;
    }

    const savedDestinations = getAccountPaymentDestinations();

    setAccountDestinations(savedDestinations);

    selectedDestination =
      savedDestinations.find(
        (item) => item.id === newDestination.id
      ) ?? newDestination;
  }

  // Organizer dan Guest sama-sama menggunakan destination
  // sebagai snapshot tujuan pembayaran untuk tagihan ini.
  setDestination(selectedDestination);
  setDestinationSelectionInitialized(true);

  setIsDestinationModalOpen(false);
  resetDestinationForm();
};

const handleSelectDestination = (
  selectedDestination: PaymentDestination
) => {
  setDestination(selectedDestination);
  setDestinationSelectionInitialized(true);

  setIsDestinationModalOpen(false);
  resetDestinationForm();
  setFormError("");
};

const handleClearDestination = () => {
  setDestination(null);
  setDestinationSelectionInitialized(true);

  setFormError("");
  resetDestinationForm();
};

const handleContinue = () => {
  setFormError("");

  if (!isParticipantTotalMatching) {
    setFormError(
      "Total alokasi peserta belum sesuai dengan total tagihan. Periksa kembali pembagian item dan biaya."
    );
    return;
  }

  onContinue(
    {
      destination,
      requirePaymentProof,
      destinationSelectionInitialized,
    },
    {
      ...charges,
      taxTreatment,
    }
  );
};

  return (
    <div className={styles.page}>
      <AppNavigation
        activeItem="home"
        onHomeClick={onHomeClick}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.workspace}>
        <div className={styles.content}>
          <header className={styles.topbar}>
            <button
              type="button"
              className={styles.backButton}
              onClick={onBack}
            >
              <span aria-hidden="true">←</span>
              <span>Kembali</span>
            </button>
          </header>

          {/* PROGRESS: 05 / 06 */}
          <section className={styles.progressSection}>
            <div className={styles.progressHeading}>
              <span>Review Tagihan</span>
              <span className={styles.progressCount}>
                05 / 06
              </span>
            </div>

            <div
              className={styles.progressTrack}
              aria-label="Langkah 5 dari 6"
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <span
                  key={index}
                  className={
                    index < 4
                      ? styles.progressCompleted
                      : index === 4
                        ? styles.progressActive
                        : styles.progressUpcoming
                  }
                />
              ))}
            </div>
          </section>

          {/* INTRO */}
          <section className={styles.intro}>
            <h1>Review Tagihan</h1>
            <p>
              Periksa kembali informasi dan rincian tagihan
              sebelum membagikannya kepada peserta.
            </p>
          </section>

          <div className={styles.cardStack}>
            {/* INFORMASI TAGIHAN */}
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2>Informasi Tagihan</h2>

                <button
                  type="button"
                  className={styles.editButton}
                  onClick={onEditInfo}
                >
                  Edit
                </button>
              </div>

              <div className={styles.infoGroup}>
                <span className={styles.fieldLabel}>
                  Nama Tagihan
                </span>

                <strong className={styles.fieldValue}>
                  {billInfo.billTitle || "Tagihan Baru"}
                </strong>
              </div>

              <div className={styles.infoGrid}>
                <div className={styles.infoGroup}>
                  <span className={styles.fieldLabel}>
                    Merchant
                  </span>

                  <strong className={styles.fieldValue}>
                    {billInfo.merchant || "—"}
                  </strong>
                </div>

                <div className={styles.infoGroup}>
                  <span className={styles.fieldLabel}>
                    Tanggal
                  </span>

                  <strong className={styles.fieldValue}>
                    {formatDate(billInfo.date)}
                  </strong>
                </div>
              </div>

              {billInfo.notes.trim() && (
                <div className={styles.notesGroup}>
                  <span className={styles.fieldLabel}>
                    Catatan
                  </span>

                  <p>{billInfo.notes}</p>
                </div>
              )}
            </section>

            {/* PESERTA */}
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2>
                  Peserta
                  <span className={styles.countBadge}>
                    {participants.length}
                  </span>
                </h2>

                <button
                  type="button"
                  className={styles.editButton}
                  onClick={onEditParticipants}
                >
                  Edit
                </button>
              </div>

              <div className={styles.participantList}>
                {participants.map((participant, index) => (
                  <div
                    key={participant.id}
                    className={styles.participantRow}
                  >
                    <div className={styles.avatar}>
                      {participant.name
                        .trim()
                        .charAt(0)
                        .toUpperCase()}
                    </div>

                    <div className={styles.participantIdentity}>
                      <strong>{participant.name}</strong>

                      {participant.isOrganizer && (
                        <span>Organizer</span>
                      )}
                    </div>

                    <span className={styles.participantNumber}>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* ITEM DAN ALOKASI */}
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2>
                  Item & Alokasi
                  <span className={styles.countBadge}>
                    {items.length}
                  </span>
                </h2>

                <button
                  type="button"
                  className={styles.editButton}
                  onClick={onEditItems}
                >
                  Edit
                </button>
              </div>

              <div className={styles.itemList}>
                {items.map((item, index) => (
                  <article
                    key={item.id}
                    className={styles.itemRow}
                  >
                    <div className={styles.itemInfo}>
                      <strong>
                        {index + 1}. {item.name}
                      </strong>

                      <span>
                        {item.quantity} ×{" "}
                        {formatRupiah(item.unitPrice)}
                      </span>

                      <span className={styles.itemSubtotal}>
                        Subtotal:{" "}
                        {formatRupiah(
                          item.unitPrice * item.quantity
                        )}
                      </span>
                    </div>

                    <div className={styles.allocationList}>
                      {item.allocations.map((allocation) => {
                        const participant = participants.find(
                          (person) =>
                            person.id === allocation.participantId
                        );

                        return (
                          <div
                            key={allocation.participantId}
                            className={styles.allocationRow}
                          >
                            <span>
                              {participant?.name ?? "Peserta"}
                            </span>

                            <strong>
                              {formatRupiah(allocation.amount)}
                            </strong>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* RINCIAN DAN RINGKASAN TAGIHAN */}
            <div className={styles.reviewGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2>Rincian per Peserta</h2>
                </div>

                <div className={styles.participantBreakdownList}>
                  {participantDetails.map((detail) => (
                    <article
                      key={detail.participant.id}
                      className={styles.breakdownCard}
                    >
                      <div className={styles.breakdownHeader}>
                        <strong>
                          {detail.participant.name}
                        </strong>

                        <span>
                          {formatRupiah(detail.total)}
                        </span>
                      </div>

                      {detail.items.map((item) => (
                        <div
                          key={item.id}
                          className={styles.breakdownRow}
                        >
                          <span>{item.name}</span>

                          <span>
                            {formatRupiah(item.amount)}
                          </span>
                        </div>
                      ))}

                      <div className={styles.breakdownDivider} />

                      <div className={styles.breakdownRow}>
                        <span>
                          {taxTreatment === "included"
                            ? "Pajak (sudah termasuk)"
                            : taxTreatment === "unknown"
                              ? "Pajak (belum ditambahkan)"
                              : "Pajak"}
                        </span>
                        <span>{formatRupiah(detail.tax)}</span>
                      </div>

                      <div className={styles.breakdownRow}>
                        <span>Service Charge</span>
                        <span>
                          {formatRupiah(detail.service)}
                        </span>
                      </div>

                      <div className={styles.breakdownRow}>
                        <span>Diskon</span>
                        <span className={styles.discountText}>
                          − {formatRupiah(detail.discount)}
                        </span>
                      </div>

                      <div className={styles.participantTotal}>
                        <span>Total</span>

                        <strong>
                          {formatRupiah(detail.total)}
                        </strong>
                      </div>
                    </article>
                  ))}
                </div>

                <div className={styles.participantGrandTotal}>
                  <div className={styles.participantGrandTotalRow}>
                    <span>Total Tagihan Peserta</span>

                    <strong>
                      {formatRupiah(participantGrandTotal)}
                    </strong>
                  </div>

                  <div
                    className={
                      isParticipantTotalMatching
                        ? styles.totalMatch
                        : styles.totalMismatch
                    }
                  >
                    <span aria-hidden="true">
                      {isParticipantTotalMatching ? "✓" : "!"}
                    </span>

                    <span>
                      {isParticipantTotalMatching
                        ? "Sesuai dengan Ringkasan Tagihan"
                        : `Terdapat selisih ${formatRupiah(
                            Math.abs(participantTotalDifference)
                          )} dari Ringkasan Tagihan`}
                    </span>
                  </div>
                </div>
              </section>

              <section
                className={`${styles.card} ${styles.summaryCard}`}
              >
                <div className={styles.cardHeader}>
                  <h2>Ringkasan Tagihan</h2>
                </div>

                <div className={styles.summaryRows}>
                  <div className={styles.summaryRow}>
                    <span>Subtotal Item</span>
                    <strong>{formatRupiah(subtotal)}</strong>
                  </div>

                  <div className={styles.summaryRow}>
                    <span>
                      {taxTreatment === "included"
                        ? "Pajak (sudah termasuk)"
                        : taxTreatment === "unknown"
                          ? "Pajak (belum ditambahkan)"
                          : "Pajak"}
                    </span>
                    <strong>
                      {formatRupiah(charges.tax.amount)}
                    </strong>
                  </div>

                  <div className={styles.summaryRow}>
                    <span>Service Charge</span>
                    <strong>
                      {formatRupiah(
                        charges.serviceCharge.amount
                      )}
                    </strong>
                  </div>

                  <div className={styles.summaryRow}>
                    <span>Diskon</span>
                    <strong className={styles.discountText}>
                      − {formatRupiah(charges.discount.amount)}
                    </strong>
                  </div>
                </div>

                <div className={styles.grandTotal}>
                  <span>Total Tagihan</span>
                  <strong>{formatRupiah(grandTotal)}</strong>
                </div>

                <p className={styles.summaryHint}>
                  Total tagihan merupakan jumlah keseluruhan
                  yang harus dibayarkan oleh seluruh peserta.
                </p>
              </section>
            </div>

          {/* TUJUAN PEMBAYARAN */}
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <h2>Tujuan Pembayaran</h2>
            </div>

            {!destination ? (
              <div className={styles.emptyDestination}>
                <strong>Belum ada tujuan pembayaran</strong>

                <p>
                  Tambahkan informasi rekening atau tujuan pembayaran
                  agar peserta mengetahui ke mana harus melakukan pembayaran.
                </p>

                <button
                  type="button"
                  className={styles.addDestinationButton}
                  onClick={openDestinationModal}
                >
                  <span aria-hidden="true">＋</span>
                  Tambah Tujuan Pembayaran
                </button>
              </div>
            ) : (
              <div className={styles.savedDestination}>
                <div>
                  {isStructuredDestination(destination) ? (
                    <>
                      <span className={styles.fieldLabel}>
                        {destination.type}
                      </span>

                      <strong>{destination.provider}</strong>

                      <p>
                        Nomor Akun: {destination.accountNumber}
                      </p>

                      <p>
                        Atas Nama: {destination.accountHolderName}
                      </p>
                    </>
                  ) : (
                    <>
                      <span className={styles.fieldLabel}>
                        Detail Tujuan Pembayaran
                      </span>

                      <strong>{destination.details}</strong>
                    </>
                  )}
                </div>

                <div className={styles.destinationActions}>
                  <button
                    type="button"
                    className={styles.editButton}
                    onClick={openDestinationModal}
                  >
                    Ubah
                  </button>

                  <button
                    type="button"
                    className={styles.editButton}
                    onClick={handleClearDestination}
                  >
                    Hapus Pilihan
                  </button>
                </div>
              </div>
            )}

            {!destination && (
              <p className={styles.helperText}>
                Tujuan pembayaran bersifat opsional. Peserta tetap dapat
                mengirim konfirmasi pembayaran meskipun tujuan pembayaran
                belum ditambahkan.
              </p>
            )}
          </section>

            {/* KONFIRMASI PEMBAYARAN */}
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2>Konfirmasi Pembayaran</h2>
              </div>

              <label className={styles.proofRequirement}>
                <input
                  type="checkbox"
                  checked={requirePaymentProof}
                  onChange={(event) =>
                    setRequirePaymentProof(event.target.checked)
                  }
                />

                <span>
                  Wajibkan peserta mengunggah bukti pembayaran
                </span>
              </label>

              <p className={styles.helperText}>
                {requirePaymentProof
                  ? "Peserta harus mengunggah bukti pembayaran sebelum mengirim konfirmasi."
                  : "Peserta dapat mengirim konfirmasi pembayaran tanpa wajib mengunggah bukti."}
              </p>
            </section>

            {formError && (
              <p className={styles.errorMessage} role="alert">
                {formError}
              </p>
            )}
          </div>

          {/* ACTION BUTTON DI LUAR CARD */}
          <div className={styles.bottomAction}>
            <button
              type="button"
              className={styles.continueButton}
              onClick={handleContinue}
            >
              <span>Bagikan Tagihan</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </main>
            {isDestinationModalOpen && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsDestinationModalOpen(false);
              setFormError("");
            }
          }}
        >
          <section
            className={styles.destinationModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="destination-modal-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id="destination-modal-title">
                  {destinationModalMode === "select"
                    ? "Pilih Tujuan Pembayaran"
                    : "Tambah Tujuan Pembayaran"}
                </h2>

                <p>
                  {destinationModalMode === "select"
                    ? "Pilih tujuan pembayaran yang ingin digunakan untuk tagihan ini."
                    : "Masukkan informasi rekening atau tujuan pembayaran."}
                </p>
              </div>

              <button
                type="button"
                className={styles.modalCloseButton}
                aria-label="Tutup modal"
                onClick={() => {
                  setIsDestinationModalOpen(false);
                  setFormError("");
                }}
              >
                ×
              </button>
            </div>

            {destinationModalMode === "select" ? (
              <>
                <div className={styles.destinationOptions}>
                  {accountDestinations.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className={styles.destinationOption}
                      onClick={() => handleSelectDestination(item)}
                    >
                      <span className={styles.destinationOptionText}>
                        {getDestinationProvider(item)}

                        {isStructuredDestination(item) && (
                          <>
                            {" • "}
                            {item.accountNumber}
                            {" • "}
                            {item.accountHolderName}
                          </>
                        )}
                      </span>

                      <span aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className={styles.addNewDestinationButton}
                  onClick={() => {
                    setDestinationModalMode("add");
                    resetDestinationForm();
                  }}
                >
                  ＋ Tambah Tujuan Pembayaran Baru
                </button>
              </>
            ) : (
              <>
                <div className={styles.destinationModalForm}>
                  <label htmlFor="destination-type">
                    Jenis Tujuan Pembayaran
                  </label>

                  <select
                    id="destination-type"
                    value={destinationType}
                    onChange={(event) => {
                      setDestinationType(
                        event.target.value as PaymentDestinationType
                      );
                      setDestinationProvider("");
                      setCustomProvider("");
                    }}
                  >
                    <option value="Bank">Bank</option>
                    <option value="E-Wallet">E-Wallet</option>
                  </select>

                  <label htmlFor="destination-provider">
                    {destinationType === "Bank"
                      ? "Nama Bank"
                      : "Nama E-Wallet"}
                  </label>

                  <select
                    id="destination-provider"
                    value={destinationProvider}
                    onChange={(event) =>
                      setDestinationProvider(event.target.value)
                    }
                  >
                    <option value="">Pilih penyedia</option>

                    {(destinationType === "Bank"
                      ? BANK_PROVIDERS
                      : EWALLET_PROVIDERS
                    ).map((provider) => (
                      <option key={provider} value={provider}>
                        {provider}
                      </option>
                    ))}
                  </select>

                  {destinationProvider === "Lainnya" && (
                    <>
                      <label htmlFor="destination-custom-provider">
                        Nama Penyedia
                      </label>

                      <input
                        id="destination-custom-provider"
                        type="text"
                        value={customProvider}
                        onChange={(event) =>
                          setCustomProvider(event.target.value)
                        }
                        placeholder="Masukkan nama penyedia"
                      />
                    </>
                  )}

                  <div className={styles.destinationAccountRow}>
                    <div>
                      <label htmlFor="destination-account-number">
                        Nomor Rekening / Akun
                      </label>

                      <input
                        id="destination-account-number"
                        type="text"
                        inputMode="numeric"
                        value={accountNumber}
                        onChange={(event) =>
                          setAccountNumber(event.target.value)
                        }
                        placeholder="Masukkan nomor"
                      />
                    </div>

                    <div>
                      <label htmlFor="destination-account-holder">
                        Nama Pemilik
                      </label>

                      <input
                        id="destination-account-holder"
                        type="text"
                        value={accountHolderName}
                        onChange={(event) =>
                          setAccountHolderName(event.target.value)
                        }
                        placeholder="Nama pemilik akun"
                      />
                    </div>
                  </div>

                  {isOrganizerAuthenticated ? (
                    <p>
                      Tujuan pembayaran ini akan disimpan di Payment Settings
                      dan dapat digunakan kembali pada tagihan berikutnya.
                    </p>
                  ) : (
                    <p>
                      Tujuan pembayaran ini hanya disimpan pada tagihan
                      yang sedang dibuat.
                    </p>
                  )}
                </div>

                {formError && (
                  <p className={styles.errorMessage} role="alert">
                    {formError}
                  </p>
                )}

                <div className={styles.modalActions}>
                  <button
                    type="button"
                    className={styles.cancelButton}
                    onClick={() => {
                      if (accountDestinations.length > 0) {
                        setDestinationModalMode("select");
                        setFormError("");
                      } else {
                        setIsDestinationModalOpen(false);
                        setFormError("");
                      }
                    }}
                  >
                    Batal
                  </button>

                  <button
                    type="button"
                    className={styles.saveButton}
                    onClick={handleAddNewDestination}
                  >
                    Simpan Tujuan
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}