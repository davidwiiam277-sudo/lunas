"use client";
import { Heading, Skeleton } from "@/components/layout/Surface";

import { useCallback, useEffect, useMemo, useState } from "react";

import { GroupHistory } from "@/features/groups/Groups";
import AppNavigation from "@/components/layout/AppNavigation";

import {
  getAllDraftBills,
  deleteDraftBill,
  type DraftBillPayload,
} from "@/features/bill/lib/sharedBillStorage";

import styles from "./HistoryScreen.module.css";

type DraftHistoryItem = {
  id: string;
  type: "Draft";
  date: string;
  draft: DraftBillPayload;
};

type PublishedHistoryItem = {
  id: string;
  type: "Active" | "Completed";
  date: string;
  billId: string;
  total: number;
  paid: number;
  people: number;
  name: string;
};

type HistoryItem = DraftHistoryItem | PublishedHistoryItem;

interface HistoryScreenProps {
  google: boolean;
  openGroup: (id: string) => void;
  onHomeClick: () => void;
  onActivityClick: () => void;
  onOpenDraft: (draft: DraftBillPayload) => void;
  onOpenBill: (billId: string) => void;
  onProfileClick?: () => void;
}

interface OrganizerHistoryApiBill {
  id: string;
  name: string;
  status: string;
  created_at: string;
  updated_at?: string;
  total: number;
  paid: number;
  people: number;
}

interface OrganizerHistoryApiResponse {
  success?: boolean;
  data?: {
    bills?: OrganizerHistoryApiBill[];
  };
  message?: string;
}

interface OrganizerHistoryDeleteResponse {
  success?: boolean;
  deletedBillIds?: string[];
  rejectedBillIds?: string[];
  message?: string;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getBillTitle(item: HistoryItem): string {
  if (item.type === "Draft") {
    return item.draft.billInfo.billTitle?.trim() || "Draft Tanpa Judul";
  }

  return item.name?.trim() || "Tagihan Tanpa Judul";
}

function getDraftMerchant(item: DraftHistoryItem): string {
  return item.draft.billInfo.merchant?.trim() || "Merchant belum diisi";
}

function getDraftParticipantCount(item: DraftHistoryItem): number {
  return item.draft.participants.length;
}

function normalizeStatus(status: string): "Active" | "Completed" | null {
  const normalized = status.toLowerCase();

  if (normalized === "active") return "Active";
  if (normalized === "completed") return "Completed";

  return null;
}

async function readApiError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      message?: string;
      error?: { message?: string };
    };

    return (
      body.message ||
      body.error?.message ||
      "Permintaan gagal diproses. Silakan coba kembali."
    );
  } catch {
    return "Permintaan gagal diproses. Silakan coba kembali.";
  }
}

