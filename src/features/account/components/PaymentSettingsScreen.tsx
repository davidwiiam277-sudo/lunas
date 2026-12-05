"use client";

import { useEffect, useState } from "react";
import AppNavigation from "@/components/layout/AppNavigation";

import {
  deleteAccountPaymentDestination,
  getAccountPaymentDestinations,
  saveAccountPaymentDestination,
  setDefaultPaymentDestination,
} from "@/features/bill/lib/sharedBillStorage";

import type {
  PaymentDestination,
  PaymentDestinationType,
  StructuredPaymentDestination,
} from "@/features/bill/lib/sharedBillStorage";

import styles from "./PaymentSettingsScreen.module.css";

interface PaymentSettingsScreenProps {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

type FormMode = "add" | "edit";

interface DestinationForm {
  type: PaymentDestinationType;
  provider: string;
  customProvider: string;
  accountNumber: string;
  accountHolderName: string;
}

const BANK_PROVIDERS = [
  "BCA",
  "Bank Mandiri",
  "BNI",
  "BRI",
  "BSI",
  "BTN",
  "CIMB Niaga",
  "Danamon",
  "PermataBank",
  "Maybank",
  "OCBC",
  "Panin Bank",
  "Bank Mega",
  "Bank Jago",
  "SeaBank",
  "Bank Neo Commerce",
  "Allo Bank",
  "Lainnya",
];

const EWALLET_PROVIDERS = [
  "GoPay",
  "OVO",
  "DANA",
  "ShopeePay",
  "LinkAja",
  "i.Saku",
  "Doku",
  "Lainnya",
];

const EMPTY_FORM: DestinationForm = {
  type: "Bank",
  provider: "",
  customProvider: "",
  accountNumber: "",
  accountHolderName: "",
};

function isStructured(
  destination: PaymentDestination
): destination is StructuredPaymentDestination {
  return "type" in destination;
}

function getProviderName(form: DestinationForm): string {
  return form.provider === "Lainnya"
    ? form.customProvider.trim()
    : form.provider;
}

export default function PaymentSettingsScreen({
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: PaymentSettingsScreenProps) {
  const [destinations, setDestinations] = useState<
    PaymentDestination[]
  >([]);

  const [formMode, setFormMode] = useState<FormMode>("add");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<DestinationForm>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [deleteTarget, setDeleteTarget] =
    useState<PaymentDestination | null>(null);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    Promise.resolve().then(() => {
      setDestinations(getAccountPaymentDestinations());
    });
  }, []);

  const refreshDestinations = () => {
    setDestinations(getAccountPaymentDestinations());
  };

  const openAddForm = () => {
    setFormMode("add");
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setActionError("");
    setIsFormOpen(true);
  };

  const openEditForm = (destination: PaymentDestination) => {
    setFormMode("edit");
    setEditingId(destination.id);
    setFormError("");
    setActionError("");

    if (isStructured(destination)) {
      setForm({
        type: destination.type,
        provider: destination.provider,
        customProvider: "",
        accountNumber: destination.accountNumber,
        accountHolderName: destination.accountHolderName,
      });
    } else {
      // Data legacy tidak ditebak atau dipisahkan otomatis.
      // Pengguna harus melengkapi ulang seluruh field terstruktur.
      setForm(EMPTY_FORM);
    }

    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError("");
  };

  const handleSave = () => {
    const providerName = getProviderName(form);

    if (!providerName) {
      setFormError("Pilih atau masukkan nama bank/provider.");
      return;
    }

    if (!form.accountNumber.trim()) {
      setFormError("Nomor rekening/akun wajib diisi.");
      return;
    }

    if (!form.accountHolderName.trim()) {
      setFormError("Nama pemilik rekening/akun wajib diisi.");
      return;
    }

    const existingDestination = editingId
      ? destinations.find((item) => item.id === editingId)
      : undefined;

    const destination: StructuredPaymentDestination = {
      id: editingId ?? crypto.randomUUID(),
      type: form.type,
      provider: providerName,
      accountNumber: form.accountNumber.trim(),
      accountHolderName: form.accountHolderName.trim(),
      isDefault:
        existingDestination && isStructured(existingDestination)
          ? existingDestination.isDefault
          : false,
    };

    const saved = saveAccountPaymentDestination(destination);

    if (!saved) {
      setFormError(
        "Data gagal disimpan. Periksa penyimpanan browser dan coba kembali."
      );
      return;
    }

    refreshDestinations();
    closeForm();
  };

