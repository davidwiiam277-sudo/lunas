"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import AppNavigation from "@/components/layout/AppNavigation";
import styles from "./BillInfoScreen.module.css";

export interface BillInfoData {
  date: string;
  billTitle: string;
  merchant: string;
  notes: string;
}

interface BillInfoScreenProps {
  onBack: () => void;
  onContinue: (data: BillInfoData) => void;
  initialData?: Partial<BillInfoData>;
  onChange: (data: BillInfoData) => void;
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

function getLocalDateString() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export default function BillInfoScreen({
  onBack,
  onContinue,
  initialData,
  onChange,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: BillInfoScreenProps) {
  const [date, setDate] = useState(
    initialData?.date || getLocalDateString()
  );
  const [billTitle, setBillTitle] = useState(
    initialData?.billTitle ?? ""
  );
  const [merchant, setMerchant] = useState(
    initialData?.merchant ?? ""
  );
  const [notes, setNotes] = useState(
    initialData?.notes ?? ""
  );

  const notifyChange = (data: BillInfoData) => {
    onChange(data);
  };

  const handleDateChange = (value: string) => {
    setDate(value);
    notifyChange({ date: value, billTitle, merchant, notes });
  };

  const handleTitleChange = (value: string) => {
    setBillTitle(value);
    notifyChange({ date, billTitle: value, merchant, notes });
  };

  const handleMerchantChange = (value: string) => {
    setMerchant(value);
    notifyChange({ date, billTitle, merchant: value, notes });
  };

  const handleNotesChange = (value: string) => {
    setNotes(value);
    notifyChange({ date, billTitle, merchant, notes: value });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!date) return;

    onContinue({
      date,
      billTitle: billTitle.trim(),
      merchant: merchant.trim(),
      notes: notes.trim(),
    });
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
              <span>Informasi Tagihan</span>
              <span className={styles.progressCount}>02 / 06</span>
            </div>

            <div
              className={styles.progressTrack}
              aria-label="Langkah 2 dari 6"
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <span
                  key={index}
                  className={
                    index < 1
                      ? styles.progressCompleted
                      : index === 1
                        ? styles.progressActive
                        : styles.progressUpcoming
                  }
                />
              ))}
            </div>
          </section>

          <section className={styles.intro}>
            <h1>Buat tagihan baru</h1>

            <p>
              Mulai dengan informasi dasar tagihanmu.
              Detail pembagian dan pembayaran akan diatur pada
              langkah berikutnya.
            </p>
          </section>

          <form
            id="bill-info-form"
            className={styles.formCard}
            onSubmit={handleSubmit}
          >
            <div className={styles.formHeading}>
              <div>
                <h2>Detail tagihan</h2>
                <p>Isi informasi yang diperlukan di bawah ini.</p>
              </div>

              <span className={styles.requiredLegend}>
                <span>*</span> Wajib diisi
              </span>
            </div>

            <div className={styles.fieldsGrid}>
              <div className={`${styles.field} ${styles.titleField}`}>
                <label htmlFor="bill-title">
                  Judul Tagihan
                  <span className={styles.optional}>Opsional</span>
                </label>

                <input
                  id="bill-title"
                  type="text"
                  value={billTitle}
                  onChange={(event) =>
                    handleTitleChange(event.target.value)
                  }
                  placeholder="Contoh: Makan bersama"
                  autoComplete="off"
                />

                <span className={styles.fieldHint}>
                  Berikan nama agar tagihan mudah dikenali.
                </span>
              </div>

              <div className={`${styles.field} ${styles.merchantField}`}>
                <label htmlFor="bill-merchant">
                  Merchant
                  <span className={styles.optional}>Opsional</span>
                </label>

                <input
                  id="bill-merchant"
                  type="text"
                  value={merchant}
                  onChange={(event) =>
                    handleMerchantChange(event.target.value)
                  }
                  placeholder="Nama restoran atau toko"
                  autoComplete="off"
                />

                <span className={styles.fieldHint}>
                  Nama tempat transaksi dilakukan.
                </span>
              </div>

              <div className={`${styles.field} ${styles.dateField}`}>
                <label htmlFor="bill-date">
                  Tanggal
                  <span className={styles.requiredMark}>*</span>
                </label>

                <div className={styles.dateInputWrap}>
                  <input
                    id="bill-date"
                    type="date"
                    value={date}
                    onChange={(event) =>
                      handleDateChange(event.target.value)
                    }
                    required
                  />
                </div>

                <span className={styles.fieldHint}>
                  Otomatis menggunakan tanggal hari ini. Kamu tetap bisa
                  mengubahnya.
                </span>
              </div>

              <div className={`${styles.field} ${styles.notesField}`}>
                <label htmlFor="bill-notes">
                  Catatan
                  <span className={styles.optional}>Opsional</span>
                </label>

                <textarea
                  id="bill-notes"
                  value={notes}
                  onChange={(event) =>
                    handleNotesChange(event.target.value)
                  }
                  placeholder="Tambahkan informasi lain jika diperlukan..."
                  rows={3}
                />

                <span className={styles.fieldHint}>
                  Catatan tambahan untuk membantu menjelaskan tagihan.
                </span>
              </div>
            </div>
          </form>

          <div className={styles.actionBar}>
            <button
              type="submit"
              form="bill-info-form"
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