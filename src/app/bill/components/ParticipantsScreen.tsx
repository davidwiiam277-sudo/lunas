
"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import AppNavigation from "@/components/layout/AppNavigation";
import styles from "./ParticipantsScreen.module.css";

export interface Participant {
  id: string;
  name: string;
  isOrganizer: boolean;
}

interface ParticipantsScreenProps {
  initialOrganizerName: string;
  initialParticipants: Participant[];
  isGuest: boolean;
  onBack: () => void;
  onContinue: (participants: Participant[]) => void;
  onParticipantsChange: (participants: Participant[]) => void;
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

export default function ParticipantsScreen({
  initialOrganizerName,
  initialParticipants,
  isGuest,
  onBack,
  onContinue,
  onParticipantsChange,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: ParticipantsScreenProps) {
  const [participants, setParticipants] = useState<Participant[]>(() => {
    if (initialParticipants.length > 0) {
      return initialParticipants;
    }

    const name = initialOrganizerName.trim();

    return name
      ? [
          {
            id: crypto.randomUUID(),
            name,
            isOrganizer: true,
          },
        ]
      : [];
  });

  useEffect(() => {
    onParticipantsChange(participants);
  }, [participants, onParticipantsChange]);

  const [hasStarted, setHasStarted] = useState(
    initialParticipants.length > 0 ||
      Boolean(initialOrganizerName.trim())
  );

  const [organizerName, setOrganizerName] = useState("");
  const [newParticipantName, setNewParticipantName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [nameError, setNameError] = useState("");
  const [editError, setEditError] = useState("");
  const hasMinimumParticipants = participants.length >= 2;

  const newParticipantInputRef = useRef<HTMLInputElement>(null);

  const isDuplicateName = (name: string, excludeId?: string) => {
    const normalizedName = name.trim().toLowerCase();

    return participants.some(
      (participant) =>
        participant.id !== excludeId &&
        participant.name.trim().toLowerCase() === normalizedName
    );
  };

  const handleAddOrganizer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const name = organizerName.trim();

    if (!name) return;

    if (isDuplicateName(name)) {
      setNameError("Nama ini sudah digunakan peserta lain.");
      return;
    }

    setParticipants((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        name,
        isOrganizer: true,
      },
    ]);

    setOrganizerName("");
    setNameError("");
    setHasStarted(true);
  };

  const handleAddParticipant = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const name = newParticipantName.trim();

    if (!name) return;

    if (isDuplicateName(name)) {
      setNameError("Nama ini sudah digunakan. Gunakan nama lain.");
      return;
    }

    setParticipants((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        name,
        isOrganizer: false,
      },
    ]);

