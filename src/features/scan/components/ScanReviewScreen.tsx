
"use client";
import {usePeople,Team,type PeopleProps,Picker} from "@/components/People"
import type {Participant} from "@/app/bill/components/ParticipantsScreen"
import NextImage from "next/image";
import {useFileUrl} from "../useFileUrl";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import AppNavigation from "@/components/layout/AppNavigation";
import { prepareOcrImage } from "@/features/scan/lib/prepareOcrImage";
import type { DraftParsedReceipt } from "@/features/bill/lib/sharedBillStorage";
import styles from "./ScanReviewScreen.module.css";

interface ScanReviewScreenProps extends PeopleProps {initialSelections:string[][];initialTitle:string;
  receiptFile: File;
  onBack: () => void;
  onReplaceImage: () => void;
  onManualFallback: () => void;
  onContinue: (receipt: DraftParsedReceipt,people:Participant[],selected:string[][],title:string) => void;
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
    date: typeof data.date === "string" ? data.date : "",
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

export default function ScanReviewScreen({initialPeople,accountName,initialSelections,initialTitle,
  receiptFile,
  onBack,
  onReplaceImage,
  onManualFallback,
  onContinue,
  initialParsedReceipt,
  initialBillNote,
  onBillNoteChange,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
  onParsedReceipt,
}: ScanReviewScreenProps) {const team=usePeople(initialPeople,accountName);
const [title,nameBill]=useState(initialTitle)
const [choices,choose]=useState<string[][]>(initialSelections)
const ids=team.people.map(p=>p.id)
const picked=(index:number)=>ids.filter(id=>choices[index]?.includes(id))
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

  const [rawText, setRawText] = useState(
    initialParsedReceipt?.rawText ?? "",
  );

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

        if (extractedText.trim()) {
          setRawText(extractedText);
        }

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

        // DEBUG 1: Periksa data asli dari API/Gemini.
        console.log(
          "[OCR DEBUG] Raw parsedReceipt:",
          result.data.parsedReceipt,
        );

        console.log(
          "[OCR DEBUG] Raw taxTreatment:",
          result.data.parsedReceipt.taxTreatment,
        );

        const parsed = normalizeReceipt({
          ...result.data.parsedReceipt,
          rawText: extractedText,
        });

        // DEBUG 2: Periksa data setelah normalisasi.
        console.log(
          "[OCR DEBUG] Normalized receipt:",
          parsed,
        );

        console.log(
          "[OCR DEBUG] Normalized taxTreatment:",
          parsed.taxTreatment,
        );

        console.log(
          "[OCR DEBUG] Normalized taxEvidence:",
          parsed.taxEvidence,
        );

        if (cancelled) return;

        setReceipt(parsed);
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
    setRawText("");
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

    if (!receipt.merchant.trim()) {
      window.alert("Lengkapi nama merchant terlebih dahulu.");
      return;
    }

    // DEBUG 3: Pastikan status pajak tetap ada saat diteruskan.
    console.log(
      "[OCR DEBUG] Receipt before continue:",
      {
        taxTreatment: receipt.taxTreatment,
        taxEvidence: receipt.taxEvidence,
        subtotal: receipt.subtotal,
        total: receipt.total,
      },
    );

    if(!team.valid())return
if(validItems.length!==receipt.items.length)return window.alert("Lengkapi atau hapus item kosong.")
const selections=receipt.items.map((_,i)=>picked(i))
if(selections.some(v=>!v.length))return window.alert("Pilih peserta untuk setiap item.")
if(ids.some(id=>!selections.some(x=>x.includes(id))))return window.alert("Ada peserta yang belum mendapat item.")
onContinue({ ...receipt, items: validItems },team.people,selections,title);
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

      <section className={styles.progressSection+" flow-progress"}>
        <div className={styles.progressHeading}>
          <h2>Peserta dan item</h2>
          <span>02 / 04</span>
        </div>

        <div
          className={styles.progressTrack}
          aria-label="Tahap 2 dari 4"
        >
          <span className={styles.completed} />
          <span className={styles.active} />
          <span />
          <span />
        </div>
      </section>
<div className="scan-team"><label>Nama tagihan<input value={title} onChange={e=>nameBill(e.target.value)} placeholder="Otomatis dari nama tempat" maxLength={60}/></label><Team team={team}/>{processingStatus==="processing"&&<p role="status">Membaca struk… Isi peserta sambil menunggu.</p>}</div>
    </div>
  );

