
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {GroupHistory} from "@/features/groups/Groups";
import AppNavigation from "@/components/layout/AppNavigation";

import {
  getAllDraftBills,
  deleteDraftBill,
  type DraftBillPayload,
} from "@/features/bill/lib/sharedBillStorage";

import styles from "./HistoryScreen.module.css";

type HistoryFilter = "All" | "Draft" | "Active" | "Completed";
type DateSort = "newest" | "oldest";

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
  shareId: string | null;
  name: string;
};

type HistoryItem = DraftHistoryItem | PublishedHistoryItem;

interface HistoryScreenProps {
  google:boolean;
  openGroup:(id:string)=>void;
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
  shareId?: string | null;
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
  const [shared,choose]=useState(false);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [filter, setFilter] = useState<HistoryFilter>("All");
  const [dateSort, setDateSort] = useState<DateSort>("newest");

  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadHistory = useCallback(async () => {
    setIsLoading(true);
    setError("");

    try {
      // Draft tetap berasal dari penyimpanan lokal.
      const drafts = getAllDraftBills();

      const draftItems: DraftHistoryItem[] = drafts.map((draft) => ({
        id: `draft:${draft.draftId}`,
        type: "Draft",
        date: draft.createdAt,
        draft,
      }));

      // Active dan Completed berasal dari database melalui API Organizer.
      const response = await fetch(
        "/api/organizer/history?status=all&sort=newest",
        {
          method: "GET",
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error(await readApiError(response));
      }

      const result =
        (await response.json()) as OrganizerHistoryApiResponse;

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
            shareId:
              typeof bill.shareId === "string" && bill.shareId.length > 0
                ? bill.shareId
                : null,
            name: bill.name || "Tagihan Tanpa Judul",
          };
        })
        .filter(
          (item): item is PublishedHistoryItem => item !== null
        );

      setHistoryItems([...draftItems, ...publishedItems]);
      setSelectedIds([]);
    } catch (loadError) {
      console.error("[LUNAS] Gagal memuat History:", loadError);

      setError(
        loadError instanceof Error
          ? loadError.message
          : "Riwayat tagihan gagal dimuat. Silakan coba kembali."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer=setTimeout(loadHistory,0);

    const handleFocus = () => {
      void loadHistory();
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadHistory]);

  const filteredItems = useMemo(() => {
    const filtered = historyItems.filter((item) => {
      return filter === "All" || item.type === filter;
    });

    return [...filtered].sort((a, b) => {
      const dateA = new Date(a.date).getTime();
      const dateB = new Date(b.date).getTime();

      return dateSort === "newest"
        ? dateB - dateA
        : dateA - dateB;
    });
  }, [historyItems, filter, dateSort]);

  const selectableItems = filteredItems.filter(
    (item) => item.type === "Draft" || item.type === "Completed"
  );

  const selectedCount = selectedIds.filter((id) =>
    selectableItems.some((item) => item.id === id)
  ).length;

  const toggleSelected = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id]
    );
  };

  const handleSelectAll = () => {
    const selectableIds = selectableItems.map((item) => item.id);

    const allSelected =
      selectableIds.length > 0 &&
      selectableIds.every((id) => selectedIds.includes(id));

    if (allSelected) {
      setSelectedIds((current) =>
        current.filter((id) => !selectableIds.includes(id))
      );
    } else {
      setSelectedIds((current) =>
        Array.from(new Set([...current, ...selectableIds]))
      );
    }
  };

  const deletePublishedBills = async (
    billIds: string[]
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

    const result =
      (await response.json()) as OrganizerHistoryDeleteResponse;

    if (result.success !== true) {
      throw new Error(
        result.message || "Penghapusan tagihan gagal diproses."
      );
    }

    const deleted = result.deletedBillIds ?? [];
    const failed = result.rejectedBillIds ?? [];

    return { deleted, failed };
  };

  const handleDeleteItem = async (item: HistoryItem) => {
    if (item.type === "Active" || isDeleting) return;

    const title = getBillTitle(item);

    const confirmed = window.confirm(
      `Hapus permanen tagihan "${title}"? Data yang dihapus tidak dapat dipulihkan.`
    );

    if (!confirmed) return;

    setIsDeleting(true);

    try {
      if (item.type === "Draft") {
        const success = deleteDraftBill(item.draft.draftId);

        if (!success) {
          throw new Error("Draft gagal dihapus. Silakan coba kembali.");
        }
      } else {
        const result = await deletePublishedBills([item.billId]);

        if (!result.deleted.includes(item.billId)) {
          throw new Error("Tagihan gagal dihapus. Silakan coba kembali.");
        }
      }

      setSelectedIds((current) =>
        current.filter((id) => id !== item.id)
      );

      await loadHistory();
    } catch (deleteError) {
      console.error("[LUNAS] Gagal menghapus tagihan:", deleteError);

      window.alert(
        deleteError instanceof Error
          ? deleteError.message
          : "Tagihan gagal dihapus. Silakan coba kembali."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (isDeleting) return;

    const itemsToDelete = filteredItems.filter(
      (item) =>
        selectedIds.includes(item.id) &&
        (item.type === "Draft" || item.type === "Completed")
    );

    if (itemsToDelete.length === 0) return;

    const confirmed = window.confirm(
      `Hapus permanen ${itemsToDelete.length} tagihan terpilih? Data yang dihapus tidak dapat dipulihkan.`
    );

    if (!confirmed) return;

    setIsDeleting(true);

    let failedCount = 0;

    try {
      const draftItems = itemsToDelete.filter(
        (item): item is DraftHistoryItem => item.type === "Draft"
      );

      const completedItems = itemsToDelete.filter(
        (item): item is PublishedHistoryItem =>
          item.type === "Completed"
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

          const returnedIds = new Set([
            ...result.deleted,
            ...result.failed,
          ]);

          // ID yang tidak dikembalikan server dianggap gagal.
          failedCount += billIds.filter(
            (id) => !returnedIds.has(id)
          ).length;
        } catch (deleteError) {
          console.error(
            "[LUNAS] Gagal menghapus Completed:",
            deleteError
          );

          failedCount += billIds.length;
        }
      }

      setSelectedIds([]);
      setIsSelectMode(false);

      await loadHistory();

      if (failedCount > 0) {
        window.alert(
          `${failedCount} tagihan gagal dihapus. Tagihan lainnya tetap diproses. Silakan periksa kembali.`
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

  const statusClass = (status: HistoryItem["type"]) => {
    if (status === "Draft") return styles.draftStatus;
    if (status === "Active") return styles.activeStatus;
    return styles.completedStatus;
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

      <main className={styles.historyMain}>
        <section className={styles.pageHeading}>
          <div>
            <h1>Riwayat</h1>
            <p>
              {shared?"Lihat pengeluaran dan pelunasan tiap grup.":"Kelola draft dan tagihan manual atau hasil scan struk."}
            </p>
          </div>
        </section>

        <div className={styles.switcher}>
          <button aria-pressed={!shared} onClick={()=>choose(false)}>Split Bill · Manual/OCR</button>
          <button aria-pressed={shared} onClick={()=>choose(true)}>Shared Expenses</button>
        </div>
        {shared?(google?<GroupHistory open={openGroup}/>:<button className={styles.filterActive} onClick={()=>openGroup("")}>Masuk dengan Google untuk melihat grup</button>):<>
        <section className={styles.toolbar}>
          <div className={styles.filters}>
            {(
              ["All", "Draft", "Active", "Completed"] as HistoryFilter[]
            ).map((status) => (
              <button
                key={status}
                type="button"
                className={
                  filter === status
                    ? styles.filterActive
                    : styles.filterButton
                }
                onClick={() => {
                  setFilter(status);
                  setSelectedIds([]);
                }}
              >
                {status === "All" ? "Semua" : status}
              </button>
            ))}
          </div>

          <div className={styles.toolbarActions}>
            <select
              className={styles.sortSelect}
              value={dateSort}
              onChange={(event) =>
                setDateSort(event.target.value as DateSort)
              }
              aria-label="Urutkan tanggal"
            >
              <option value="newest">Terbaru</option>
              <option value="oldest">Terlama</option>
            </select>

            <button
              type="button"
              className={styles.selectButton}
              onClick={handleToggleSelectMode}
              disabled={isDeleting}
            >
              {isSelectMode ? "Batal" : "Pilih"}
            </button>
          </div>
        </section>

        {isSelectMode && (
          <section className={styles.selectionToolbar}>
            <label className={styles.selectAllLabel}>
              <input
                type="checkbox"
                checked={
                  selectableItems.length > 0 &&
                  selectableItems.every((item) =>
                    selectedIds.includes(item.id)
                  )
                }
                onChange={handleSelectAll}
                disabled={isDeleting || selectableItems.length === 0}
              />
              Pilih semua yang dapat dihapus
            </label>

            <button
              type="button"
              className={styles.deleteSelectedButton}
              disabled={selectedCount === 0 || isDeleting}
              onClick={() => void handleDeleteSelected()}
            >
              {isDeleting ? "Menghapus..." : `Hapus (${selectedCount})`}
            </button>
          </section>
        )}

        {isLoading ? (
          <section className={styles.stateCard}>
            <div className={styles.loadingSpinner} />
            <p>Memuat riwayat...</p>
          </section>
        ) : error ? (
          <section className={styles.stateCard}>
            <div className={styles.stateIcon}>!</div>
            <h2>Riwayat gagal dimuat</h2>
            <p>{error}</p>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => void loadHistory()}
            >
              Coba Lagi
            </button>
          </section>
        ) : filteredItems.length === 0 ? (
          <section className={styles.emptyState}>
            <div className={styles.emptyIcon}>↻</div>
            <h2>Belum ada riwayat tagihan</h2>
            <p>
              Tagihan yang kamu buat akan muncul di sini sebagai Draft,
              Active, atau Completed.
            </p>
          </section>
        ) : (
          <section className={styles.billList}>
            {filteredItems.map((item) => {
              const isSelectable =
                item.type === "Draft" || item.type === "Completed";

              const isSelected = selectedIds.includes(item.id);

              return (
                <article
                  className={`${styles.billCard} ${
                    isSelected ? styles.selectedCard : ""
                  }`}
                  key={item.id}
                >
                  <div className={styles.billHeader}>
                    <div className={styles.billHeading}>
                      <span className={styles.billEyebrow}>
                        TAGIHAN
                      </span>

                      <h2>{getBillTitle(item)}</h2>

                      <p>
                        {item.type === "Draft"
                          ? `${getDraftMerchant(item)} · ${getDraftParticipantCount(item)} peserta`
                          : "Tagihan yang pernah dibagikan"}
                      </p>
                    </div>

                    <div className={styles.cardMeta}>
                      <span className={statusClass(item.type)}>
                        {item.type}
                      </span>

                      <span className={styles.createdDate}>
                        {item.type === "Draft" ? "Diperbarui" : "Dibuat"}{" "}
                        {formatDate(
                          item.type === "Draft"
                            ? item.draft.updatedAt
                            : item.date
                        )}
                      </span>
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    {isSelectMode && isSelectable && (
                      <label className={styles.cardCheckbox}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelected(item.id)}
                          disabled={isDeleting}
                        />
                        Pilih
                      </label>
                    )}

                    {item.type === "Draft" ? (
                      <div className={styles.cardActions}>
                        {!isSelectMode && (
                          <button
                            type="button"
                            className={styles.deleteButton}
                            onClick={() => void handleDeleteItem(item)}
                            disabled={isDeleting}
                          >
                            Hapus
                          </button>
                        )}

                        <button
                          type="button"
                          className={styles.primaryButton}
                          onClick={() => onOpenDraft(item.draft)}
                          disabled={isDeleting}
                        >
                          Lanjutkan Draft →
                        </button>
                      </div>
                    ) : (
                      <div className={styles.cardActions}>
                        {item.type === "Completed" && !isSelectMode && (
                          <button
                            type="button"
                            className={styles.deleteButton}
                            onClick={() => void handleDeleteItem(item)}
                            disabled={isDeleting}
                          >
                            Hapus
                          </button>
                        )}

                        {!isSelectMode && (
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={() => {
                              onOpenBill(item.billId);
                            }}
                            disabled={isDeleting}
                          >
                            Lihat Detail →
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}
        </>}
      </main>
    </div>
  );
}