    setNewParticipantName("");
    setNameError("");
    newParticipantInputRef.current?.focus();
  };

  const handleStartEdit = (participant: Participant) => {
    setEditingId(participant.id);
    setEditingName(participant.name);
    setEditError("");
  };

  const handleSaveEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const name = editingName.trim();

    if (!name || !editingId) return;

    if (isDuplicateName(name, editingId)) {
      setEditError("Nama ini sudah digunakan peserta lain.");
      return;
    }

    setParticipants((current) =>
      current.map((participant) =>
        participant.id === editingId
          ? { ...participant, name }
          : participant
      )
    );

    setEditingId(null);
    setEditingName("");
    setEditError("");
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingName("");
    setEditError("");
  };

  const handleDelete = (participantId: string) => {
    setParticipants((current) =>
      current.filter((participant) => participant.id !== participantId)
    );

    if (editingId === participantId) {
      handleCancelEdit();
    }
  };

  const handleContinue = () => {
    if (!hasMinimumParticipants) return;
    onContinue(participants);
  };

  const isOrganizerSetup = !hasStarted && isGuest;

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
              <span>Peserta</span>
              <span className={styles.progressCount}>03 / 06</span>
            </div>

            <div
              className={styles.progressTrack}
              aria-label="Langkah 3 dari 6"
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <span
                  key={index}
                  className={
                    index < 2
                      ? styles.progressCompleted
                      : index === 2
                        ? styles.progressActive
                        : styles.progressUpcoming
                  }
                />
              ))}
            </div>
          </section>

          <section className={styles.intro+" flow-intro"}>
            <h1>Siapa saja yang ikut?</h1>

            <p>
              Tambahkan semua orang yang ikut dalam tagihan ini.
              Kamu bisa mengatur pembagian masing-masing di langkah
              berikutnya.
            </p>
          </section>

          <section className={styles.formCard+" flow-card"}>
            {isOrganizerSetup ? (
              <form
                id="organizer-form"
                className={styles.organizerForm}
                onSubmit={handleAddOrganizer}
              >
                <div className={styles.formHeading}>
                  <div>
                    <h2>Mulai dengan nama kamu</h2>
                    <p>
                      Sebagai pembuat tagihan, nama kamu akan menjadi
                      peserta pertama.
                    </p>
                  </div>
                </div>

                <div className={styles.addParticipantForm}>
                  <div className={styles.field}>
                    <label htmlFor="organizer-name">
                      Nama Organizer
                      <span className={styles.requiredMark}>*</span>
                    </label>

                    <input
                      id="organizer-name"
                      type="text"
                      value={organizerName}
                      onChange={(event) => {
                        setOrganizerName(event.target.value);
                        setNameError("");
                      }}
                      placeholder="Masukkan nama kamu"
                      autoComplete="name"
                    />

                    {nameError && (
                      <p className={styles.errorText}>{nameError}</p>
                    )}
                  </div>
                </div>

                <p className={styles.saveStatus}>
                  Nama kamu akan ditambahkan sebagai Organizer.
                </p>
              </form>
            ) : (
              <>
                <div className={styles.formHeading}>
                  <div>
                    <h2>Daftar peserta</h2>
                    <p>
                      Tambahkan dan kelola orang yang ikut dalam
                      tagihan ini.
                    </p>
                  </div>

                  <span className={styles.participantCount}>
                    {participants.length} orang
                  </span>
                </div>

                <form
                  className={styles.addParticipantForm}
                  onSubmit={handleAddParticipant}
                >
                  <div className={styles.field}>
                    <label htmlFor="new-participant">
                      Tambah Peserta
                    </label>

                    <input
                      ref={newParticipantInputRef}
                      id="new-participant"
                      type="text"
                      value={newParticipantName}
                      onChange={(event) => {
                        setNewParticipantName(event.target.value);
                        setNameError("");
                      }}
                      placeholder="Masukkan nama peserta"
                      autoComplete="off"
                    />

                    {nameError && (
                      <p className={styles.errorText}>{nameError}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className={styles.addButton}
                    disabled={!newParticipantName.trim()}
                  >
                    <span aria-hidden="true">+</span>
                    <span>Tambah</span>
                  </button>
                </form>

                <div className={styles.listDivider} />

                {participants.length > 0 ? (
                  <div className={styles.participantList}>
                    {participants.map((participant, index) => {
                      const isEditing = editingId === participant.id;

                      return (
                        <article
                          key={participant.id}
                          className={styles.participantRow}
                        >
                          <div className={styles.participantIdentity}>
                            <div className={styles.avatar}>
                              {participant.name.charAt(0).toUpperCase()}
                            </div>

                            <div className={styles.participantInfo}>
                              {isEditing ? (
                                <form
                                  className={styles.editForm}
                                  onSubmit={handleSaveEdit}
                                >
                                  <div className={styles.field}>
                                    <label htmlFor={`edit-${participant.id}`}>
                                      Nama Peserta
                                    </label>

                                    <input
                                      id={`edit-${participant.id}`}
                                      type="text"
                                      value={editingName}
                                      onChange={(event) => {
                                        setEditingName(event.target.value);
                                        setEditError("");
                                      }}
                                      autoFocus
                                    />

                                    {editError && (
                                      <p className={styles.errorText}>
                                        {editError}
                                      </p>
                                    )}
                                  </div>

                                  <div className={styles.editFormActions}>
                                    <button
                                      type="submit"
                                      className={styles.saveButton}
                                      disabled={!editingName.trim()}
                                    >
                                      Simpan
                                    </button>

                                    <button
                                      type="button"
                                      className={styles.cancelButton}
                                      onClick={handleCancelEdit}
                                    >
                                      Batal
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <>
                                  <h3>{participant.name}</h3>

                                  <div className={styles.participantMeta}>
                                    <span>
                                      {participant.isOrganizer
                                        ? "Organizer"
                                        : `Peserta ${index + 1}`}
                                    </span>

                                    {participant.isOrganizer && (
                                      <span className={styles.organizerBadge}>
                                        Pembuat Tagihan
                                      </span>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {!isEditing && (
                            <div className={styles.participantActions}>
                              <button
                                type="button"
                                className={styles.editButton}
                                onClick={() => handleStartEdit(participant)}
                              >
                                Edit
                              </button>

                              <button
                                type="button"
                                className={styles.deleteButton}
                                onClick={() => handleDelete(participant.id)}
                              >
                                Hapus
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.emptyState}>
                    <div className={styles.emptyIcon}>＋</div>
                    <h3>Belum ada peserta</h3>
                    <p>
                      Tambahkan peserta menggunakan kolom di atas
                      untuk melanjutkan.
                    </p>
                  </div>
                )}

                <p className={styles.saveStatus}>
                  {participants.length < 2
                    ? "Minimal 2 orang diperlukan untuk melanjutkan."
                    : "Setiap peserta harus memiliki nama yang berbeda."}
                </p>
              </>
            )}
          </section>

          <div className={styles.actionBar}>
            {isOrganizerSetup ? (
              <button
                type="submit"
                form="organizer-form"
                className={styles.continueButton}
                disabled={!organizerName.trim()}
              >
                <span>Lanjutkan</span>
                <span aria-hidden="true">→</span>
              </button>
            ) : (
              <button
                type="button"
                className={styles.continueButton}
                onClick={handleContinue}
                disabled={!hasMinimumParticipants}
              >
                <span>Lanjut</span>
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

