
"use client";
import {useRouter} from "next/navigation";

import { useState } from "react";
import {
  getSharedBillDisplayName,
} from "../lib/sharedBillStorage";
import type { SharedBillPayload } from "../lib/sharedBillStorage";
import styles from "./ParticipantIdentityScreen.module.css";

interface ParticipantIdentityScreenProps {
  shareId: string;
  bill: SharedBillPayload;
}

export default function ParticipantIdentityScreen({
  shareId,
  bill,
}: ParticipantIdentityScreenProps) {
  const router=useRouter();
  const [selectedParticipantId, setSelectedParticipantId] =
    useState("");

  const organizer = bill.participants.find(
    (participant) => participant.isOrganizer
  );

  const billDisplayName =
  getSharedBillDisplayName(bill.billInfo)?.trim() ||
  "Tagihan Bersama";

  const merchantName = bill.billInfo.merchant?.trim();
  const billDate = bill.billInfo.date?.trim();
  const billNotes = bill.billInfo.notes?.trim();

  const handleContinue = () => {
    if (!selectedParticipantId) return;

    try {
      sessionStorage.setItem(
        `lunas:selected-participant:${shareId}`,
        selectedParticipantId
      );

      router.push(`/bill/${shareId}/payment`);
    } catch (error) {
      console.error("Failed to save participant selection:", error);
      window.alert("Pilihan peserta gagal disimpan. Silakan coba kembali.");
    }
  };

  return (
    <main className={styles.page+" lb-page"}>
      <div className={styles.container+" lb-container"}>
        <header className={styles.header+" lb-header"}>
          <div className={styles.logo}>
            <span className={styles.logoMark}>L</span>
            <span>LUNAS</span>
          </div>
          <span className={styles.headerLabel}>Split Bill</span>
        </header>

        <section className={styles.content+" lb-content"}>
          <div className={styles.intro}>
            <span className={styles.eyebrow}>TAGIHAN BERSAMA</span>
            <h1>Pilih nama kamu</h1>
            <p>
              Lihat bagianmu dan cara membayar.
            </p>
          </div>

          <section className={styles.billCard+" lb-billCard"}>
            <div className={styles.billCardHeader}>
              <span className={styles.sectionLabel}>TAGIHAN</span>
              <span className={styles.statusBadge}>{bill.status==="Completed"?"Selesai":"Aktif"}</span>
            </div>

          <h2>{billDisplayName}</h2>

          {(merchantName || billDate) && (
            <div className={styles.billDetails}>
              {merchantName && (
                <div className={styles.detailRow}>
                  <span>Merchant</span>
                  <strong>{merchantName}</strong>
                </div>
              )}

              {billDate && (
                <div className={styles.detailRow}>
                  <span>Tanggal</span>
                  <strong>{billDate}</strong>
                </div>
              )}
            </div>
          )}

          {billNotes && (
            <div className={styles.notes}>
              <span>Catatan</span>
              <p>{billNotes}</p>
            </div>
          )}

            {organizer && (
              <div className={styles.organizer}>
                <div className={styles.organizerAvatar}>
                  {organizer.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <span>Dibuat oleh</span>
                  <strong>{organizer.name}</strong>
                </div>
                <span className={styles.organizerRole}>Organizer</span>
              </div>
            )}
          </section>

          <section className={styles.participantSection+" lb-participantSection"}>
            <div className={styles.participantHeading}>
              <div>
                <h2>Pilih nama lu</h2>
                <p>Pastikan lu memilih identitas yang benar.</p>
              </div>
              <span className={styles.participantCount}>
                {bill.participants.length} peserta
              </span>
            </div>

            <div className={styles.participantList+" lb-participantList"}>
              {bill.participants.map((participant) => {
                const isSelected =
                  selectedParticipantId === participant.id;

                return (
                  <button
                    key={participant.id}
                    type="button"
                    className={`${styles.participantOption} lb-participantOption ${
                      isSelected ? styles.selected : ""
                    }`}
                    onClick={() => {
                      setSelectedParticipantId(participant.id);
                    }}
                    aria-pressed={isSelected}
                  >
                    <span className={styles.participantAvatar}>
                      {participant.name.charAt(0).toUpperCase()}
                    </span>

                    <span className={styles.participantName}>
                      {participant.name}
                      {participant.isOrganizer && (
                        <span className={styles.organizerTag}>
                          Organizer
                        </span>
                      )}
                    </span>

                    <span
                      className={`${styles.radio} ${
                        isSelected ? styles.radioSelected : ""
                      }`}
                    >
                      {isSelected && (
                        <span className={styles.radioDot} />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <button
            type="button"
            className={styles.continueButton}
            disabled={!selectedParticipantId}
            onClick={handleContinue}
          >
            Lanjut
            <span aria-hidden="true">→</span>
          </button>

          <p className={styles.footerNote}>
            Dengan melanjutkan, lu mengonfirmasi bahwa nama
            yang dipilih merupakan identitas lu.
          </p>
        </section>

        <footer className={styles.footer}>
          <span>Powered by LUNAS</span>
        </footer>
      </div>
    </main>
  );
}