export default function HistoryScreen({
  google,
  openGroup,
  onHomeClick,
  onActivityClick,
  onOpenDraft,
  onOpenBill,
  onProfileClick,
}: HistoryScreenProps) {
  const [shared, choose] = useState(false);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, find] = useState("");
  const query = search.trim().toLowerCase();
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadHistory = useCallback(async () => {
    setError("");

    try {
      // Draft tetap berasal dari penyimpanan lokal.
      const drafts = getAllDraftBills();

      const draftItems: DraftHistoryItem[] = drafts.map((draft) => ({
        id: `draft:${draft.draftId}`,
        type: "Draft",
        date: draft.updatedAt || draft.createdAt,
        draft,
      }));

      // Active dan Completed berasal dari database melalui API Organizer.
      const response = await fetch(
        "/api/organizer/history?status=all&sort=newest",
        {
          method: "GET",
          cache: "no-store",
        },
      );

      if (!response.ok) {
        throw new Error(await readApiError(response));
      }

      const result = (await response.json()) as OrganizerHistoryApiResponse;

      if (result.success !== true || !Array.isArray(result.data?.bills)) {
        throw new Error("Format data riwayat dari server tidak valid.");
      }

      const publishedItems: PublishedHistoryItem[] = result.data.bills
        .map((bill) => {
          const status = normalizeStatus(bill.status);

          // Draft database tidak ditampilkan karena Draft dikelola lokal.
          if (!status) return null;

          return {
            id: `bill:${bill.id}`,
            type: status,
            date: bill.created_at,
            billId: bill.id,
            total: bill.total,
            paid: bill.paid,
            people: bill.people,
            name: bill.name || "Tagihan Tanpa Judul",
          };
        })
        .filter((item): item is PublishedHistoryItem => item !== null);

      setHistoryItems([...draftItems, ...publishedItems]);
      setSelectedIds([]);
    } catch (loadError) {
      console.error("[LUNAS] Gagal memuat History:", loadError);

      setError(
        loadError instanceof Error
          ? loadError.message
          : "Riwayat tagihan gagal dimuat. Silakan coba kembali.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadHistory, 0);

    const handleFocus = () => {
      void loadHistory();
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadHistory]);

  const filteredItems = useMemo(
    () =>
      historyItems
        .filter(
          (item) =>
            getBillTitle(item).toLowerCase().includes(query) ||
            (item.type === "Draft" &&
              getDraftMerchant(item).toLowerCase().includes(query)),
        )
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    [query, historyItems],
  );
  const selectableItems = filteredItems.filter(
    (item) => item.type === "Draft" || item.type === "Completed",
  );

  const selectedCount = selectedIds.filter((id) =>
    selectableItems.some((item) => item.id === id),
  ).length;

  const toggleSelected = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id],
    );
  };

  const handleSelectAll = () => {
    const selectableIds = selectableItems.map((item) => item.id);

    const allSelected =
      selectableIds.length > 0 &&
      selectableIds.every((id) => selectedIds.includes(id));

    if (allSelected) {
      setSelectedIds((current) =>
        current.filter((id) => !selectableIds.includes(id)),
      );
    } else {
      setSelectedIds((current) =>
        Array.from(new Set([...current, ...selectableIds])),
      );
    }
  };

  const deletePublishedBills = async (
    billIds: string[],
  ): Promise<{ deleted: string[]; failed: string[] }> => {
    if (billIds.length === 0) {
      return { deleted: [], failed: [] };
    }

    const response = await fetch("/api/organizer/history", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ billIds }),
    });

    if (!response.ok) {
      throw new Error(await readApiError(response));
    }

    const result = (await response.json()) as OrganizerHistoryDeleteResponse;

    if (result.success !== true) {
      throw new Error(result.message || "Penghapusan tagihan gagal diproses.");
    }

    const deleted = result.deletedBillIds ?? [];
    const failed = result.rejectedBillIds ?? [];

    return { deleted, failed };
  };

  const handleDeleteSelected = async () => {
    if (isDeleting) return;

    const itemsToDelete = filteredItems.filter(
      (item) =>
        selectedIds.includes(item.id) &&
        (item.type === "Draft" || item.type === "Completed"),
    );

    if (itemsToDelete.length === 0) return;

    const confirmed = window.confirm(
      `Hapus permanen ${itemsToDelete.length} tagihan terpilih? Data yang dihapus tidak dapat dipulihkan.`,
    );

    if (!confirmed) return;

    setIsDeleting(true);

    let failedCount = 0;

    try {
      const draftItems = itemsToDelete.filter(
        (item): item is DraftHistoryItem => item.type === "Draft",
      );

      const completedItems = itemsToDelete.filter(
        (item): item is PublishedHistoryItem => item.type === "Completed",
      );

      // Hapus Draft dari localStorage.
      for (const item of draftItems) {
        const success = deleteDraftBill(item.draft.draftId);

        if (!success) {
          failedCount += 1;
        }
      }

      // Hapus Completed dari database melalui API.
      if (completedItems.length > 0) {
        const billIds = completedItems.map((item) => item.billId);

        try {
          const result = await deletePublishedBills(billIds);

          failedCount += result.failed.length;

          const returnedIds = new Set([...result.deleted, ...result.failed]);

          // ID yang tidak dikembalikan server dianggap gagal.
          failedCount += billIds.filter((id) => !returnedIds.has(id)).length;
        } catch (deleteError) {
          console.error("[LUNAS] Gagal menghapus Completed:", deleteError);

          failedCount += billIds.length;
        }
      }

      setSelectedIds([]);
      setIsSelectMode(false);

      await loadHistory();

      if (failedCount > 0) {
        window.alert(
          `${failedCount} tagihan gagal dihapus. Tagihan lainnya tetap diproses. Silakan periksa kembali.`,
        );
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleSelectMode = () => {
    if (isDeleting) return;

    setIsSelectMode((current) => !current);
    setSelectedIds([]);
  };

  return (
    <div className={styles.historyLayout}>
      <AppNavigation
        activeItem="history"
        onHomeClick={onHomeClick}
        onHistoryClick={() => void loadHistory()}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />
      <main className={styles.historyMain + " lunas-surface"}>
        <Heading
          title="Riwayat"
          description="Temukan kembali tagihan dan grupmu."
        />
        <div className={styles.tools}>
          <div className={styles.switcher}>
            {["Tagihan", "Grup"].map((label, i) => (
              <button
                key={label}
                disabled={isDeleting}
                aria-pressed={shared === !!i}
                onClick={() => {
                  choose(!!i);
                  find("");
                  setIsSelectMode(false);
                  setSelectedIds([]);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <label className={styles.search}>
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="M15 15l6 6" />
            </svg>
            <input
              aria-label="Cari"
              type="search"
              placeholder={shared ? "Cari grup" : "Cari tagihan"}
              value={search}
              disabled={isSelectMode}
              onChange={(e) => find(e.target.value)}
            />
          </label>
        </div>
        {shared ? (
          google ? (
            <GroupHistory query={query} open={openGroup} />
          ) : (
            <button
              className={styles.filterActive}
              onClick={() => openGroup("")}
            >
              Masuk dengan Google untuk melihat grup
            </button>
          )
        ) : isLoading ? (
          <Skeleton />
        ) : error ? (
          <div role="alert">
            {error} <button onClick={loadHistory}>Coba lagi</button>
          </div>
        ) : !filteredItems.length ? (
          <section className={styles.emptyState}>
            <h2>{query ? "Tagihan tidak ditemukan" : "Belum ada tagihan"}</h2>
            <p>
              {query ? "Coba nama lain." : "Buat tagihan pertama dari Beranda."}
            </p>
          </section>
        ) : (
          <>
            {selectableItems.length > 0 && (
              <div className={styles.manage}>
                {isSelectMode && (
                  <>
                    <button disabled={isDeleting} onClick={handleSelectAll}>
                      Pilih semua
                    </button>
                    <button
                      disabled={!selectedCount || isDeleting}
                      onClick={handleDeleteSelected}
                    >
                      Hapus ({selectedCount})
                    </button>
                  </>
                )}
                <button onClick={handleToggleSelectMode}>
                  {isSelectMode ? "Batal" : "Pilih"}
                </button>
              </div>
            )}
            <div className={styles.list}>
              {filteredItems.map((item, index) => {
                const draft = item.type === "Draft",
                  date = formatDate(item.date);
                const label = draft
                  ? "Draft"
                  : item.type === "Completed"
                    ? "Lunas"
                    : item.people
                      ? item.paid + "/" + item.people + " sudah bayar"
                      : "Aktif";
                return (
                  <div key={item.id}>
                    {(!index ||
                      formatDate(filteredItems[index - 1].date) !== date) && (
                      <h2>{date}</h2>
                    )}
                    <button
                      className={styles.entry}
                      disabled={
                        isDeleting || (isSelectMode && item.type === "Active")
                      }
                      aria-pressed={
                        isSelectMode ? selectedIds.includes(item.id) : undefined
                      }
                      onClick={() =>
                        isSelectMode
                          ? toggleSelected(item.id)
                          : draft
                            ? onOpenDraft(item.draft)
                            : onOpenBill(item.billId)
                      }
                    >
                      <span className={styles.mark}>
                        <svg
                          viewBox="0 0 24 24"
                          width="22"
                          height="22"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          fill="none"
                          strokeLinejoin="round"
                        >
                          <path d="M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h6" />
                        </svg>
                      </span>
                      <span className={styles.info}>
                        <strong>{getBillTitle(item)}</strong>
                        <small data-kind={item.type}>
                          {label}
                          {draft && getDraftParticipantCount(item) > 0
                            ? " · " +
                              getDraftParticipantCount(item) +
                              " peserta"
                            : ""}
                        </small>
                      </span>
                      <b>
                        {isSelectMode
                          ? selectedIds.includes(item.id)
                            ? "✓"
                            : ""
                          : draft
                            ? "Lanjut"
                            : "Rp" + item.total.toLocaleString("id-ID")}
                      </b>
                      <span aria-hidden="true">›</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