  const handleSetDefault = (destinationId: string) => {
    setActionError("");

    const updated = setDefaultPaymentDestination(destinationId);

    if (!updated) {
      setActionError("Gagal mengubah rekening/e-wallet Default.");
      return;
    }

    refreshDestinations();
  };

  const handleDelete = () => {
    if (!deleteTarget) return;

    const deleted = deleteAccountPaymentDestination(deleteTarget.id);

    if (!deleted) {
      setActionError("Destination gagal dihapus. Coba kembali.");
      setDeleteTarget(null);
      return;
    }

    refreshDestinations();
    setDeleteTarget(null);
    setActionError("");
  };

  const providerOptions =
    form.type === "Bank"
      ? BANK_PROVIDERS
      : EWALLET_PROVIDERS;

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
          <button
            type="button"
            className={styles.textButton}
            onClick={onProfileClick}
          >
            ← Kembali ke Profil
          </button>

          <header className={styles.pageHeader}>
            <div>
              <h1>Pengaturan Pembayaran</h1>
              <p className={styles.pageDescription}>
                Kelola rekening bank dan e-wallet untuk menerima pembayaran tagihan.
              </p>
            </div>

            <button
              type="button"
              className={styles.primaryButton}
              onClick={openAddForm}
            >
              <span aria-hidden="true">+</span>
              Tambah
            </button>
          </header>

          {actionError && (
            <div className={styles.errorBanner} role="alert">
              {actionError}
            </div>
          )}

          <section className={styles.destinationSection}>
            <div className={styles.sectionHeading}>
              <div>
                <h2>Rekening & E-Wallet</h2>
                <p>
                  Destination Default otomatis dipilih saat membuat tagihan.
                </p>
              </div>

              <span className={styles.countLabel}>
                {destinations.length} tersimpan
              </span>
            </div>

