
"use client";
import { localToday, validBillDate } from "@/features/bill/lib/billDate";

import BillDateInput from "@/components/BillDateInput";
import BillProgress from "@/components/BillProgress";
import {usePeople,Team,type PeopleProps,Picker} from "@/components/People"
import type {Participant} from "@/app/bill/components/ParticipantsScreen"
import NextImage from "next/image";
import {useFileUrl} from "../useFileUrl";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import AppNavigation from "@/components/layout/AppNavigation";
import { prepareOcrImage } from "@/features/scan/lib/prepareOcrImage";
import type { DraftParsedReceipt } from "@/features/bill/lib/sharedBillStorage";
import styles from "./ScanReviewScreen.module.css";

interface ScanReviewScreenProps extends PeopleProps {initialEven?:boolean; initialSelections:string[][];initialTitle:string;
  receiptFile: File;
  onBack: () => void;
  onReplaceImage: () => void;
  onManualFallback: () => void;
  onContinue: (receipt: DraftParsedReceipt,people:Participant[],selected:string[][],title:string,even:boolean) => void;
  initialParsedReceipt?: DraftParsedReceipt | null;
  initialBillNote?: string;
  onBillNoteChange: (note: string) => void;
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
  onParsedReceipt: (receipt: DraftParsedReceipt) => void;
}

type ProcessingStatus = "processing" | "review" | "error";

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

function createEmptyCharge(): DraftParsedReceipt["tax"] {
  return { mode: "fixed", value: 0 };
}


function normalizeReceipt(value: unknown): DraftParsedReceipt {
  if (!value || typeof value !== "object") {
    throw new Error("Hasil AI Parsing tidak valid.");
  }

  const data = value as Record<string, unknown>;

  const rawSubtotal =
    typeof data.subtotal === "number" &&
    Number.isFinite(data.subtotal)
      ? Math.max(0, data.subtotal)
      : null;

  const normalizeCharge = (
    charge: unknown,
  ): DraftParsedReceipt["tax"] => {
    if (!charge || typeof charge !== "object") {
      return createEmptyCharge();
    }

    const item = charge as Record<string, unknown>;

    let amount =
      typeof item.amount === "number" &&
      Number.isFinite(item.amount)
        ? item.amount
        : typeof item.value === "number" &&
            Number.isFinite(item.value)
          ? item.value
          : 0;

    // Kompatibilitas dengan hasil OCR lama yang masih berupa persentase.
    if (
      item.mode === "percentage" &&
      typeof item.amount !== "number" &&
      rawSubtotal !== null
    ) {
      amount = Math.round(
        (rawSubtotal * Math.max(0, amount)) / 100,
      );
    }

    return {
      mode: "fixed",
      value: Math.max(0, Math.round(amount)),
    };
  };

  const taxEvidence =
    typeof data.taxEvidence === "string"
      ? data.taxEvidence
      : null;

  const items = Array.isArray(data.items)
    ? data.items.map((item) => {
        const row = item as Record<string, unknown>;

        return {
          name: typeof row.name === "string" ? row.name : "",
          unitPrice:
            typeof row.unitPrice === "number" &&
            Number.isFinite(row.unitPrice)
              ? Math.max(0, Math.round(row.unitPrice))
              : 0,
          quantity:
            typeof row.quantity === "number" &&
            Number.isFinite(row.quantity)
              ? Math.max(1, Math.round(row.quantity))
              : 1,
        };
      })
    : [];

  const tax = normalizeCharge(data.tax);
  const serviceCharge = normalizeCharge(data.serviceCharge);
  const discount = normalizeCharge(data.discount);

  if (
    data.taxTreatment !== "included" &&
    data.taxTreatment !== "excluded"
  ) {
    throw new Error(
      "AI belum berhasil menentukan klasifikasi pajak. Silakan coba scan ulang struk.",
    );
  }

  const taxTreatment = data.taxTreatment;

  const originalAiNotes =
    typeof data.aiNotes === "string"
      ? data.aiNotes
      : typeof data.notes === "string"
        ? data.notes
        : "";

  const aiNotes = originalAiNotes.trim();

  return {
    rawText: typeof data.rawText === "string" ? data.rawText : "",
    merchant: typeof data.merchant === "string" ? data.merchant : "",
    date: validBillDate(data.date) ? data.date : localToday(),
    items,
    tax,
    taxTreatment,
    taxEvidence,
    serviceCharge,
    discount,
    subtotal: rawSubtotal,
    total:
      typeof data.total === "number" &&
      Number.isFinite(data.total)
        ? Math.max(0, data.total)
        : null,
    aiNotes,
    notes: "",
  };
}

