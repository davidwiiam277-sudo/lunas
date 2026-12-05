"use client";

import { useEffect, useMemo, useState } from "react";

import AppNavigation from "@/components/layout/AppNavigation";

import type { Participant } from "@/app/bill/components/ParticipantsScreen";
import type {
  BillItem,
  BillCharges,
} from "@/app/bill/components/ItemsAllocationScreen";

import styles from "./OcrItemsAllocationScreen.module.css";

interface OcrItemsAllocationScreenProps {
  participants: Participant[];
  initialItems: BillItem[];
  initialSplitEvenly: boolean;
  charges: BillCharges;
  onBack: () => void;
  onContinue: (items: BillItem[], charges: BillCharges) => void;
  onDraftChange: (
    items: BillItem[],
    isSplitEvenly: boolean
  ) => void;
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function createEqualAllocations(
  amount: number,
  participantIds: string[]
) {
  if (participantIds.length === 0) return [];

  const baseAmount = Math.floor(amount / participantIds.length);
  const remainder = amount - baseAmount * participantIds.length;

  return participantIds.map((participantId, index) => ({
    participantId,
    amount: baseAmount + (index < remainder ? 1 : 0),
  }));
}

function normalizeItems(
  items: BillItem[],
  participants: Participant[]
): BillItem[] {
  const validParticipantIds = new Set(
    participants.map((participant) => participant.id)
  );

  return items.map((item) => {
    const participantIds = (item.participantIds ?? []).filter(
      (id) => validParticipantIds.has(id)
    );

    const allocations = (item.allocations ?? []).filter(
      (allocation) =>
        participantIds.includes(allocation.participantId)
    );

    return {
      ...item,
      participantIds,
      allocations: createEqualAllocations(
        item.unitPrice * item.quantity,
        participantIds
      ),
    };
  });
}

export default function OcrItemsAllocationScreen({
  participants,
  initialItems,
  initialSplitEvenly,
  charges,
  onBack,
  onContinue,
  onDraftChange,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: OcrItemsAllocationScreenProps) {
  const [items, setItems] = useState<BillItem[]>(() =>
    normalizeItems(initialItems, participants)
  );

  const [isSplitEvenly, setIsSplitEvenly] =
    useState(initialSplitEvenly);

  useEffect(() => {
    onDraftChange(items, isSplitEvenly);
  }, [items, isSplitEvenly, onDraftChange]);

  const [validationError, setValidationError] = useState("");

  // Sinkronkan ulang jika sumber data OCR berubah.
  // Alokasi dari initialItems tetap dipertahankan ketika draft dipulihkan.
  useEffect(() => {
    setItems((currentItems) => {
      const normalizedItems = normalizeItems(
        currentItems,
        participants
      );

      const sourceDataChanged =
        initialItems.length !== currentItems.length ||
        initialItems.some((incomingItem, index) => {
          const currentItem = currentItems[index];

          return (
            !currentItem ||
            incomingItem.id !== currentItem.id ||
            incomingItem.name !== currentItem.name ||
            incomingItem.unitPrice !== currentItem.unitPrice ||
            incomingItem.quantity !== currentItem.quantity
          );
        });

      if (sourceDataChanged) {
        return normalizeItems(initialItems, participants);
      }

      const allocationChanged = normalizedItems.some(
        (item, index) => {
          const currentItem = currentItems[index];

          return (
            item.participantIds.length !==
              currentItem.participantIds.length ||
            item.participantIds.some(
              (id, participantIndex) =>
                id !== currentItem.participantIds[participantIndex]
            ) ||
            item.allocations.length !==
              currentItem.allocations.length ||
            item.allocations.some((allocation, allocationIndex) => {
              const currentAllocation =
                currentItem.allocations[allocationIndex];

              return (
                !currentAllocation ||
                allocation.participantId !==
                  currentAllocation.participantId ||
                allocation.amount !== currentAllocation.amount
              );
            })
          );
        }
      );

      return allocationChanged
        ? normalizedItems
        : currentItems;
    });
  }, [initialItems, participants]);

  const subtotal = useMemo(
    () =>
      items.reduce(
        (total, item) =>
          total + item.unitPrice * item.quantity,
        0
      ),
    [items]
  );

  const taxTreatment = charges.taxTreatment ?? "unknown";

  const isTaxTreatmentResolved =
    taxTreatment !== "unknown";

  const grandTotal = isTaxTreatmentResolved
    ? subtotal +
      (taxTreatment === "included" ? 0 : charges.tax.amount) +
      charges.serviceCharge.amount -
      charges.discount.amount
    : null;

  const updateItemParticipants = (
    itemId: string,
    participantIds: string[]
  ) => {
    const orderedParticipantIds = participants
      .filter((participant) =>
        participantIds.includes(participant.id)
      )
      .map((participant) => participant.id);

    setItems((currentItems) =>
      currentItems.map((item) => {
        if (item.id !== itemId) return item;

        return {
          ...item,
          participantIds: orderedParticipantIds,
          allocations: createEqualAllocations(
            item.unitPrice * item.quantity,
            orderedParticipantIds
          ),
        };
      })
    );

    setValidationError("");
  };

  const handleParticipantToggle = (
    itemId: string,
    participantId: string
  ) => {
    const currentItem = items.find(
      (item) => item.id === itemId
    );

    if (!currentItem) return;

    const isSelected =
      currentItem.participantIds.includes(participantId);

    const nextParticipantIds = isSelected
      ? currentItem.participantIds.filter(
          (id) => id !== participantId
        )
      : [...currentItem.participantIds, participantId];

    // Perubahan pilihan peserta mematikan Split Evenly.
    setIsSplitEvenly(false);

    updateItemParticipants(itemId, nextParticipantIds);
  };

  const handleSplitEvenly = (checked: boolean) => {
    setIsSplitEvenly(checked);

    // Saat OFF, pertahankan alokasi yang sudah ada.
    if (!checked) {
      setValidationError("");
      return;
    }

    const allParticipantIds = participants.map(
      (participant) => participant.id
    );

    setItems((currentItems) =>
      currentItems.map((item) => ({
        ...item,
        participantIds: allParticipantIds,
        allocations: createEqualAllocations(
          item.unitPrice * item.quantity,
          allParticipantIds
        ),
      }))
    );

    setValidationError("");
  };

  const handleClearSplit = () => {
    setIsSplitEvenly(false);

    setItems((currentItems) =>
      currentItems.map((item) => ({
        ...item,
        participantIds: [],
        allocations: [],
      }))
    );

    setValidationError("");
  };

  const handleContinue = () => {
    if (items.length === 0) {
      setValidationError(
        "Tidak ada item hasil OCR untuk dialokasikan."
      );
      return;
    }

    const itemWithoutParticipant = items.find(
      (item) => item.participantIds.length === 0
    );

    if (itemWithoutParticipant) {
      setValidationError(
        `Pilih minimal satu peserta untuk item "${itemWithoutParticipant.name}".`
      );
      return;
    }

    const participantWithoutItem = participants.find(
      (participant) =>
        !items.some((item) =>
          item.participantIds.includes(participant.id)
        )
    );

    if (participantWithoutItem) {
      setValidationError(
        `${participantWithoutItem.name} belum mendapatkan alokasi item.`
      );
      return;
    }

    setValidationError("");
    onContinue(items, charges);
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

          <section className={styles.progressSection}>
            <div className={styles.progressHeading}>
              <span>Alokasi Item & Biaya</span>
              <span className={styles.progressCount}>
                04 / 06
              </span>
            </div>

            <div
              className={styles.progressTrack}
              aria-label="Langkah 4 dari 6"
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <span
                  key={index}
                  className={
                    index < 3
                      ? styles.progressCompleted
                      : index === 3
                        ? styles.progressActive
                        : styles.progressUpcoming
                  }
                />
              ))}
            </div>
          </section>

