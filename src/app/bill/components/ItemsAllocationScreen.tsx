
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import AppNavigation from "@/components/layout/AppNavigation";
import type { Participant } from "./ParticipantsScreen";
import styles from "./ItemsAllocationScreen.module.css";

export interface ItemAllocation {
  participantId: string;
  amount: number;
}

export interface BillItem {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
  participantIds: string[];
  allocations: ItemAllocation[];
}

export type ChargeMode = "percentage" | "fixed";
export type TaxTreatment = "included" | "excluded" | "unknown";

export interface BillCharge {
  mode: ChargeMode;
  value: number;
  amount: number;
}

export interface BillCharges {
  tax: BillCharge;
  serviceCharge: BillCharge;
  discount: BillCharge;
  taxTreatment?: TaxTreatment;
}

export interface DraftBillItem {
  id: string;
  name: string;
  unitPrice: string;
  quantity: string;
  participantIds: string[];
}

export interface DraftCharge {
  mode: ChargeMode;
  value: string;
}

export interface DraftCharges {
  tax: DraftCharge;
  serviceCharge: DraftCharge;
  discount: DraftCharge;
  taxTreatment?: TaxTreatment;
}

interface ItemsAllocationScreenProps {
  participants: Participant[];
  initialItems: BillItem[];
  initialCharges: BillCharges | null;
  onBack: () => void;
  onContinue: (items: BillItem[], charges: BillCharges) => void;
  onDraftChange: (data: {
    items: DraftBillItem[];
    charges: DraftCharges;
    splitEvenly: boolean;
  }) => void;
  initialDraftItems?: DraftBillItem[];
  initialDraftCharges?: DraftCharges | null;
  initialSplitEvenly?: boolean;
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

function createEmptyItem(): DraftBillItem {
  return {
    id: crypto.randomUUID(),
    name: "",
    unitPrice: "",
    quantity: "1",
    participantIds: [],
  };
}

function createDefaultCharges(): DraftCharges {
  return {
    tax: { mode: "percentage", value: "0" },
    serviceCharge: { mode: "percentage", value: "0" },
    discount: { mode: "percentage", value: "0" },
    taxTreatment: "excluded",
  };
}

function toDraftCharges(charges: BillCharges | null): DraftCharges {
  if (!charges) return createDefaultCharges();

  return {
    tax: {
      mode: charges.tax.mode,
      value: String(charges.tax.value),
    },
    serviceCharge: {
      mode: charges.serviceCharge.mode,
      value: String(charges.serviceCharge.value),
    },
    discount: {
      mode: charges.discount.mode,
      value: String(charges.discount.value),
    },
    taxTreatment: charges.taxTreatment ?? "excluded",
  };
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function calculateSubtotal(item: DraftBillItem): number {
  const price = Number(item.unitPrice);
  const quantity = Number(item.quantity);

  if (
    !Number.isSafeInteger(price) ||
    !Number.isSafeInteger(quantity)
  ) {
    return 0;
  }

  const subtotal = price * quantity;

  return Number.isSafeInteger(subtotal) ? subtotal : 0;
}

function distributeAmount(
  subtotal: number,
  participantIds: string[]
): ItemAllocation[] {
  if (participantIds.length === 0) return [];

  const baseAmount = Math.floor(subtotal / participantIds.length);
  const remainder = subtotal % participantIds.length;

  return participantIds.map((participantId, index) => ({
    participantId,
    amount: baseAmount + (index < remainder ? 1 : 0),
  }));
}

function toDraftItem(item: BillItem | DraftBillItem): DraftBillItem {
  const participantIds =
    "participantIds" in item && Array.isArray(item.participantIds)
      ? item.participantIds
      : "allocations" in item && Array.isArray(item.allocations)
        ? item.allocations.map((allocation) => allocation.participantId)
        : [];

  return {
    id: item.id,
    name: String(item.name ?? ""),
    unitPrice: String(item.unitPrice ?? ""),
    quantity: String(item.quantity ?? "1"),
    participantIds: [...new Set(participantIds)],
  };
}

function validateItem(item: DraftBillItem): string {
  if (!item.name.trim()) {
    return "Nama item wajib diisi.";
  }

  if (
    item.unitPrice.trim() === "" ||
    !/^\d+$/.test(item.unitPrice) ||
    Number(item.unitPrice) <= 0 ||
    !Number.isSafeInteger(Number(item.unitPrice))
  ) {
    return "Harga satuan harus berupa angka lebih dari Rp0.";
  }

  if (
    item.quantity.trim() === "" ||
    !/^\d+$/.test(item.quantity) ||
    Number(item.quantity) < 1 ||
    !Number.isSafeInteger(Number(item.quantity))
  ) {
    return "Qty minimal 1 dan harus berupa bilangan bulat.";
  }

  const subtotal = Number(item.unitPrice) * Number(item.quantity);

  if (!Number.isSafeInteger(subtotal)) {
    return "Subtotal terlalu besar untuk dihitung.";
  }

  if (item.participantIds.length === 0) {
    return "Pilih minimal satu peserta untuk item ini.";
  }

  return "";
}

function calculateChargeAmount(
  charge: DraftCharge,
  subtotal: number
): number {
  const value = Number(charge.value);

  if (!Number.isFinite(value) || value < 0) return 0;

  const amount =
    charge.mode === "percentage"
      ? Math.round((subtotal * value) / 100)
      : value;

  return Number.isSafeInteger(amount) ? amount : 0;
}

function validateCharge(
  label: string,
  charge: DraftCharge
): string {
  if (
    charge.value.trim() === "" ||
    !/^\d+(\.\d{1,2})?$/.test(charge.value) ||
    !Number.isFinite(Number(charge.value)) ||
    Number(charge.value) < 0
  ) {
    return `${label} harus diisi dengan angka yang valid.`;
  }

  if (charge.mode === "fixed") {
    if (!/^\d+$/.test(charge.value)) {
      return `${label} nominal harus berupa bilangan bulat.`;
    }

    if (!Number.isSafeInteger(Number(charge.value))) {
      return `${label} nominal terlalu besar.`;
    }
  }

  if (
    charge.mode === "percentage" &&
    Number(charge.value) > 100
  ) {
    return `${label} tidak boleh lebih dari 100%.`;
  }

  return "";
}

export default function ItemsAllocationScreen({
  participants,
  initialItems,
  initialCharges,
  initialDraftItems,
  initialDraftCharges,
  initialSplitEvenly = false,
  onBack,
  onContinue,
  onDraftChange,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: ItemsAllocationScreenProps) {

const [items, setItems] = useState<DraftBillItem[]>(() => {
  if (initialDraftItems?.length) {
    return initialDraftItems.map((item) =>
      toDraftItem(item as BillItem | DraftBillItem)
    );
  }

  if (initialItems.length > 0) {
    return initialItems.map(toDraftItem);
  }

  return [createEmptyItem()];
});

const [charges, setCharges] = useState<DraftCharges>(() => ({
  ...toDraftCharges(initialCharges),
  ...initialDraftCharges,
  taxTreatment:
    initialDraftCharges?.taxTreatment ??
    initialCharges?.taxTreatment ??
    "excluded",
}));

const [splitEvenly, setSplitEvenly] = useState(initialSplitEvenly);

const [activeChargeInput, setActiveChargeInput] = useState<
  keyof DraftCharges | null
>(null);

const [formError, setFormError] = useState("");

useEffect(() => {
  onDraftChange({
    items,
    charges,
    splitEvenly,
  });
}, [items, charges, splitEvenly, onDraftChange]);

  const updateItem = (
    itemId: string,
    updater: (item: DraftBillItem) => DraftBillItem
  ) => {
    setItems((current) =>
      current.map((item) =>
        item.id === itemId ? updater(item) : item
      )
    );

    setFormError("");
  };

  type ChargeKey = "tax" | "serviceCharge" | "discount";

  const updateCharge = (
    key: ChargeKey,
    updater: (current: DraftCharge) => DraftCharge
  ) => {
    setCharges((current) => ({
      ...current,
      [key]: updater(current[key]),
    }));
  };

  const handleAddItem = () => {
    setItems((current) => [
      ...current,
      {
        ...createEmptyItem(),
        participantIds: splitEvenly
          ? participants.map((participant) => participant.id)
          : [],
      },
    ]);

    setFormError("");
  };

  const handleDeleteItem = (itemId: string) => {
    setItems((current) =>
      current.filter((item) => item.id !== itemId)
    );

    setFormError("");
  };

  const handleToggleSplitEvenly = () => {
    const nextValue = !splitEvenly;

    setSplitEvenly(nextValue);

    if (nextValue) {
      setItems((currentItems) =>
        currentItems.map((item) => ({
          ...item,
          participantIds: participants.map(
            (participant) => participant.id
          ),
        }))
      );
    }

    setFormError("");
  };

  const handleClearSplit = () => {
    setItems((current) =>
      current.map((item) => ({
        ...item,
        participantIds: [],
      }))
    );

    setSplitEvenly(false);
    setFormError("");
  };

  const handleParticipantToggle = (
    itemId: string,
    participantId: string
  ) => {
    updateItem(itemId, (item) => {
      const isSelected = item.participantIds.includes(participantId);

      return {
        ...item,
        participantIds: isSelected
          ? item.participantIds.filter((id) => id !== participantId)
          : [...item.participantIds, participantId],
      };
    });

    setSplitEvenly(false);
  };

  const handleContinue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (items.length === 0) {
      setFormError("Tambahkan minimal satu item untuk melanjutkan.");
      return;
    }

    const invalidIndex = items.findIndex(
      (item) => validateItem(item) !== ""
    );

    if (invalidIndex !== -1) {
      setFormError(
        `Item ${invalidIndex + 1}: ${validateItem(items[invalidIndex])}`
      );
      return;
    }

    const assignedParticipantIds = new Set(
      items.flatMap((item) => item.participantIds)
    );

    const unassignedParticipants = participants.filter(
      (participant) => !assignedParticipantIds.has(participant.id)
    );

    if (unassignedParticipants.length > 0) {
      const participantNames = unassignedParticipants
        .map((participant) => participant.name)
        .join(", ");

      setFormError(
        `${participantNames} belum mendapatkan item tagihan. Pilih minimal 1 item untuk setiap peserta.`
      );

      return;
    }

    const chargeErrors = [
      validateCharge("Pajak", charges.tax),
      validateCharge("Service charge", charges.serviceCharge),
      validateCharge("Diskon", charges.discount),
    ].filter(Boolean);

    if (chargeErrors.length > 0) {
      setFormError(chargeErrors[0]);
      return;
    }

    const currentSubtotal = items.reduce(
      (total, item) => total + calculateSubtotal(item),
      0
    );

    if (!Number.isSafeInteger(currentSubtotal)) {
      setFormError("Subtotal tagihan terlalu besar untuk dihitung.");
      return;
    }

    const taxAmount = calculateChargeAmount(
      charges.tax,
      currentSubtotal
    );

    const serviceChargeAmount = calculateChargeAmount(
      charges.serviceCharge,
      currentSubtotal
    );

    const discountAmount = calculateChargeAmount(
      charges.discount,
      currentSubtotal
    );

    if (
      discountAmount >
      currentSubtotal +
        taxAmount +
        serviceChargeAmount
    ) {
      setFormError(
        "Diskon tidak boleh lebih besar dari subtotal item."
      );
      return;
    }

    const taxTreatment = charges.taxTreatment ?? "excluded";

    const finalTotal =
      currentSubtotal +
      (taxTreatment === "included" ? 0 : taxAmount) +
      serviceChargeAmount -
      discountAmount;

    if (!Number.isSafeInteger(finalTotal)) {
      setFormError("Total tagihan terlalu besar untuk dihitung.");
      return;
    }

    const normalizedItems: BillItem[] = items.map((item) => {
      const subtotal = calculateSubtotal(item);

      return {
        id: item.id,
        name: item.name.trim(),
        unitPrice: Number(item.unitPrice),
        quantity: Number(item.quantity),
        participantIds: [...item.participantIds],
        allocations: distributeAmount(
          subtotal,
          item.participantIds
        ),
      };
    });


    const normalizedCharges: BillCharges = {
      tax: {
        mode: charges.tax.mode,
        value: Number(charges.tax.value),
        amount: taxAmount,
      },
      serviceCharge: {
        mode: charges.serviceCharge.mode,
        value: Number(charges.serviceCharge.value),
        amount: serviceChargeAmount,
      },
      discount: {
        mode: charges.discount.mode,
        value: Number(charges.discount.value),
        amount: discountAmount,
      },
      taxTreatment: charges.taxTreatment ?? "excluded",
    };

    onContinue(normalizedItems, normalizedCharges);
  };

  const totalItems = items.reduce(
    (total, item) => total + calculateSubtotal(item),
    0
  );

  const taxAmount = calculateChargeAmount(charges.tax, totalItems);
  const serviceChargeAmount = calculateChargeAmount(
    charges.serviceCharge,
    totalItems
  );
  const discountAmount = calculateChargeAmount(
    charges.discount,
    totalItems
  );

  const taxTreatment = charges.taxTreatment ?? "excluded";

  const grandTotal =
    totalItems +
    (taxTreatment === "included" ? 0 : taxAmount) +
    serviceChargeAmount -
    discountAmount;

  const chargeFields = [
    {
      key: "tax",
      label: "Pajak",
      description: "Contoh: PPN",
    },
    {
      key: "serviceCharge",
      label: "Service Charge",
      description: "Biaya layanan",
    },
    {
      key: "discount",
      label: "Diskon",
      description: "Potongan harga",
    },
  ] as const;

  return (
    <div className={styles.page}>
      <AppNavigation
        activeItem="home"
        onHomeClick={onHomeClick}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.workspace+" flow-workspace"}>
        <div className={styles.content}>
          <header className={styles.topbar}>
            <button
              type="button"
              className={styles.backButton+" flow-back"}
              onClick={onBack}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg>
              <span>Kembali</span>
            </button>
          </header>

          <section className={styles.progressSection+" flow-progress"}>
            <div className={styles.progressHeading}>
              <span>Item, Alokasi & Biaya</span>
              <span className={styles.progressCount}>04 / 06</span>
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

          <section className={styles.intro+" flow-intro"}>
            <h1>Item, Alokasi & Biaya</h1>
            <p>
              Masukkan item tagihan, tentukan peserta yang
              menanggung setiap item, lalu atur biaya tambahan
              dan diskon.
            </p>
          </section>

          <form
            id="items-allocation-form"
            className={styles.formCard+" flow-card"}
            onSubmit={handleContinue}
          >
            <div className={styles.allocationHeading}>
              <div>
                <h2>Alokasi Item</h2>
                <p>
                  Pilih peserta yang ikut menanggung setiap item.
                </p>
              </div>

              <button
                type="button"
                className={styles.clearButton}
                onClick={handleClearSplit}
              >
                Clear Split
              </button>
            </div>

            <div className={styles.splitCard}>
              <div className={styles.splitInfo}>
                <strong>Bagi rata</strong>
                <span>
                  Otomatis pilih semua peserta pada setiap item.
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={splitEvenly}
                aria-label="Bagi rata"
                className={`${styles.toggle} ${
                  splitEvenly ? styles.toggleActive : ""
                }`}
                onClick={handleToggleSplitEvenly}
              >
                <span className={styles.toggleThumb} />
              </button>
            </div>

            <div className={styles.itemList}>
              {items.map((item, index) => {
                const subtotal = calculateSubtotal(item);

                return (
                  <article
                    key={item.id}
                    className={styles.itemCard}
                  >
                    <div className={styles.itemCardHeader}>
                      <h3>Item {index + 1}</h3>

                      <button
                        type="button"
                        className={styles.deleteButton}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Hapus Item ${index + 1}`}
                      >
                        Hapus
                      </button>
                    </div>

                    <div className={styles.itemFields}>
                      <div className={`${styles.field} ${styles.nameField}`}>
                        <label htmlFor={`item-name-${item.id}`}>
                          Nama Item
                          <span className={styles.requiredMark}>*</span>
                        </label>

                        <input
                          id={`item-name-${item.id}`}
                          type="text"
                          value={item.name}
                          onChange={(event) =>
                            updateItem(item.id, (current) => ({
                              ...current,
                              name: event.target.value,
                            }))
                          }
                          placeholder="Contoh: Nasi Goreng"
                          autoComplete="off"
                        />
                      </div>

                      <div className={`${styles.field} ${styles.priceField}`}>
                        <label htmlFor={`item-price-${item.id}`}>
                          Harga Satuan
                          <span className={styles.requiredMark}>*</span>
                        </label>

                        <div className={styles.priceInput}>
                          <span>Rp</span>
                          <input
                            id={`item-price-${item.id}`}
                            type="text"
                            inputMode="numeric"
                            value={item.unitPrice}
                            onChange={(event) => {
                              const value = event.target.value.replace(
                                /\D/g,
                                ""
                              );

                              updateItem(item.id, (current) => ({
                                ...current,
                                unitPrice: value,
                              }));
                            }}
                            placeholder="0"
                          />
                        </div>
                      </div>

                      <div className={`${styles.field} ${styles.quantityField}`}>
                        <label htmlFor={`item-qty-${item.id}`}>
                          Qty
                          <span className={styles.requiredMark}>*</span>
                        </label>

                        <input
                          id={`item-qty-${item.id}`}
                          type="text"
                          inputMode="numeric"
                          value={item.quantity}
                          onChange={(event) => {
                            const value = event.target.value.replace(
                              /\D/g,
                              ""
                            );

                            updateItem(item.id, (current) => ({
                              ...current,
                              quantity: value,
                            }));
                          }}
                          placeholder="1"
                        />
                      </div>

                      <div className={`${styles.field} ${styles.subtotalField}`}>
                        <label>Subtotal</label>
                        <div className={styles.subtotalValue}>
                          {formatRupiah(subtotal)}
                        </div>
                      </div>
                    </div>

                    <div className={styles.participantSection}>
                      <div className={styles.participantHeading}>
                        <strong>Ditanggung oleh</strong>
                        <span>Pilih satu atau lebih peserta</span>
                      </div>

                      <div className={styles.participantChips}>
                        {participants.map((participant) => {
                          const selected = item.participantIds.includes(
                            participant.id
                          );

                          return (
                            <button
                              key={participant.id}
                              type="button"
                              aria-pressed={selected}
                              className={`${styles.participantChip} ${
                                selected ? styles.chipSelected : ""
                              }`}
                              onClick={() =>
                                handleParticipantToggle(
                                  item.id,
                                  participant.id
                                )
                              }
                            >
                              <span className={styles.chipCheck}>
                                {selected ? "✓" : "+"}
                              </span>
                              {participant.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            <button
              type="button"
              className={styles.addItemButton}
              onClick={handleAddItem}
            >
              <span aria-hidden="true">＋</span>
              Tambah Item
            </button>

            <section className={styles.chargesSection}>
              <div className={styles.sectionHeading}>
                <h2>Biaya Tambahan & Diskon</h2>
                <p>
                  Atur biaya tambahan atau potongan yang berlaku
                  untuk seluruh tagihan.
                </p>
              </div>

              <div className={styles.chargeGrid}>
                {chargeFields.map(({ key, label, description }) => {
                  const charge = charges[key];
                  const amount = calculateChargeAmount(
                    charge,
                    totalItems
                  );

                  return (
                    <div className={styles.chargeCard} key={key}>
                      <div className={styles.chargeCardHeader}>
                        <div>
                          <strong>{label}</strong>
                          <span>{description}</span>
                        </div>

                        <strong className={styles.chargeAmount}>
                          {key === "discount" && amount > 0 ? "− " : ""}
                          {formatRupiah(amount)}
                        </strong>
                      </div>

                      <div className={styles.chargeMode}>
                        <button
                          type="button"
                          className={
                            charge.mode === "percentage"
                              ? styles.chargeModeActive
                              : ""
                          }
                          aria-pressed={charge.mode === "percentage"}
                          onClick={() =>
                            updateCharge(key, (current) => ({
                              ...current,
                              mode: "percentage",
                            }))
                          }
                        >
                          Persentase (%)
                        </button>

                        <button
                          type="button"
                          className={
                            charge.mode === "fixed"
                              ? styles.chargeModeActive
                              : ""
                          }
                          aria-pressed={charge.mode === "fixed"}
                          onClick={() =>
                            updateCharge(key, (current) => ({
                              ...current,
                              mode: "fixed",
                            }))
                          }
                        >
                          Nominal (Rp)
                        </button>
                      </div>

                      <div className={styles.chargeInputWrap}>
                        {charge.mode === "fixed" && <span>Rp</span>}

                        <input
                          type="text"
                          inputMode={
                            charge.mode === "percentage"
                              ? "decimal"
                              : "numeric"
                          }
                          aria-label={`Nilai ${label}`}
                          value={
                            activeChargeInput === key && charge.value === "0"
                              ? ""
                              : charge.value
                          }
                          onFocus={() => {
                            setActiveChargeInput(key);

                            if (charge.value === "0") {
                              updateCharge(key, (current) => ({
                                ...current,
                                value: "",
                              }));
                            }
                          }}
                          onBlur={() => {
                            setActiveChargeInput(null);

                            if (charges[key].value.trim() === "") {
                              updateCharge(key, (current) => ({
                                ...current,
                                value: "0",
                              }));
                            }
                          }}
                          onChange={(event) => {
                            let value = event.target.value;

                            if (charge.mode === "fixed") {
                              value = value.replace(/\D/g, "");
                            } else {
                              value = value.replace(/[^\d.]/g, "");

                              const parts = value.split(".");

                              if (parts.length > 2) {
                                value = `${parts[0]}.${parts
                                  .slice(1)
                                  .join("")}`;
                              }

                              if (parts[1]?.length > 2) {
                                value = `${parts[0]}.${parts[1].slice(0, 2)}`;
                              }
                            }

                            updateCharge(key, (current) => ({
                              ...current,
                              value,
                            }));
                          }}
                          placeholder="0"
                        />

                        {charge.mode === "percentage" && <span>%</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className={styles.chargeHint}>
                Pajak, service charge, dan diskon akan dibagikan
                secara proporsional berdasarkan subtotal item
                setiap peserta pada halaman Review Tagihan.
              </p>
            </section>

            {formError && (
              <p className={styles.errorMessage} role="alert">
                {formError}
              </p>
            )}

            <div className={styles.totalSummary}>
              <div className={styles.summaryHeading}>
                <strong>Ringkasan Tagihan</strong>
                <span>Perhitungan keseluruhan</span>
              </div>

              <div className={styles.summaryRow}>
                <span>Subtotal Item</span>
                <strong>{formatRupiah(totalItems)}</strong>
              </div>

              <div className={styles.summaryRow}>
                <span>Pajak</span>
                <strong>{formatRupiah(taxAmount)}</strong>
              </div>

              <div className={styles.summaryRow}>
                <span>Service Charge</span>
                <strong>{formatRupiah(serviceChargeAmount)}</strong>
              </div>

              <div className={styles.summaryRow}>
                <span>Diskon</span>
                <strong className={styles.discountValue}>
                  − {formatRupiah(discountAmount)}
                </strong>
              </div>

              <div className={styles.summaryGrandTotal}>
                <span>Total Tagihan</span>
                <strong>{formatRupiah(grandTotal)}</strong>
              </div>
            </div>

            <p className={styles.saveStatus}>
              Setiap peserta wajib mendapatkan minimal satu item
              sebelum melanjutkan.
            </p>
          </form>

          <div className={styles.actionBar}>
            <button
              type="submit"
              form="items-allocation-form"
              className={styles.continueButton}
            >
              <span>Lanjut</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