  if (processingStatus === "processing") {
    return shell(
      <main className={styles.page}>
        {progressHeader}

        <div className={styles.processingCard}>
          {receiptPreview && (
            <NextImage unoptimized width={1024} height={1024}
              src={receiptPreview}
              alt="Preview struk"
              className={styles.processingImage}
            />
          )}

          <div className={styles.processingIndicator}>
            <span className={styles.spinner} />
          </div>

          <span className={styles.eyebrow}>SCAN RECEIPT</span>

          <h1>Membaca dan mengenali struk kamu...</h1>

          <p>
            LUNAS sedang membaca teks struk dan mengubahnya
            menjadi data item secara otomatis.
          </p>

          <div className={styles.processingTrack}>
            <span />
          </div>

          <small>Mohon tunggu sebentar</small>

          <button
            type="button"
            className={styles.cancelButton}
            onClick={onBack}
          >
            Batalkan
          </button>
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

            {rawText && (
              <details className={styles.errorOcrDetails}>
                <summary>
                  Lihat teks OCR yang berhasil dibaca
                </summary>
                <pre>{rawText}</pre>
              </details>
            )}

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

  const renderField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    options?: {
      type?: string;
      placeholder?: string;
    },
  ) => (
    <label className={styles.formField}>
      <span>{label}</span>
      <input
        className={styles.formControl}
        type={options?.type ?? "text"}
        value={value}
        placeholder={options?.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );

  const renderCharge = (
    title: string,
    description: string,
    key: "tax" | "serviceCharge" | "discount",
  ) => {
    const amount = receipt[key].value;

    return (
      <div className={styles.chargeCard}>
        <div className={styles.chargeCardHeader}>
          <div className={styles.chargeInfo}>
            <strong>{title}</strong>
            <span>{description}</span>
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
        <section className={styles.heading}>
          <span className={styles.eyebrow}>
            RINCIAN STRUK
          </span>

          <h1>Cek dan bagi item</h1>

          <p>
            LUNAS sudah mengenali informasi dari struk.
            Periksa dan koreksi data berikut sebelum
            melanjutkan.
          </p>
        </section>

        <div className={styles.reviewLayout}>
          <section className={styles.sectionCard}>
            <h2>Foto Struk</h2>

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
          </section>

          <section className={styles.sectionCard}>
            <h2>Informasi Tagihan</h2>

            <div className={styles.informationFields}>
              {renderField(
                "Nama Merchant",
                receipt.merchant,
                (value) => updateReceipt({ merchant: value }),
                { placeholder: "Nama merchant" },
              )}

              {renderField(
                "Tanggal Transaksi",
                receipt.date,
                (value) => updateReceipt({ date: value }),
                { type: "date" },
              )}

              <label className={styles.formField}>
                <span>Catatan Tagihan (Opsional)</span>
                <textarea
                  className={`${styles.formControl} ${styles.notesField}`}
                  value={initialBillNote ?? ""}
                  onChange={(event) =>
                    onBillNoteChange(event.target.value)
                  }
                  placeholder="Tambahkan catatan untuk peserta"
                />
              </label>

              <div className={styles.formField}>
                <span>Catatan Dari AI</span>
                <div className={styles.aiNotesDisplay}>
                  {receipt.aiNotes.trim() ? (
                    receipt.aiNotes
                  ) : (
                    <span className={styles.aiNotesEmpty}>
                      Tidak ada catatan dari AI.
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className={styles.sectionCard}>
          <div className={styles.sectionTop}>
            <div>
              <h2>Item Struk</h2>
              <p>
                Periksa nama, harga satuan, dan kuantitas.
              </p>
            </div>

            <button
              type="button"
              className={styles.addItemButton}
              onClick={handleAddItem}
            >
              + Tambah Item
            </button>
          </div>

          <div className="pick-inline"><button type="button" onClick={()=>choose(receipt.items.map(()=>ids))}>Bagi rata semua</button><button type="button" onClick={()=>choose([])}>Kosongkan</button></div><div className={styles.receiptItemsList}>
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
<div className="scan-picks"><Picker title={item.name} people={team.people} selected={picked(index)} save={v=>choose(receipt.items.map((_,i)=>i===index?v:picked(i)))}/></div>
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
              <p>
                Periksa nominal biaya dan potongan yang tertera pada struk.
              </p>
            </div>
          </div>

          <div className={styles.chargeGrid}>
            {renderCharge(
              "Pajak",
              "Nominal pajak berdasarkan struk",
              "tax",
            )}
            {renderCharge(
              "Service Charge",
              "Biaya layanan",
              "serviceCharge",
            )}
            {renderCharge("Diskon", "Potongan harga", "discount")}
          </div>

          <p className={styles.chargeHint}>
            Semua biaya menggunakan nominal yang terbaca dari struk.
            Kamu tetap bisa mengoreksi nilainya sebelum melanjutkan.
          </p>
        </section>

        <section className={styles.sectionCard}>
          <div className={styles.sectionTop}>
            <div>
              <h2>Ringkasan Tagihan</h2>
              <p>
                Perhitungan berdasarkan item dan nominal biaya yang sudah diperiksa.
              </p>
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
              <strong>{formatRupiah(calculatedTotal)}</strong>
            </div>
          </div>

          {receipt.taxEvidence && (
            <p className={styles.sectionDescription}>
              Catatan pajak: {receipt.taxEvidence}
            </p>
          )}

          <div className={styles.ocrReference}>
            <strong>Referensi hasil pembacaan struk</strong>

            <div>
              <span>Total pada struk</span>
              <strong>
                {receipt.total === null
                  ? "Tidak terbaca"
                  : formatRupiah(receipt.total)}
              </strong>
            </div>
          </div>

          <p className={styles.sectionDescription}>
            Total tagihan di atas dihitung ulang dari item, pajak,
            service charge, dan diskon. Referensi struk ditampilkan
            untuk membantu memeriksa kesesuaian hasil OCR.
          </p>
        </section>

        <details
          className={`${styles.sectionCard} ${styles.ocrText}`}
        >
          <summary>Lihat teks OCR asli</summary>
          <pre>{rawText || receipt.rawText}</pre>
        </details>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.continueButton}
            onClick={handleContinue}
          >
            Cek pembagian
            <span aria-hidden="true">→</span>
          </button>
        </footer>
      </div>
    </main>,
  );
}