          <section className={styles.intro}>
            <h1>Alokasi Item & Biaya</h1>
            <p>
              Tentukan peserta yang ikut menanggung setiap item
              dari struk. Informasi item dan biaya hasil OCR
              tidak dapat diubah pada tahap ini.
            </p>
          </section>

          <div className={styles.informationNotice}>
            <span
              className={styles.noticeIcon}
              aria-hidden="true"
            >
              i
            </span>

            <p>
              Data item dan biaya berasal dari hasil pemindaian
              struk. Lu hanya perlu mengatur alokasi peserta.
            </p>
          </div>

          <div className={styles.allocationHeading}>
            <div>
              <h2>Alokasi Peserta</h2>
              <p>
                Pilih peserta untuk setiap item pada tagihan.
              </p>
            </div>

            <button
              type="button"
              className={styles.clearButton}
              onClick={handleClearSplit}
              disabled={
                !items.some(
                  (item) => item.participantIds.length > 0
                )
              }
            >
              Clear Split
            </button>
          </div>

          <section className={styles.splitCard}>
            <div className={styles.splitText}>
              <strong>Split Evenly</strong>
              <span>
                Bagikan seluruh item secara merata kepada
                semua peserta.
              </span>
            </div>

            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={isSplitEvenly}
                onChange={(event) =>
                  handleSplitEvenly(event.target.checked)
                }
                aria-label="Split Evenly"
              />

