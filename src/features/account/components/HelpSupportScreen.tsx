"use client";
import AppNavigation from "@/components/layout/AppNavigation";
import { ProfileHeading } from "@/components/layout/Surface";
import s from "./ProfileScreen.module.css";

const topics = [
  [
    "Tagihan",
    [
      [
        "Bagaimana cara membagi tagihan?",
        "Pilih Input Manual atau Scan Struk di Beranda. Tambahkan peserta, bagi item, lalu cek total sebelum membagikan tautan.",
      ],
      [
        "Di mana rincian tagihan?",
        "Buka Riwayat → Tagihan dan pilih judulnya. Peserta bisa membuka tautan dan memilih nama mereka.",
      ],
      [
        "Bisakah tagihan dihapus?",
        "Di Riwayat → Tagihan, ketuk Pilih. Hanya draft dan tagihan lunas yang bisa dihapus. Penghapusan bersifat permanen.",
      ],
    ],
  ],
  [
    "Pembayaran",
    [
      [
        "Bagaimana cara konfirmasi transfer?",
        "Buka tautan tagihan, pilih namamu, lalu pilih Saya Sudah Bayar. Unggah bukti jika diminta.",
      ],
      [
        "Kenapa masih menunggu konfirmasi?",
        "Pembuat tagihan perlu memeriksa transfer di Aktivitas → Pembayaran sebelum menandainya lunas.",
      ],
      [
        "Wajib menambahkan rekening?",
        "Tidak. Untuk menyimpan rekening atau e-wallet, buka Profil → Pengaturan Pembayaran. Pilihan utama akan terisi otomatis dan bisa diganti saat membuat tagihan.",
      ],
      [
        "Rekening berubah, bagaimana dengan tagihan lama?",
        "Tagihan yang sudah dibagikan tetap memakai informasi pembayaran sebelumnya.",
      ],
    ],
  ],
  [
    "Grup",
    [
      [
        "Bagaimana cara bergabung?",
        "Buka tautan undangan, login dan pilih nama, lalu kirim permintaan. Pemilik grup perlu menyetujuinya.",
      ],
      [
        "Bagaimana cara melunasi saldo?",
        "Setelah pemilik memulai pelunasan, cek Aktivitas → Pembayaran. Pengirim menandai transfer, lalu penerima mengonfirmasi dana masuk.",
      ],
    ],
  ],
  [
    "Akun & aplikasi",
    [
      [
        "Kapan perlu login?",
        "Gunakan Google atau email untuk Scan Struk dan Shared Expenses. Input Manual bisa dipakai sebagai tamu.",
      ],
      [
        "Bagaimana cara memasang LUNAS?",
        "Pilih Instal Aplikasi LUNAS di Profil jika tersedia. Di Safari iPhone, pilih Bagikan lalu Tambahkan ke Layar Utama.",
      ],
      [
        "Bagaimana mengatur notifikasi?",
        "Gunakan sakelar di Profil. Jika notifikasi diblokir, izinkan dulu di pengaturan browser.",
      ],
    ],
  ],
] as const;
type Props = {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
};
export default function HelpSupportScreen(nav: Props) {
  return (
    <div className={s.appShell}>
      <AppNavigation activeItem="profile" {...nav} />
      <main className="lunas-surface">
        <ProfileHeading back={nav.onProfileClick} title="Pusat bantuan" />
        <div className={s.topics}>
          {topics.map(([title, questions], i) => (
            <details key={title} name="topic">
              <summary>
                <svg
                  aria-hidden="true"
                  className="topic-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                >
                  <path
                    d={
                      [
                        "M5 22V3h14v19l-4-3-3 3-3-3z M9 8h6M9 12h6",
                        "M2 5h20v14H2zM2 10h20M6 15h4",
                        "M3 21v-2a6 6 0 0 1 12 0v2M9 11a4 4 0 1 1 .01 0M16 4q7 4 0 7M17 14q5 0 5 7",
                        "M6 2h12v20H6zM10 18h4",
                      ][i]
                    }
                  />
                </svg>
                {title}
              </summary>
              {questions.map(([question, answer]) => (
                <details key={question} name={title}>
                  <summary>{question}</summary>
                  <p>{answer}</p>
                </details>
              ))}
            </details>
          ))}
        </div>
      </main>
    </div>
  );
}
