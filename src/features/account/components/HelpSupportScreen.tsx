
"use client";

import { useState } from "react";
import AppNavigation from "@/components/layout/AppNavigation";
import styles from "./ProfileScreen.module.css";

interface HelpSupportScreenProps {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

const faqCategories = [
  {
    title: "Akun dan Profil",
    questions: [
      {
        question: "Di mana saya bisa mengatur profil dan tujuan pembayaran?",
        answer:
          "Buka halaman Profil untuk mengakses pengaturan akun dan Pengaturan Pembayaran. Di sana, kamu dapat mengelola tujuan pembayaran yang ingin digunakan saat membuat tagihan.",
      },
      {
        question: "Apa fungsi tujuan pembayaran Default?",
        answer:
          "Tujuan pembayaran Default akan dipilih secara otomatis saat inisialisasi pembuatan tagihan. Kamu tetap bisa mengganti atau mengosongkan pilihan tersebut sebelum melanjutkan.",
      },
    ],
  },
  {
    title: "Membuat dan Mengelola Tagihan",
    questions: [
      {
        question: "Bagaimana cara membuat tagihan baru?",
        answer:
          "Mulai dari halaman utama, pilih fitur pembuatan tagihan, lalu ikuti tahapan pengisian informasi tagihan, peserta, dan rincian pembayaran sampai tahap review. Periksa kembali informasi sebelum melanjutkan.",
      },
      {
        question: "Apakah saya bisa menentukan tujuan pembayaran saat membuat tagihan?",
        answer:
          "Bisa. Pada tahap review, kamu dapat memilih tujuan pembayaran yang tersimpan di Profil atau menambahkan tujuan baru. Tujuan pembayaran bersifat opsional.",
      },
      {
        question: "Apakah perubahan tagihan memengaruhi tagihan yang sudah dibagikan?",
        answer:
          "Informasi tujuan pembayaran yang dipilih saat pembuatan tagihan disimpan sebagai bagian dari tagihan tersebut. Perubahan tujuan pembayaran di Profil tidak otomatis mengubah informasi pada tagihan yang sudah dibuat.",
      },
    ],
  },
  {
    title: "Peserta dan Pembagian Tagihan",
    questions: [
      {
        question: "Bagaimana cara peserta melihat tagihan?",
        answer:
          "Peserta dapat membuka tagihan melalui tautan yang dibagikan oleh Organizer. Informasi tagihan dan rincian pembayaran dapat dilihat melalui halaman tagihan tersebut.",
      },
      {
        question: "Bagaimana peserta mengetahui jumlah yang harus dibayar?",
        answer:
          "Peserta dapat melihat rincian tagihan dan jumlah pembayaran yang menjadi tanggung jawabnya pada halaman tagihan.",
      },
    ],
  },
  {
    title: "Tujuan Pembayaran",
    questions: [
      {
        question: "Apakah saya wajib menambahkan rekening atau E-Wallet?",
        answer:
          "Tidak. Tujuan pembayaran bersifat opsional. Organizer dapat membuat tagihan tanpa menentukan rekening atau E-Wallet.",
      },
      {
        question: "Apa saja jenis tujuan pembayaran yang bisa ditambahkan?",
        answer:
          "Kamu dapat menambahkan tujuan pembayaran berupa rekening Bank atau akun E-Wallet melalui formulir yang tersedia.",
      },
      {
        question: "Jika saya mengubah atau menghapus rekening di Profil, apakah tagihan lama ikut berubah?",
        answer:
          "Tidak. Informasi tujuan pembayaran pada tagihan yang sudah dibuat menggunakan snapshot data saat tagihan dibuat. Perubahan di Profil hanya memengaruhi pilihan untuk tagihan berikutnya.",
      },
    ],
  },
  {
    title: "Konfirmasi dan Bukti Pembayaran",
    questions: [
      {
        question: "Bagaimana cara peserta mengonfirmasi pembayaran?",
        answer:
          "Peserta dapat membuka Payment Overview pada tagihan, kemudian menekan tombol Saya Sudah Bayar untuk mengirim konfirmasi pembayaran.",
      },
      {
        question: "Bagaimana jika Organizer mewajibkan bukti pembayaran?",
        answer:
          "Peserta akan diarahkan ke halaman Upload Bukti Pembayaran. Bukti harus diunggah sebelum konfirmasi dapat dikirim.",
      },
      {
        question: "Apa arti status Waiting Confirmation?",
        answer:
          "Status Waiting Confirmation berarti peserta sudah mengirim konfirmasi pembayaran dan sedang menunggu pemeriksaan dari Organizer.",
      },
      {
        question: "Bagaimana Organizer memeriksa bukti pembayaran?",
        answer:
          "Organizer dapat membuka Activity untuk melihat konfirmasi dan bukti pembayaran peserta, lalu memilih Accept atau Reject. Jika menolak, Organizer wajib memberikan alasan penolakan.",
      },
    ],
  },
  {
    title: "Riwayat dan Penghapusan Tagihan",
    questions: [
      {
        question: "Di mana saya bisa melihat tagihan yang sudah dibuat?",
        answer:
          "Kamu dapat membuka halaman Riwayat untuk melihat tagihan yang tercatat pada akunmu.",
      },
      {
        question: "Apakah tagihan Completed bisa dihapus?",
        answer:
          "Bisa. Tagihan dengan status Completed dapat dihapus secara permanen. LUNAS tidak menyediakan Archive atau Trash Bin untuk tagihan tersebut.",
      },
      {
        question: "Apakah tagihan yang sudah dihapus bisa dipulihkan?",
        answer:
          "Tidak. Penghapusan tagihan Completed bersifat permanen, termasuk file yang terkait. LUNAS akan menampilkan popup konfirmasi sebelum tagihan dihapus.",
      },
      {
        question: "Apa fungsi Delete All pada tagihan Completed?",
        answer:
          "Fitur Delete All digunakan untuk menghapus seluruh tagihan Completed. Penghapusan bersifat permanen dan memerlukan konfirmasi sebelum dijalankan.",
      },
    ],
  },
];

export default function HelpSupportScreen({
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: HelpSupportScreenProps) {
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);

  const toggleQuestion = (questionId: string) => {
    setOpenQuestion((current) =>
      current === questionId ? null : questionId
    );
  };

  return (
    <div className={styles.appShell}>
      <AppNavigation
        activeItem="profile"
        onHomeClick={onHomeClick}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.mainContent}>
        <div className={styles.pageContainer}>
          <header className={styles.pageHeader}>
            <button
              type="button"
              className={styles.textButton}
              onClick={onProfileClick}
            >
              ← Kembali ke Profil
            </button>

            <p className={styles.eyebrow}>PUSAT BANTUAN</p>
            <h1>Bantuan & Dukungan</h1>
            <p className={styles.pageDescription}>
              Temukan jawaban atas pertanyaan seputar penggunaan LUNAS.
            </p>
          </header>

          <section className={styles.section}>
            <div className={styles.sectionHeading}>
              <h2>Frequently Asked Questions</h2>
              <p>
                Pilih kategori dan buka pertanyaan untuk melihat jawabannya.
              </p>
            </div>

            <div className={styles.faqCategories}>
              {faqCategories.map((category, categoryIndex) => (
                <section
                  key={category.title}
                  className={styles.faqCategory}
                >
                  <h3 className={styles.faqCategoryTitle}>
                    {category.title}
                  </h3>

                  <div className={styles.faqList}>
                    {category.questions.map((item, questionIndex) => {
                      const questionId = `faq-${categoryIndex}-${questionIndex}`;
                      const isOpen = openQuestion === questionId;

                      return (
                        <div
                          key={questionId}
                          className={`${styles.faqItem} ${
                            isOpen ? styles.faqItemOpen : ""
                          }`}
                        >
                          <button
                            type="button"
                            className={styles.faqQuestion}
                            aria-expanded={isOpen}
                            aria-controls={`${questionId}-answer`}
                            onClick={() => toggleQuestion(questionId)}
                          >
                            <span>{item.question}</span>
                            <span
                              className={styles.faqToggle}
                              aria-hidden="true"
                            >
                              {isOpen ? "−" : "+"}
                            </span>
                          </button>

                          {isOpen && (
                            <div
                              id={`${questionId}-answer`}
                              className={styles.faqAnswer}
                            >
                              <p>{item.answer}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
