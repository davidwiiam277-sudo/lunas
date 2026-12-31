
"use client";
import {useRouter} from "next/navigation";
import Link from "next/link";

import { useState } from "react";

import type { SharedBillPayload } from "../../../features/bill/lib/sharedBillStorage";

import { getSharedBillDisplayName } from "@/features/bill/lib/sharedBillStorage";

import styles from "./ParticipantIdentityScreen.module.css";

interface ParticipantIdentityScreenProps {
  shareId: string;
  bill: SharedBillPayload;
}

function formatDate(value: string): string {
  if (!value) return "-";

  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) return value;

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

export default function ParticipantIdentityScreen({
  shareId,
  bill,
}: ParticipantIdentityScreenProps) {
  const router=useRouter();
  const [selectedParticipantId, setSelectedParticipantId] =
    useState("");

  const [error, setError] = useState("");

  const organizer = bill.participants.find(
    (participant) => participant.isOrganizer
  );

  const billDisplayName =
  getSharedBillDisplayName(bill.billInfo)?.trim() ||
  "Tagihan Bersama";

  const merchantName = bill.billInfo.merchant?.trim();
  const billDate = bill.billInfo.date?.trim();
  const billNotes = bill.billInfo.notes?.trim();

  const selectableParticipants = bill.participants.filter(
    (participant) => !participant.isOrganizer
  );

  const handleSelectParticipant = (participantId: string) => {
    const participant = bill.participants.find(
      (item) => item.id === participantId
    );

    if (!participant || participant.isOrganizer) return;

    setSelectedParticipantId(participantId);
    setError("");
  };

  const handleContinue = () => {
    if (!selectedParticipantId) {
      setError("Pilih nama kamu terlebih dahulu.");
      return;
    }

    const selectedParticipant = bill.participants.find(
      (participant) => participant.id === selectedParticipantId
    );

    if (!selectedParticipant || selectedParticipant.isOrganizer) {
      setError("Organizer tidak dapat dipilih sebagai peserta pembayaran.");
      return;
    }

    try {
      sessionStorage.setItem(
        `lunas:selected-participant:${shareId}`,
        selectedParticipantId
      );

      router.push(`/bill/${shareId}/payment`);
    } catch {
      setError("Identitas gagal disimpan. Silakan coba kembali.");
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <Link href="/" className={styles.brand}>
            <span className={styles.brandMark}>L</span>
            <span>LUNAS</span>
          </Link>

          <span className={styles.headerLabel}>Tagihan Bersama</span>
        </header>

        <section className={styles.content}>
          <div className={styles.intro}>
            <span className={styles.eyebrow}>KONFIRMASI IDENTITAS</span>

            <h1>
              Kamu siapa di
              <br />
              tagihan ini?
            </h1>

            <p>
              Pilih nama kamu agar LUNAS bisa menampilkan
              bagian tagihan yang harus kamu bayar.
            </p>
          </div>

          <section className={styles.billCard}>
            <div className={styles.billCardHeader}>
              <div className={styles.billIcon}>
                <span aria-hidden="true">▤</span>
              </div>

              <div className={styles.billLabel}>
                <span>TAGIHAN</span>
                <strong>Informasi Tagihan</strong>
              </div>
            </div>

            <div className={styles.billDetails}>
              <h2>{billDisplayName}</h2>

              {merchantName && (
                <p className={styles.merchant}>
                  {merchantName}
                </p>
              )}

              {billDate && (
                <div className={styles.billMeta}>
                  <span aria-hidden="true">◷</span>
                  <span>{formatDate(billDate)}</span>
                </div>
              )}

              {billNotes && (
                <div className={styles.notes}>
                  {billNotes}
                </div>
              )}
            </div>
          </section>

          <section className={styles.organizerCard}>
            <div className={styles.organizerAvatar}>
              {organizer?.name?.charAt(0).toUpperCase() || "O"}
            </div>

            <div className={styles.organizerInfo}>
              <span>Dibuat oleh Organizer</span>
              <strong>{organizer?.name || "Organizer"}</strong>
            </div>

            <span className={styles.organizerBadge}>Organizer</span>
          </section>

          <section className={styles.participantSection}>
            <div className={styles.sectionHeading}>
              <div>
                <h2>Pilih nama kamu</h2>
                <p>Pastikan kamu memilih nama yang benar.</p>
              </div>

              <span className={styles.participantCount}>
                {selectableParticipants.length} peserta
              </span>
            </div>

            <div className={styles.participantList}>
              {bill.participants.map((participant) => {
                const isOrganizer = participant.isOrganizer;
                const isSelected =
                  selectedParticipantId === participant.id;

                return (
                  <button
                    key={participant.id}
                    type="button"
                    className={`${styles.participantOption} ${
                      isSelected ? styles.selected : ""
                    }`}
                    onClick={() =>
                      handleSelectParticipant(participant.id)
                    }
                    disabled={isOrganizer}
                    aria-pressed={isSelected}
                    aria-label={
                      isOrganizer
                        ? `${participant.name}, Organizer, sudah dibayar`
                        : participant.name
                    }
                  >
                    <span className={styles.participantAvatar}>
                      {participant.name.charAt(0).toUpperCase()}
                    </span>

                    <span className={styles.participantName}>
                      {participant.name}
                    </span>

                    {isOrganizer ? (
                      <>
                        <span className={styles.smallOrganizerBadge}>
                          Organizer
                        </span>
                        <span className={styles.selectionIndicator}>
                          Paid
                        </span>
                      </>
                    ) : (
                      <span className={styles.selectionIndicator}>
                        {isSelected ? "✓" : ""}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {error && (
              <p className={styles.errorMessage} role="alert">
                {error}
              </p>
            )}
          </section>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.continueButton}
              onClick={handleContinue}
              disabled={!selectedParticipantId}
            >
              Lanjut
              <span aria-hidden="true">→</span>
            </button>

            <p>
              Dengan melanjutkan, kamu mengonfirmasi identitas yang dipilih.
            </p>
          </div>
        </section>

        <footer className={styles.pageFooter}>
          Powered by <strong>LUNAS</strong>
        </footer>
      </div>
    </main>
  );
}