export default function ScanReviewScreen({initialPeople,accountName,initialSelections,initialTitle,initialEven=false,
  receiptFile,
  onBack,
  onReplaceImage,
  onManualFallback,
  onContinue,
  initialParsedReceipt,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
  onParsedReceipt,
}: ScanReviewScreenProps) {const team=usePeople(initialPeople,accountName);
const [title,nameBill]=useState(initialTitle || initialParsedReceipt?.merchant || "")
const [choices,choose]=useState<string[][]>(initialSelections)
const [even,setEven] = useState(initialEven)
const ids=team.people.map(p=>p.id)
const picked=(index:number)=>even ? ids : ids.filter(id=>choices[index]?.includes(id))
const receiptPreview = useFileUrl(receiptFile);

  const [processingStatus, setProcessingStatus] =
    useState<ProcessingStatus>(
      initialParsedReceipt ? "review" : "processing",
    );

  const [attempt, setAttempt] = useState(0);

  const [receipt, setReceipt] =
    useState<DraftParsedReceipt | null>(() =>
      initialParsedReceipt
        ? normalizeReceipt(initialParsedReceipt)
        : null,
    );

  const [errorMessage, setErrorMessage] = useState("");

  const editedDate = useRef<string | null>(null);
  const [pendingDate, setPendingDate] = useState(localToday);

  useEffect(() => {
    if (initialParsedReceipt) return;

    let cancelled = false;
    const controller = new AbortController();

    const runOcrAndParsing = async () => {
      setProcessingStatus("processing");
      setErrorMessage("");

      try {
        const optimizedFile = await prepareOcrImage(receiptFile);

        if (cancelled) return;

        const formData = new FormData();
        formData.append("file", optimizedFile);

        const response = await fetch("/api/ocr", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });

        const result = await response.json();

        const extractedText =
          typeof result.data?.rawText === "string"
            ? result.data.rawText
            : "";

        if (
          !response.ok ||
          !result.success ||
          !result.data?.parsedReceipt
        ) {
          throw new Error(
            result.error?.message ??
              "Struk belum berhasil diubah menjadi data tagihan.",
          );
        }

        const parsed = normalizeReceipt({
          ...result.data.parsedReceipt,
          rawText: extractedText,
        });

        if (cancelled) return;

        choose([]);
        if (editedDate.current !== null) parsed.date = editedDate.current;
        setReceipt(parsed);
        nameBill(current=>current || parsed.merchant || "");
        onParsedReceipt(parsed);
        setProcessingStatus("review");
      } catch (error) {
        if (cancelled) return;

        if (
          error instanceof Error &&
          error.name === "AbortError"
        ) {
          return;
        }

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Terjadi kesalahan saat memproses struk.",
        );

        setProcessingStatus("error");
      }
    };

    void runOcrAndParsing();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [receiptFile, attempt, initialParsedReceipt, onParsedReceipt]);

  const handleRetry = () => {
    setReceipt(null);

    setErrorMessage("");
    setAttempt((current) => current + 1);
  };

  const updateReceipt = (
    updates: Partial<DraftParsedReceipt>,
  ) => {
    if (!receipt) return;

    const updatedReceipt = {
      ...receipt,
      ...updates,
    };

    setReceipt(updatedReceipt);
    onParsedReceipt(updatedReceipt);
  };

  const updateItem = (
    index: number,
    updates: Partial<DraftParsedReceipt["items"][number]>,
  ) => {
    if (!receipt) return;

    updateReceipt({
      items: receipt.items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...updates } : item,
      ),
    });
  };

  const handleRemoveItem = (index: number) => {choose(receipt?.items.map((_,i)=>picked(i)).filter((_,i)=>i!==index)||[])
    if (!receipt) return;

    updateReceipt({
      items: receipt.items.filter(
        (_, itemIndex) => itemIndex !== index,
      ),
    });
  };

  const handleAddItem = () => {
    if (!receipt) return;

    updateReceipt({
      items: [
        ...receipt.items,
        { name: "", unitPrice: 0, quantity: 1 },
      ],
    });
  };

  const handleContinue = () => {
    if (!receipt) return;

    const validItems = receipt.items.filter(
      (item) =>
        item.name.trim().length > 0 &&
        Number.isFinite(item.unitPrice) &&
        item.unitPrice >= 0 &&
        Number.isFinite(item.quantity) &&
        item.quantity >= 1,
    );

    if (validItems.length === 0) {
      window.alert(
        "Tambahkan minimal satu item dengan nama dan harga yang valid.",
      );
      return;
    }

    if (!title.trim() || !validBillDate(receipt.date)) {
      window.alert("Isi nama dan tanggal tagihan.");
      return;
    }

    if(!team.valid())return
if(validItems.length!==receipt.items.length)return window.alert("Lengkapi atau hapus item kosong.")
const selections=receipt.items.map((_,i)=>picked(i))
if(selections.some(v=>!v.length))return window.alert("Pilih peserta untuk setiap item.")
if(ids.some(id=>!selections.some(x=>x.includes(id))))return window.alert("Ada peserta yang belum mendapat item.")
onContinue({ ...receipt, items: validItems },team.people,selections,title,even);
  };

  const shell = (content: ReactNode) => (
    <div className={styles.screenLayout}>
      <AppNavigation
        activeItem="home"
        onHomeClick={onHomeClick}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />
      {content}
    </div>
  );

  const progressHeader = (
    <div className={styles.workspace+" flow-workspace"}>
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

      <BillProgress step={2} label="Peserta dan item" />
      <div className="scan-team">
        <div className="bill-fields">
          <label>Nama tagihan
            <input value={title} onChange={e=>nameBill(e.target.value)} placeholder="Contoh: Makan bersama" required maxLength={60}/>
          </label>
          <label>Tanggal tagihan
            <BillDateInput
              id="scan-bill-date"
              value={receipt?.date ?? pendingDate}
              onChange={(date) => {
                editedDate.current = date;
                setPendingDate(date);
                if (receipt) updateReceipt({ date });
              }}
            />
          </label>
        </div>
        <Team team={team}/>
      </div>
    </div>
  );

  if (processingStatus === "processing") {
    return shell(
      <main className={styles.page}>
        {progressHeader}

        <div className={styles.content}>
          <section className={styles.sectionCard} role="status">
            <h2>Membaca struk…</h2>
            <div className={styles.processingTrack}><span /></div>
          </section>
        </div>
      </main>,
    );
  }

  if (processingStatus === "error") {
    return shell(
      <main className={styles.errorPage}>
        <div className={styles.errorContent}>
          <button
            type="button"
            className={styles.backButton+" flow-back"}
            onClick={onBack}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg>
            <span>Kembali</span>
          </button>

          <section className={styles.errorCard}>
            <div className={styles.errorIcon}>!</div>

            <span className={styles.errorEyebrow}>
              SCAN RECEIPT
            </span>

            <h1>Struk belum berhasil diproses</h1>

            <p className={styles.errorDescription}>
              {errorMessage}
            </p>

            <div className={styles.errorFile}>
              <div>
                <strong>Foto struk</strong>
                <span>{receiptFile.name}</span>
              </div>
            </div>

            <div className={styles.errorActions}>
              <button
                type="button"
                className={styles.retryButton}
                onClick={handleRetry}
              >
                Coba Lagi ↻
              </button>

              <button
                type="button"
                className={styles.replaceButton}
                onClick={onReplaceImage}
              >
                Ganti Gambar
              </button>

              <button
                type="button"
                className={styles.manualButton}
                onClick={onManualFallback}
              >
                Input Manual →
              </button>
            </div>
          </section>
        </div>
      </main>,
    );
  }

  if (!receipt) return null;

  const itemsSubtotal = receipt.items.reduce(
    (total, item) =>
      total + item.unitPrice * item.quantity,
    0,
  );

  const taxAmount = receipt.tax.value;
  const serviceChargeAmount = receipt.serviceCharge.value;
  const discountAmount = receipt.discount.value;

  const additionalTaxAmount =
    receipt.taxTreatment === "excluded"
      ? taxAmount
      : 0;

  const calculatedTotal =
    itemsSubtotal +
    additionalTaxAmount +
    serviceChargeAmount -
    discountAmount;

  const renderCharge = (
    title: string,
    key: "tax" | "serviceCharge" | "discount",
  ) => {
    const amount = receipt[key].value;

    return (
      <div className={styles.chargeCard}>
        <div className={styles.chargeCardHeader}>
          <div className={styles.chargeInfo}>
            <strong>{title}</strong>

          </div>

          <strong
            className={`${styles.chargeAmount} ${
              key === "discount" ? styles.discountAmount : ""
            }`}
          >
            {key === "discount" && amount > 0 ? "− " : ""}
            {formatRupiah(amount)}
          </strong>
        </div>

        <label className={styles.chargeInputWrap}>
          <span>Rp</span>
          <input
            type="text"
            inputMode="numeric"
            aria-label={`Nominal ${title}`}
            value={String(amount)}
            onChange={(event) => {
              const value = event.target.value.replace(/\D/g, "");

              updateReceipt({
                [key]: {
                  mode: "fixed",
                  value: value === "" ? 0 : Number(value),
                },
              });
            }}
          />
        </label>
      </div>
    );
  };

  return shell(
    <main className={styles.page}>
      {progressHeader}

      <div className={styles.content}>
        <details className={styles.sectionCard}>
          <summary>Lihat foto struk</summary>
            <div className={styles.receiptImageFrame}>
              {receiptPreview && (
                <NextImage unoptimized width={1024} height={1024}
                  src={receiptPreview}
                  alt="Foto struk"
                  className={styles.receiptImage}
                />
              )}
            </div>

            <p className={styles.fileName}>{receiptFile.name}</p>

            <button
              type="button"
              className={styles.replaceButton}
              onClick={onReplaceImage}
            >
              Ganti Gambar
            </button>
        </details>
        <section className={styles.sectionCard}>
          <div className={styles.sectionTop}>
            <div>
              <h2>Item Struk</h2>
            </div>

            <button
              type="button"
              className={styles.addItemButton}
              onClick={handleAddItem}
            >
              + Tambah Item
            </button>
          </div>

          <div className="pick-inline split-actions"><button type="button" onClick={()=>setEven(true)}>Bagi rata</button><button type="button" onClick={()=>{setEven(false);choose([])}}>Kosongkan</button></div><div className={styles.receiptItemsList}>
            {receipt.items.map((item, index) => (
              <div
                key={index}
                className={styles.receiptItemRow}
              >
                <label className={styles.formField}>
                  <span>Nama Item</span>
                  <input
                    className={styles.formControl}
                    value={item.name}
                    onChange={(event) =>
                      updateItem(index, {
                        name: event.target.value,
                      })
                    }
                    placeholder="Nama item"
                  />
                </label>

                <label className={styles.formField}>
                  <span>Harga Satuan</span>

                  <div className={styles.moneyInput}>
                    <span>Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={String(item.unitPrice)}
                      onChange={(event) => {
                        const value = event.target.value.replace(/\D/g, "");

                        updateItem(index, {
                          unitPrice: value === "" ? 0 : Number(value),
                        });
                      }}
                    />
                  </div>
                </label>

                <label className={styles.formField}>
                  <span>Jumlah</span>
                  <input
                    className={styles.formControl}
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={(event) =>
                      updateItem(index, {
                        quantity: Math.max(
                          1,
                          Number(event.target.value) || 1,
                        ),
                      })
                    }
                  />
                </label>

                <div className={styles.itemActionGroup}>
                  <div className={styles.itemSubtotal}>
                    <span>Subtotal</span>
                    <strong>
                      {formatRupiah(item.unitPrice * item.quantity)}
                    </strong>
                  </div>

                  <button
                    type="button"
                    className={styles.removeItemButton}
                    onClick={() => handleRemoveItem(index)}
                    aria-label={`Hapus ${item.name}`}
                  >
                    Hapus
                  </button>
                </div>
<div className="scan-picks"><Picker title={item.name} people={team.people} selected={picked(index)} save={v=>{choose(receipt.items.map((_,i)=>i===index?v:picked(i)));setEven(false)}}/></div>
              </div>
            ))}

            {receipt.items.length === 0 && (
              <p className={styles.emptyItems}>
                Belum ada item. Tambahkan item secara manual.
              </p>
            )}
          </div>
        </section>

        <section className={styles.sectionCard}>
          <div className={styles.sectionTop}>
            <div>
              <h2>Biaya Tambahan &amp; Diskon</h2>
            </div>
          </div>

          <div className={styles.chargeGrid}>
            {renderCharge("Pajak", "tax")}
            {renderCharge("Biaya layanan", "serviceCharge")}
            {renderCharge("Diskon", "discount")}
          </div>
        </section>

        <section className={styles.sectionCard}>
          <div className={styles.sectionTop}>
            <div>
              <h2>Ringkasan Tagihan</h2>
            </div>
          </div>

          <div className={styles.totalSummary}>
            <div className={styles.summaryRow}>
              <span>Subtotal Item</span>
              <strong>{formatRupiah(itemsSubtotal)}</strong>
            </div>

            <div className={styles.summaryRow}>
              <span>
                {receipt.taxTreatment === "included"
                  ? "Pajak (sudah termasuk subtotal)"
                  : "Pajak"}
              </span>
              <strong>{formatRupiah(taxAmount)}</strong>
            </div>

            <div className={styles.summaryRow}>
              <span>Biaya layanan</span>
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
              <strong>{formatRupiah(calculatedTotal)}</strong>
            </div>
          </div>

          {receipt.total === null ? (
            <p role="status">Total struk tidak terbaca. Cek kembali item dan biaya.</p>
          ) : calculatedTotal === receipt.total ? (
            <p role="status" className="scan-match">Total sesuai dengan struk.</p>
          ) : (
            <p role="alert" className="scan-warning">
              Total struk {formatRupiah(receipt.total)} · Selisih {formatRupiah(Math.abs(calculatedTotal - receipt.total))}. Cek lagi harga (0 atau 8), jumlah item, pajak, layanan, dan diskon.
            </p>
          )}
        </section>
        <footer className={styles.footer+" bill-action"}>
          <button
            type="button"
            className={styles.continueButton}
            onClick={handleContinue}
          >
            Lanjut
            <span aria-hidden="true">→</span>
          </button>
        </footer>
      </div>
    </main>,
  );
}