            {destinations.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>+</div>
                <h3>Belum ada rekening atau e-wallet</h3>
                <p>
                  Tambahkan rekening bank atau e-wallet agar bisa digunakan
                  pada tagihan.
                </p>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={openAddForm}
                >
                  Tambah
                </button>
              </div>
            ) : (
              <div className={styles.destinationList}>
                {destinations.map((destination) => {
                  const structured = isStructured(destination);
                  const isDefault =
                    structured && destination.isDefault;

                  return (
                    <article
                      key={destination.id}
                      className={`${styles.destinationCard} ${
                        isDefault ? styles.defaultCard : ""
                      }`}
                    >
                      <div className={styles.cardTop}>
                        <div className={styles.providerIdentity}>
                          <div className={styles.providerIcon}>
                            {structured
                              ? destination.type === "Bank"
                                ? "B"
                                : "E"
                              : "?"}
                          </div>

                          <div className={styles.providerInfo}>
                            <div className={styles.providerTitle}>
                              <h3>
                                {structured
                                  ? destination.provider
                                  : "Payment Destination Lama"}
                              </h3>

                              {isDefault && (
                                <span className={styles.defaultBadge}>
                                  Default
                                </span>
                              )}
                            </div>

                            <span className={styles.typeLabel}>
                              {structured
                                ? destination.type
                                : "Format lama"}
                            </span>
                          </div>
                        </div>

                        <div className={styles.cardActions}>
                          <button
                            type="button"
                            className={styles.textButton}
                            onClick={() => openEditForm(destination)}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            className={`${styles.textButton} ${styles.deleteTextButton}`}
                            onClick={() => setDeleteTarget(destination)}
                          >
                            Hapus
                          </button>
                        </div>
                      </div>

                      {structured ? (
                        <div className={styles.accountDetails}>
                          <div>
                            <span>
                              {destination.type === "Bank"
                                ? "Nomor Rekening"
                                : "Nomor Akun"}
                            </span>
                            <strong>{destination.accountNumber}</strong>
                          </div>

                          <div>
                            <span>Nama Pemilik</span>
                            <strong>{destination.accountHolderName}</strong>
                          </div>
                        </div>
                      ) : (
                        <div className={styles.legacyDetails}>
                          <span>Informasi tersimpan sebelumnya</span>
                          <p>{destination.details}</p>
                          <small>
                            Edit untuk melengkapi data ke format baru.
                          </small>
                        </div>
                      )}

                      {!isDefault && structured && (
                        <div className={styles.cardFooter}>
                          <button
                            type="button"
                            className={styles.setDefaultButton}
                            onClick={() =>
                              handleSetDefault(destination.id)
                            }
                          >
                            Jadikan Default
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <div className={styles.infoNote}>
            <span className={styles.infoIcon}>i</span>
            <p>
              Perubahan rekening di halaman ini tidak mengubah informasi
              pembayaran pada tagihan yang sudah dibuat.
            </p>
          </div>
        </div>
      </main>

      {isFormOpen && (
        <div
          className={styles.modalOverlay}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <section
            className={styles.formModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="destination-form-title"
          >
            <header className={styles.modalHeader}>
              <div>
                <p className={styles.eyebrow}>PENGATURAN PEMBAYARAN</p>
                <h2 id="destination-form-title">
                  {formMode === "add" ? "Tambah Rekening" : "Edit Rekening"}
                </h2>
              </div>

              <button
                type="button"
                className={styles.closeButton}
                onClick={closeForm}
                aria-label="Tutup"
              >
                ×
              </button>
            </header>

            {formMode === "edit" &&
              destinations.some(
                (item) =>
                  item.id === editingId && !isStructured(item)
              ) && (
                <div className={styles.legacyNotice}>
                  Data ini menggunakan format lama. Lengkapi seluruh
                  informasi di bawah untuk memperbaruinya.
                </div>
              )}

            <div className={styles.formBody}>
              <label className={styles.fieldLabel}>
                Tipe
                <select
                  value={form.type}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      type: event.target.value as PaymentDestinationType,
                      provider: "",
                      customProvider: "",
                    })
                  }
                >
                  <option value="Bank">Bank</option>
                  <option value="E-Wallet">E-Wallet</option>
                </select>
              </label>

              <label className={styles.fieldLabel}>
                {form.type === "Bank" ? "Nama Bank" : "Nama E-Wallet"}
                <select
                  value={form.provider}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      provider: event.target.value,
                      customProvider: "",
                    })
                  }
                >
                  <option value="">Pilih provider</option>
                  {providerOptions.map((provider) => (
                    <option key={provider} value={provider}>
                      {provider}
                    </option>
                  ))}
                </select>
              </label>

              {form.provider === "Lainnya" && (
                <label className={styles.fieldLabel}>
                  Nama Provider
                  <input
                    type="text"
                    value={form.customProvider}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        customProvider: event.target.value,
                      })
                    }
                    placeholder="Masukkan nama bank/e-wallet"
                    maxLength={60}
                  />
                </label>
              )}

              <label className={styles.fieldLabel}>
                {form.type === "Bank" ? "Nomor Rekening" : "Nomor Akun"}
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.accountNumber}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      accountNumber: event.target.value,
                    })
                  }
                  placeholder={
                    form.type === "Bank"
                      ? "Masukkan nomor rekening"
                      : "Masukkan nomor akun"
                  }
                  maxLength={40}
                />
              </label>

              <label className={styles.fieldLabel}>
                Nama Pemilik
                <input
                  type="text"
                  value={form.accountHolderName}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      accountHolderName: event.target.value,
                    })
                  }
                  placeholder="Masukkan nama pemilik akun"
                  maxLength={100}
                />
              </label>

              {formError && (
                <p className={styles.formError} role="alert">
                  {formError}
                </p>
              )}
            </div>

            <footer className={styles.modalActions}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={closeForm}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.primaryButton}
                onClick={handleSave}
              >
                Simpan
              </button>
            </footer>
          </section>
        </div>
      )}

      {deleteTarget && (
        <div className={styles.modalOverlay}>
          <section
            className={styles.confirmModal}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            aria-describedby="delete-description"
          >
            <div className={styles.confirmIcon}>!</div>

            <h2 id="delete-title">Hapus Rekening?</h2>

            <p id="delete-description">
              {isStructured(deleteTarget)
                ? `${deleteTarget.provider} • ${deleteTarget.accountNumber}`
                : deleteTarget.details}
            </p>

            <p className={styles.confirmWarning}>
              Data akan dihapus permanen dari akun. Tagihan yang sudah
              dibuat tidak akan terpengaruh.
              {isStructured(deleteTarget) &&
                deleteTarget.isDefault &&
                " Jika ini Default, rekening tersimpan paling awal berikutnya akan menjadi Default."}
            </p>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.dangerButton}
                onClick={handleDelete}
              >
                Hapus Permanen
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}