              <span className={styles.toggleTrack}>
                <span className={styles.toggleThumb} />
              </span>
            </label>
          </section>

          <section className={styles.itemSection}>
            <div className={styles.sectionHeading}>
              <div>
                <h2>Daftar Item</h2>
                <p>
                  {items.length} item terdeteksi dari struk.
                </p>
              </div>
            </div>

            <div className={styles.itemList}>
              {items.map((item, index) => (
                <article
                  key={item.id}
                  className={styles.itemCard}
                >
                  <div className={styles.itemHeader}>
                    <div className={styles.itemIdentity}>
                      <span className={styles.itemNumber}>
                        {String(index + 1).padStart(2, "0")}
                      </span>

                      <h3>{item.name}</h3>
                    </div>

                    <span className={styles.readOnlyBadge}>
                      OCR
                    </span>
                  </div>

                  <div className={styles.itemFields}>
                    <div className={styles.itemField}>
                      <span>Harga Satuan</span>
                      <strong>
                        {formatRupiah(item.unitPrice)}
                      </strong>
                    </div>

                    <div className={styles.itemField}>
                      <span>Kuantitas</span>
                      <strong>{item.quantity}</strong>
                    </div>

                    <div className={styles.itemSubtotal}>
                      <span>Subtotal</span>
                      <strong>
                        {formatRupiah(
                          item.unitPrice * item.quantity
                        )}
                      </strong>
                    </div>
                  </div>

                  <div className={styles.participantSection}>
                    <div className={styles.participantHeading}>
                      <span>Pilih Peserta</span>
                      <span>
                        {item.participantIds.length} dipilih
                      </span>
                    </div>

                    <div className={styles.participantChips}>
                      {participants.map((participant) => {
                        const isSelected =
                          item.participantIds.includes(
                            participant.id
                          );

                        return (
                          <button
                            key={participant.id}
                            type="button"
                            className={
                              isSelected
                                ? `${styles.participantChip} ${styles.chipSelected}`
                                : styles.participantChip
                            }
                            aria-pressed={isSelected}
                            onClick={() =>
                              handleParticipantToggle(
                                item.id,
                                participant.id
                              )
                            }
                          >
                            <span className={styles.participantName}>
                              {participant.name}
                              {participant.isOrganizer && (
                                <span className={styles.organizerMark}>
                                  (Organizer)
                                </span>
                              )}
                            </span>

                            <span
                              className={
                                isSelected
                                  ? `${styles.selectionIcon} ${styles.selectionIconActive}`
                                  : styles.selectionIcon
                              }
                              aria-hidden="true"
                            >
                              {isSelected ? "✓" : "+"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {validationError && (
            <p className={styles.errorMessage} role="alert">
              {validationError}
            </p>
          )}

          <section className={styles.totalSummary}>
            <div className={styles.summaryHeader}>
              <h2>Ringkasan Biaya</h2>
              <span className={styles.readOnlyBadge}>
                Read-only
              </span>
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
                    : "Pajak"}
                </span>
                <strong>
                  {formatRupiah(charges.tax.amount)}
                </strong>
              </div>

              <div className={styles.summaryRow}>
                <span>Service Charge</span>
                <strong>
                  {formatRupiah(charges.serviceCharge.amount)}
                </strong>
              </div>

              <div className={styles.summaryRow}>
                <span>Diskon</span>
                <strong className={styles.discountValue}>
                  − {formatRupiah(charges.discount.amount)}
                </strong>
              </div>
            </div>

            <div className={styles.grandTotal}>
              <span>Total Tagihan</span>
              <strong>{grandTotal !== null ? formatRupiah(grandTotal) : "Tidak dapat dihitung"}</strong>
            </div>
          </section>

          <div className={styles.bottomAction}>
            <button
              type="button"
              className={styles.continueButton}
              onClick={handleContinue}
            >
              <span>Lanjut ke Review</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>

          <p className={styles.pageFooter}>
            LUNAS <span>·</span> Make every bill clear.
          </p>
        </div>
      </main>
    </div>
  );
}