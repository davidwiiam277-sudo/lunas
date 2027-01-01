
import { queueDraft } from "./draftSync";
import { deletePaymentDataForBill } from "./paymentProofStorage";

// =====================================================
// TYPES
// =====================================================

export interface SharedBillInfo {
  date: string;
  billTitle: string;
  merchant: string;
  notes: string;
}


export function getSharedBillDisplayName(
  billInfo: Pick<SharedBillInfo, "billTitle" | "merchant">
): string {
  return (
    billInfo.billTitle?.trim() ||
    billInfo.merchant?.trim() ||
    "Tagihan Bersama"
  );
}


export interface SharedBillParticipant {
  id: string;
  name: string;
  isOrganizer: boolean;
}

export interface LegacyPaymentDestination {
  id: string;
  details: string;
}

export type PaymentDestinationType = "Bank" | "E-Wallet";

export interface StructuredPaymentDestination {
  id: string;
  type: PaymentDestinationType;
  provider: string;
  accountNumber: string;
  accountHolderName: string;
  isDefault: boolean;
}

export type PaymentDestination =
  | LegacyPaymentDestination
  | StructuredPaymentDestination;

export interface SharedBillPaymentSettings {
  destination: PaymentDestination | null;
  requirePaymentProof: boolean;
  destinationSelectionInitialized: boolean;
}

export type BillLifecycleStatus = "Draft" | "Active" | "Completed";

export type BillFlowMode = "manual" | "ocr";

export interface SharedBillPayload {
  billInfo: SharedBillInfo;
  participants: SharedBillParticipant[];
  items: unknown[];
  charges: unknown;
  paymentSettings: SharedBillPaymentSettings;
  createdAt: string;
  status?: BillLifecycleStatus;
}

export interface StoredSharedBill {
  shareId: string;
  payload: SharedBillPayload;
}

export type DraftBillStep =
  | "bill-info"
  | "image-preview"
  | "scan-review"
  | "bill-participants"
  | "bill-items"
  | "ocr-items"
  | "bill-review";

export type ReceiptTaxTreatment =
  | "included"
  | "excluded"
  | "unknown";

export interface DraftParsedReceipt {
  rawText: string;
  merchant: string;
  date: string;
  items: {
    name: string;
    unitPrice: number;
    quantity: number;
  }[];
  tax: { mode: "fixed" | "percentage"; value: number };
  taxTreatment?: ReceiptTaxTreatment;
  taxEvidence?: string | null;
  serviceCharge: { mode: "fixed" | "percentage"; value: number };
  discount: { mode: "fixed" | "percentage"; value: number };
  subtotal: number | null;
  total: number | null;

  // Catatan hasil AI: hanya untuk organizer, tidak untuk peserta.
  aiNotes: string;

  // Kompatibilitas sementara untuk draft lama.
  // Data ini akan dimigrasikan ke aiNotes saat draft dibaca.
  notes?: string;
}

export interface DraftBillPayload {
  draftId: string;
  ownerId: string;
  status: "Draft";
  flowMode: BillFlowMode;
  billInfo: Partial<SharedBillInfo>;
  participants: SharedBillParticipant[];
  items: unknown[];
  ocrSplitEvenly: boolean;
  formSplitEvenly: boolean;
  charges: unknown | null;
  formItemsDraft: unknown[];
  formChargesDraft: unknown | null;
  parsedReceipt?: DraftParsedReceipt | null;
  paymentSettings: SharedBillPaymentSettings;
  lastStep?: DraftBillStep;
  createdAt: string;
  updatedAt: string;
}

// =====================================================
// STORAGE KEYS
// =====================================================

const STORAGE_PREFIX = "lunas:shared-bill:";
const DRAFT_STORAGE_PREFIX = "lunas:bill-draft:";
const ACTIVE_DRAFT_STORAGE_KEY = "lunas:active-bill-draft";
const DRAFT_RECEIPT_DB_NAME = "lunas-draft-receipts";
const DRAFT_RECEIPT_STORE_NAME = "receipts";

const GUEST_DRAFT_MIGRATION_KEY =
  "lunas:guest-draft-migration";

let currentDraftOwnerId: string | null = null;

// =====================================================
// DRAFT OWNER
// =====================================================

export function setDraftOwnerId(
  ownerId: string | null
): void {
  currentDraftOwnerId = ownerId;
}

// =====================================================
// LEGACY DRAFT CLAIM
// =====================================================

export function claimLegacyDraftsForOwner(
  ownerId: string
): boolean {
  if (typeof window === "undefined" || !ownerId) {
    return false;
  }

  const changes: Array<{
    key: string;
    previousValue: string;
    nextValue: string;
  }> = [];

  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);

      if (!key?.startsWith(DRAFT_STORAGE_PREFIX)) {
        continue;
      }

      const raw = localStorage.getItem(key);

      if (!raw) continue;

      let draft: Partial<DraftBillPayload>;

      // Satu draft rusak tidak boleh menggagalkan
      // proses klaim draft lain yang masih valid.
      try {
        draft = JSON.parse(raw) as Partial<DraftBillPayload>;
      } catch (error) {
        console.error(
          "[LUNAS] Skipping invalid legacy draft:",
          key,
          error
        );
        continue;
      }

      // Hanya draft lama tanpa owner yang boleh diklaim.
      if (
        draft.status !== "Draft" ||
        typeof draft.draftId !== "string" ||
        draft.ownerId
      ) {
        continue;
      }

      changes.push({
        key,
        previousValue: raw,
        nextValue: JSON.stringify({
          ...draft,
          ownerId,
        }),
      });
    }

    try {
      for (const change of changes) {
        localStorage.setItem(
          change.key,
          change.nextValue
        );
      }

      return true;
    } catch (error) {
      // Rollback seluruh perubahan jika penulisan gagal.
      for (const change of changes) {
        try {
          if (localStorage.getItem(change.key) !== change.nextValue) continue;
          localStorage.setItem(
            change.key,
            change.previousValue
          );
        } catch (rollbackError) {
          console.error(
            "[LUNAS] Legacy draft rollback failed:",
            rollbackError
          );
        }
      }

      throw error;
    }
  } catch (error) {
    console.error(
      "[LUNAS] Failed to claim legacy drafts:",
      error
    );

    return false;
  }
}

// =====================================================
// PREPARE GUEST DRAFT MIGRATION
// =====================================================

export function prepareGuestDraftMigration(
  sourceUserId: string
): boolean {
  if (
    typeof window === "undefined" ||
    !sourceUserId ||
    currentDraftOwnerId !== sourceUserId
  ) {
    return false;
  }

  try {
    // Pastikan draft legacy yang belum memiliki owner
    // menjadi milik sesi Guest yang sedang aktif.
    const claimed = claimLegacyDraftsForOwner(
      sourceUserId
    );

    if (!claimed) {
      return false;
    }

    localStorage.setItem(
      GUEST_DRAFT_MIGRATION_KEY,
      JSON.stringify({
        sourceUserId,
        createdAt: new Date().toISOString(),
      })
    );

    return true;
  } catch (error) {
    console.error(
      "[LUNAS] Failed to prepare local draft migration:",
      error
    );

    return false;
  }
}

// =====================================================
// CANCEL GUEST DRAFT MIGRATION
// =====================================================

export function cancelGuestDraftMigration(): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem(
      GUEST_DRAFT_MIGRATION_KEY
    );
  } catch (error) {
    console.error(
      "[LUNAS] Failed to cancel local draft migration:",
      error
    );
  }
}

// =====================================================
// COMPLETE GUEST DRAFT MIGRATION
// =====================================================

export async function verifyAndMergeGuestDrafts(target: string): Promise<boolean> {
  try {
    const raw = localStorage.getItem(GUEST_DRAFT_MIGRATION_KEY);
    if (!raw) return true;
    const source = JSON.parse(raw).sourceUserId;
    if (!source || currentDraftOwnerId !== target) return false;
    if (source !== target) {
      const response = await fetch("/api/auth/migration-ticket/receipt", {
        method: "POST", cache: "no-store", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({source, target}),
      });
      if (!response.ok || (await response.json()).verified !== true) return false;
    }
    if (localStorage.getItem(GUEST_DRAFT_MIGRATION_KEY) !== raw) {
      return localStorage.getItem(GUEST_DRAFT_MIGRATION_KEY) === null && currentDraftOwnerId === target;
    }
    return completeGuestDraftMigration(target);
  } catch {
    return false;
  }
}

function completeGuestDraftMigration(
  targetUserId: string
): boolean {
  if (
    typeof window === "undefined" ||
    !targetUserId ||
    currentDraftOwnerId !== targetUserId
  ) {
    return false;
  }

  const changes: Array<{
    key: string;
    previousValue: string;
    nextValue: string;
  }> = [];

  let draftsWritten = 0;

  try {
    const raw = localStorage.getItem(
      GUEST_DRAFT_MIGRATION_KEY
    );

    if (!raw) return false;

    const migration = JSON.parse(raw) as {
      sourceUserId?: string;
      createdAt?: string;
    };

    const sourceUserId = migration.sourceUserId;

    if (!sourceUserId) return false;

    // Linking Google ke Guest yang sama tidak mengubah UID.
    if (sourceUserId === targetUserId) {
      localStorage.removeItem(GUEST_DRAFT_MIGRATION_KEY);
      return true;
    }

    const updatedAt = new Date().toISOString();

    // Siapkan seluruh perubahan sebelum menulis apa pun.
    for (
      let index = 0;
      index < localStorage.length;
      index++
    ) {
      const key = localStorage.key(index);

      if (!key?.startsWith(DRAFT_STORAGE_PREFIX)) {
        continue;
      }

      const previousValue = localStorage.getItem(key);

      if (!previousValue) continue;

      const draft = JSON.parse(
        previousValue
      ) as Partial<DraftBillPayload>;

      if (
        draft.status !== "Draft" ||
        draft.ownerId !== sourceUserId
      ) {
        continue;
      }

      changes.push({
        key,
        previousValue,
        nextValue: JSON.stringify({
          ...draft,
          ownerId: targetUserId,
          updatedAt,
        }),
      });
    }

    // Pindahkan draft Guest ke akun Google.
    for (const change of changes) {
      localStorage.setItem(
        change.key,
        change.nextValue
      );
      draftsWritten++;
    }

    // Gabungkan Payment Destinations.
    const paymentMigrationSuccess =
      mergeAccountPaymentDestinations(
        sourceUserId,
        targetUserId
      );

    if (!paymentMigrationSuccess) {
      throw new Error(
        "Failed to migrate account payment destinations."
      );
    }

    // Marker dihapus hanya setelah kedua proses berhasil.
    localStorage.removeItem(
      GUEST_DRAFT_MIGRATION_KEY
    );

    return true;
  } catch (error) {
    console.error(
      "[LUNAS] Failed to complete local migration:",
      error
    );

    // Jika proses gagal setelah draft dipindahkan,
    // kembalikan seluruh draft ke owner sebelumnya.
    if (draftsWritten) {
      for (const change of changes.slice(0, draftsWritten).reverse()) {
        try {
          if (localStorage.getItem(change.key) !== change.nextValue) continue;
          localStorage.setItem(
            change.key,
            change.previousValue
          );
        } catch (rollbackError) {
          console.error(
            "[LUNAS] Draft migration rollback failed:",
            rollbackError
          );
        }
      }
    }

    // Migration marker tetap dipertahankan untuk retry.
    return false;
  }
}

// =====================================================
// ACTIVE DRAFT
// =====================================================

export function setActiveDraftId(draftId: string): boolean {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return false;
  }

  try {
    const draft = getDraftBill(draftId);
    if (!draft) return false;

    localStorage.setItem(ACTIVE_DRAFT_STORAGE_KEY, draftId);
    return true;
  } catch (error) {
    console.error("Failed to set active draft:", error);
    return false;
  }
}

export function getActiveDraftId(): string | null {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return null;
  }

  try {
    const draftId = localStorage.getItem(ACTIVE_DRAFT_STORAGE_KEY);
    if (!draftId) return null;

    // Pointer hanya valid jika draft dimiliki UID saat ini.
    return getDraftBill(draftId) ? draftId : null;
  } catch (error) {
    console.error("Failed to read active draft:", error);
    return null;
  }
}

export function clearActiveDraftId(draftId?: string): boolean {
  if (typeof window === "undefined") return false;

  try {
    const activeDraftId = getActiveDraftId();

    // Jangan menghapus pointer jika draft lain sedang aktif.
    if (draftId && activeDraftId !== draftId) {
      return true;
    }

    localStorage.removeItem(ACTIVE_DRAFT_STORAGE_KEY);
    return true;
  } catch (error) {
    console.error("Failed to clear active draft:", error);
    return false;
  }
}

// =====================================================
// DRAFT RECEIPT IMAGE STORAGE
// =====================================================

interface StoredDraftReceipt {
  draftId: string;
  blob: Blob;
  name: string;
  type: string;
  lastModified: number;
}

function openDraftReceiptDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB is not available."));
      return;
    }

    const request = window.indexedDB.open(
      DRAFT_RECEIPT_DB_NAME,
      1
    );

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(DRAFT_RECEIPT_STORE_NAME)) {
        database.createObjectStore(DRAFT_RECEIPT_STORE_NAME, {
          keyPath: "draftId",
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(
      request.error ?? new Error("Failed to open receipt database.")
    );
  });
}

export async function saveDraftReceiptFile(
  draftId: string,
  file: File
): Promise<boolean> {
  try {
    const database = await openDraftReceiptDatabase();

    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        DRAFT_RECEIPT_STORE_NAME,
        "readwrite"
      );

      transaction.objectStore(DRAFT_RECEIPT_STORE_NAME).put({
        draftId,
        blob: file,
        name: file.name,
        type: file.type,
        lastModified: file.lastModified,
      } satisfies StoredDraftReceipt);

      transaction.oncomplete = () => {
        database.close();
        resolve(true);
      };

      transaction.onerror = () => {
        database.close();
        reject(
          transaction.error ??
            new Error("Failed to save receipt image.")
        );
      };

      transaction.onabort = () => {
        database.close();
        reject(
          transaction.error ??
            new Error("Receipt image save was aborted.")
        );
      };
    });
  } catch (error) {
    console.error("Failed to save draft receipt:", error);
    return false;
  }
}

export async function getDraftReceiptFile(
  draftId: string
): Promise<File | null> {
  try {
    const database = await openDraftReceiptDatabase();

    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        DRAFT_RECEIPT_STORE_NAME,
        "readonly"
      );

      const request = transaction
        .objectStore(DRAFT_RECEIPT_STORE_NAME)
        .get(draftId);

      request.onsuccess = () => {
        const stored = request.result as
          | StoredDraftReceipt
          | undefined;

        database.close();

        if (!stored) {
          resolve(null);
          return;
        }

        resolve(
          new File([stored.blob], stored.name, {
            type: stored.type,
            lastModified: stored.lastModified,
          })
        );
      };

      request.onerror = () => {
        database.close();
        reject(
          request.error ??
            new Error("Failed to read receipt image.")
        );
      };
    });
  } catch (error) {
    console.error("Failed to read draft receipt:", error);
    return null;
  }
}

export async function deleteDraftReceiptFile(
  draftId: string
): Promise<boolean> {
  try {
    const database = await openDraftReceiptDatabase();

    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        DRAFT_RECEIPT_STORE_NAME,
        "readwrite"
      );

      transaction.objectStore(DRAFT_RECEIPT_STORE_NAME).delete(draftId);

      transaction.oncomplete = () => {
        database.close();
        resolve(true);
      };

      transaction.onerror = () => {
        database.close();
        reject(
          transaction.error ??
            new Error("Failed to delete receipt image.")
        );
      };

      transaction.onabort = () => {
        database.close();
        reject(
          transaction.error ??
            new Error("Receipt image deletion was aborted.")
        );
      };
    });
  } catch (error) {
    console.error("Failed to delete draft receipt:", error);
    return false;
  }
}

const DEFAULT_PAYMENT_SETTINGS: SharedBillPaymentSettings = {
  destination: null,
  requirePaymentProof: false,
  destinationSelectionInitialized: false,
};

function normalizePaymentSettings(
  value: unknown
): SharedBillPaymentSettings {
  const settings =
    value && typeof value === "object"
      ? (value as Partial<SharedBillPaymentSettings>)
      : {};

  const destination = settings.destination ?? null;

  return {
    destination,
    requirePaymentProof:
      typeof settings.requirePaymentProof === "boolean"
        ? settings.requirePaymentProof
        : false,
    destinationSelectionInitialized:
      typeof settings.destinationSelectionInitialized === "boolean"
        ? settings.destinationSelectionInitialized
        : destination !== null,
  };
}

// =====================================================
// SHARED BILL
// =====================================================

export function saveSharedBill(
  shareId: string,
  payload: SharedBillPayload
): boolean {
  if (typeof window === "undefined") return false;

  try {
    const existingBill = getSharedBill(shareId);

    const normalizedPayload: SharedBillPayload = {
      ...payload,
      status:
        payload.status ??
        existingBill?.status ??
        "Active",
      paymentSettings: normalizePaymentSettings(
        payload.paymentSettings
      ),
    };

    localStorage.setItem(
      `${STORAGE_PREFIX}${shareId}`,
      JSON.stringify(normalizedPayload)
    );

    return true;
  } catch (error) {
    console.error("Failed to save shared bill:", error);
    return false;
  }
}

export function getSharedBill(
  shareId: string
): SharedBillPayload | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = localStorage.getItem(
      `${STORAGE_PREFIX}${shareId}`
    );

    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<SharedBillPayload>;

    if (
      !parsed.billInfo ||
      typeof parsed.billInfo.billTitle !== "string" ||
      !Array.isArray(parsed.participants)
    ) {
      return null;
    }

    return {
      billInfo: parsed.billInfo as SharedBillInfo,
      participants: parsed.participants,
      items: Array.isArray(parsed.items) ? parsed.items : [],
      charges: parsed.charges ?? null,
      paymentSettings: normalizePaymentSettings(
        parsed.paymentSettings
      ),
      createdAt:
        typeof parsed.createdAt === "string"
          ? parsed.createdAt
          : new Date().toISOString(),
      status: parsed.status ?? "Active",
    };
  } catch (error) {
    console.error("Failed to read shared bill:", error);
    return null;
  }
}

export function getAllSharedBills(): StoredSharedBill[] {
  if (typeof window === "undefined") return [];

  const bills: StoredSharedBill[] = [];

  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);

      if (!key || !key.startsWith(STORAGE_PREFIX)) continue;

      const shareId = key.slice(STORAGE_PREFIX.length);
      const payload = getSharedBill(shareId);

      if (payload) {
        bills.push({
          shareId,
          payload,
        });
      }
    }
  } catch (error) {
    console.error("Failed to read shared bills:", error);
  }

  return bills.sort(
    (a, b) =>
      new Date(b.payload.createdAt).getTime() -
      new Date(a.payload.createdAt).getTime()
  );
}

export function updateSharedBillStatus(
  shareId: string,
  status: BillLifecycleStatus
): boolean {
  const bill = getSharedBill(shareId);

  if (!bill) return false;

  return saveSharedBill(shareId, {
    ...bill,
    status,
  });
}

export function deleteSharedBill(shareId: string): boolean {
  if (typeof window === "undefined") return false;

  try {
    deletePaymentDataForBill(shareId);

    localStorage.removeItem(
      `${STORAGE_PREFIX}${shareId}`
    );

    return true;
  } catch (error) {
    console.error("Failed to delete shared bill:", error);
    return false;
  }
}

// =====================================================
// DRAFT BILL
// =====================================================

function isDraftBillStep(value: unknown): value is DraftBillStep {
  return (
    value === "bill-info" ||
    value === "image-preview" ||
    value === "scan-review" ||
    value === "bill-participants" ||
    value === "bill-items" ||
    value === "ocr-items" ||
    value === "bill-review"
  );
}

function normalizeDraftFlowMode(
  value: unknown,
  parsedReceipt: DraftParsedReceipt | null,
  lastStep: unknown
): BillFlowMode {
  // Mode yang sudah tersimpan selalu menjadi sumber utama.
  if (value === "ocr" || value === "manual") {
    return value;
  }

  // Kompatibilitas draft OCR versi lama.
  if (
    parsedReceipt ||
    lastStep === "image-preview" ||
    lastStep === "scan-review" ||
    lastStep === "ocr-items"
  ) {
    return "ocr";
  }

  return "manual";
}

function normalizeParsedReceipt(
  value: unknown
): DraftParsedReceipt | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const receipt = value as Partial<DraftParsedReceipt>;

  // Draft lama menyimpan Catatan Hasil AI di properti "notes".
  const aiNotes =
    typeof receipt.aiNotes === "string"
      ? receipt.aiNotes
      : typeof receipt.notes === "string"
        ? receipt.notes
        : "";

  return {
    ...receipt,
    rawText: typeof receipt.rawText === "string"
      ? receipt.rawText
      : "",
    merchant: typeof receipt.merchant === "string"
      ? receipt.merchant
      : "",
    date: typeof receipt.date === "string"
      ? receipt.date
      : "",
    items: Array.isArray(receipt.items)
      ? receipt.items
      : [],
    aiNotes,
    notes: aiNotes,
  } as DraftParsedReceipt;
}

export function createDraftBill(
  flowMode: BillFlowMode = "manual"
): DraftBillPayload {
  if (typeof window === "undefined") {
    throw new Error("Draft bill can only be created in the browser.");
  }

  if (!currentDraftOwnerId) {
    throw new Error("Organizer session is not ready.");
  }

  const now = new Date().toISOString();

  const draft: DraftBillPayload = {
    draftId: crypto.randomUUID(),
    ownerId: currentDraftOwnerId,
    status: "Draft",
    flowMode,
    billInfo: {
      date: "",
      billTitle: "",
      merchant: "",
      notes: "",
    },
    participants: [],
    items: [],
    ocrSplitEvenly: false,
    formSplitEvenly: false,
    charges: null,
    formItemsDraft: [],
    formChargesDraft: null,
    paymentSettings: {
      ...DEFAULT_PAYMENT_SETTINGS,
    },
    lastStep: flowMode === "ocr"
      ? "image-preview"
      : "bill-info",
    createdAt: now,
    updatedAt: now,
  };

  localStorage.setItem(
    `${DRAFT_STORAGE_PREFIX}${draft.draftId}`,
    JSON.stringify(draft)
  );

  setActiveDraftId(draft.draftId);

  return draft;
}

export function getDraftBill(
  draftId: string
): DraftBillPayload | null {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return null;
  }

  try {
    const raw = localStorage.getItem(
      `${DRAFT_STORAGE_PREFIX}${draftId}`
    );

    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<DraftBillPayload>;

    if (
      parsed.draftId !== draftId ||
      parsed.status !== "Draft" ||
      parsed.ownerId !== currentDraftOwnerId
    ) {
      return null;
    }

    const parsedReceipt = normalizeParsedReceipt(
      parsed.parsedReceipt
    );

    const lastStep = isDraftBillStep(parsed.lastStep)
      ? parsed.lastStep
      : "bill-info";

    const flowMode = normalizeDraftFlowMode(
      parsed.flowMode,
      parsedReceipt,
      lastStep
    );

    return {
      draftId,
      ownerId: currentDraftOwnerId,
      status: "Draft",
      flowMode,
      billInfo: parsed.billInfo ?? {},
      participants: Array.isArray(parsed.participants)
        ? parsed.participants
        : [],
      items: Array.isArray(parsed.items)
        ? parsed.items
        : [],
      ocrSplitEvenly: parsed.ocrSplitEvenly === true,
      formSplitEvenly: parsed.formSplitEvenly === true,
      charges: parsed.charges ?? null,
      formItemsDraft: Array.isArray(parsed.formItemsDraft)
        ? parsed.formItemsDraft
        : [],
      formChargesDraft: parsed.formChargesDraft ?? null,
      paymentSettings: normalizePaymentSettings(
        parsed.paymentSettings
      ),
      lastStep,
      createdAt:
        typeof parsed.createdAt === "string"
          ? parsed.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
      parsedReceipt,
    };
  } catch (error) {
    console.error("Failed to read draft bill:", error);
    return null;
  }
}

export function updateDraftBill(
  draftId: string,
  updates: Partial<DraftBillPayload>
): DraftBillPayload | null {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return null;
  }

  const existingDraft = getDraftBill(draftId);

  if (!existingDraft) return null;

  const updatedDraft: DraftBillPayload = {
    ...existingDraft,
    ...updates,
    ownerId: existingDraft.ownerId,
    paymentSettings: normalizePaymentSettings(
      updates.paymentSettings
        ? {
            ...existingDraft.paymentSettings,
            ...updates.paymentSettings,
          }
        : existingDraft.paymentSettings
    ),
    draftId: existingDraft.draftId,
    status: "Draft",
    createdAt: existingDraft.createdAt,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(
      `${DRAFT_STORAGE_PREFIX}${draftId}`,
      JSON.stringify(updatedDraft)
    );

    queueDraft(updatedDraft);
    return updatedDraft;
  } catch (error) {
    console.error("Failed to update draft bill:", error);
    return null;
  }
}

export function getAllDraftBills(): DraftBillPayload[] {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return [];
  }

  const drafts: DraftBillPayload[] = [];

  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);

      if (!key?.startsWith(DRAFT_STORAGE_PREFIX)) continue;

      const draftId = key.slice(DRAFT_STORAGE_PREFIX.length);
      const draft = getDraftBill(draftId);

      if (draft) drafts.push(draft);
    }
  } catch (error) {
    console.error("Failed to read draft bills:", error);
  }

  return drafts.sort(
    (a, b) =>
      new Date(b.updatedAt).getTime() -
      new Date(a.updatedAt).getTime()
  );
}

export function deleteDraftBill(draftId: string): boolean {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return false;
  }

  try {
    // Jangan izinkan akun lain menghapus draft ini.
    const existingDraft = getDraftBill(draftId);

    if (!existingDraft) return false;

    localStorage.removeItem(
      `${DRAFT_STORAGE_PREFIX}${draftId}`
    );

    queueDraft(existingDraft, true);
    clearActiveDraftId(draftId);

    void deleteDraftReceiptFile(draftId);

    return true;
  } catch (error) {
    console.error("Failed to delete draft bill:", error);
    return false;
  }
}



// =====================================================
// ACCOUNT PAYMENT DESTINATIONS
// =====================================================

function getAccountPaymentDestinationsKey(
  ownerId: string
): string {
  return `lunas:account:payment-destinations:${encodeURIComponent(
    ownerId
  )}`;
}

function readPaymentDestinationsForOwner(
  ownerId: string
): PaymentDestination[] {
  if (typeof window === "undefined" || !ownerId) {
    return [];
  }

  try {
    const raw = localStorage.getItem(
      getAccountPaymentDestinationsKey(ownerId)
    );

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is PaymentDestination =>
        isLegacyPaymentDestination(item) ||
        isStructuredPaymentDestination(item)
    );
  } catch (error) {
    console.error(
      "[LUNAS] Failed to read payment destinations:",
      error
    );

    return [];
  }
}

function writePaymentDestinationsForOwner(
  ownerId: string,
  destinations: PaymentDestination[]
): boolean {
  if (typeof window === "undefined" || !ownerId) {
    return false;
  }

  try {
    localStorage.setItem(
      getAccountPaymentDestinationsKey(ownerId),
      JSON.stringify(destinations)
    );

    return true;
  } catch (error) {
    console.error(
      "[LUNAS] Failed to write payment destinations:",
      error
    );

    return false;
  }
}

function isLegacyPaymentDestination(
  item: unknown
): item is LegacyPaymentDestination {
  if (!item || typeof item !== "object") return false;

  const destination = item as Record<string, unknown>;

  return (
    typeof destination.id === "string" &&
    typeof destination.details === "string"
  );
}

function isStructuredPaymentDestination(
  item: unknown
): item is StructuredPaymentDestination {
  if (!item || typeof item !== "object") return false;

  const destination = item as Record<string, unknown>;

  return (
    typeof destination.id === "string" &&
    (destination.type === "Bank" ||
      destination.type === "E-Wallet") &&
    typeof destination.provider === "string" &&
    typeof destination.accountNumber === "string" &&
    typeof destination.accountHolderName === "string" &&
    typeof destination.isDefault === "boolean"
  );
}

function normalizeDestinationValue(
  value: string
): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function getPaymentDestinationIdentity(
  destination: PaymentDestination
): string {
  if (isStructuredPaymentDestination(destination)) {
    return [
      "structured",
      destination.type,
      destination.provider,
      destination.accountNumber,
      destination.accountHolderName,
    ]
      .map(normalizeDestinationValue)
      .join("|");
  }

  return [
    "legacy",
    normalizeDestinationValue(destination.details),
  ].join("|");
}

function normalizePaymentDestinationDefaults(
  destinations: PaymentDestination[],
  preferredDefaultId?: string
): PaymentDestination[] {
  const structuredDestinations = destinations.filter(
    isStructuredPaymentDestination
  );

  if (structuredDestinations.length === 0) {
    return destinations;
  }

  const defaultDestination =
    structuredDestinations.find(
      (item) => item.id === preferredDefaultId
    ) ??
    structuredDestinations.find(
      (item) => item.isDefault
    ) ??
    structuredDestinations[0];

  return destinations.map((destination) => {
    if (!isStructuredPaymentDestination(destination)) {
      return destination;
    }

    return {
      ...destination,
      isDefault: destination.id === defaultDestination.id,
    };
  });
}

// =====================================================
// MERGE GUEST PAYMENT DESTINATIONS
// =====================================================

function mergeAccountPaymentDestinations(
  sourceUserId: string,
  targetUserId: string
): boolean {
  if (
    typeof window === "undefined" ||
    !sourceUserId ||
    !targetUserId
  ) {
    return false;
  }

  if (sourceUserId === targetUserId) {
    return true;
  }

  try {
    const sourceDestinations =
      readPaymentDestinationsForOwner(sourceUserId);

    const targetDestinations =
      readPaymentDestinationsForOwner(targetUserId);

    // Data target menjadi prioritas.
    // Data source hanya ditambahkan jika belum ada.
    const mergedDestinations = [...targetDestinations];

    const existingIdentities = new Set(
      mergedDestinations.map(
        getPaymentDestinationIdentity
      )
    );

    for (const sourceDestination of sourceDestinations) {
      const identity = getPaymentDestinationIdentity(
        sourceDestination
      );

      if (existingIdentities.has(identity)) {
        continue;
      }

      mergedDestinations.push(sourceDestination);
      existingIdentities.add(identity);
    }

    // Default milik target dipertahankan jika tersedia.
    // Jika target belum memiliki Default, gunakan Default source.
    const targetDefault = targetDestinations.find(
      (destination) =>
        isStructuredPaymentDestination(destination) &&
        destination.isDefault
    );

    const sourceDefault = sourceDestinations.find(
      (destination) =>
        isStructuredPaymentDestination(destination) &&
        destination.isDefault
    );

    const preferredDefaultId =
      targetDefault?.id ?? sourceDefault?.id;

    const normalizedDestinations =
      normalizePaymentDestinationDefaults(
        mergedDestinations,
        preferredDefaultId
      );

    // Tulis target terlebih dahulu.
    // Data source tidak dihapus agar retry tetap aman.
    const saved = writePaymentDestinationsForOwner(
      targetUserId,
      normalizedDestinations
    );

    if (!saved) return false;

    // Verifikasi hasil penulisan.
    const verifiedDestinations =
      readPaymentDestinationsForOwner(targetUserId);

    if (
      verifiedDestinations.length !==
      normalizedDestinations.length
    ) {
      return false;
    }

    return true;
  } catch (error) {
    console.error(
      "[LUNAS] Failed to merge payment destinations:",
      error
    );

    return false;
  }
}

// =====================================================
// ACCOUNT PAYMENT DESTINATIONS - PUBLIC API
// =====================================================

export function getAccountPaymentDestinations(): PaymentDestination[] {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return [];
  }

  return readPaymentDestinationsForOwner(
    currentDraftOwnerId
  );
}

export function getDefaultPaymentDestination():
  | StructuredPaymentDestination
  | null {
  const destinations = getAccountPaymentDestinations();

  return (
    destinations.find(
      (destination): destination is StructuredPaymentDestination =>
        isStructuredPaymentDestination(destination) &&
        destination.isDefault
    ) ?? null
  );
}

export function saveAccountPaymentDestination(
  destination: PaymentDestination
): boolean {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return false;
  }

  try {
    const destinations = getAccountPaymentDestinations();

    const existingIndex = destinations.findIndex(
      (item) => item.id === destination.id
    );

    if (existingIndex >= 0) {
      destinations[existingIndex] = destination;
    } else {
      destinations.push(destination);
    }

    const structuredDestinations = destinations.filter(
      isStructuredPaymentDestination
    );

    if (structuredDestinations.length > 0) {
      const currentDefault = structuredDestinations.find(
        (item) => item.isDefault
      );

      const defaultId =
        currentDefault?.id ?? structuredDestinations[0].id;

      for (let index = 0; index < destinations.length; index++) {
        const item = destinations[index];

        if (isStructuredPaymentDestination(item)) {
          destinations[index] = {
            ...item,
            isDefault: item.id === defaultId,
          };
        }
      }
    }

    return writePaymentDestinationsForOwner(
      currentDraftOwnerId,
      destinations
    );
  } catch (error) {
    console.error(
      "[LUNAS] Failed to save payment destination:",
      error
    );

    return false;
  }
}

export function setDefaultPaymentDestination(
  destinationId: string
): boolean {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return false;
  }

  try {
    const destinations = getAccountPaymentDestinations();

    const targetExists = destinations.some(
      (item) =>
        item.id === destinationId &&
        isStructuredPaymentDestination(item)
    );

    if (!targetExists) return false;

    const updatedDestinations = destinations.map((item) => {
      if (!isStructuredPaymentDestination(item)) {
        return item;
      }

      return {
        ...item,
        isDefault: item.id === destinationId,
      };
    });

    return writePaymentDestinationsForOwner(
      currentDraftOwnerId,
      updatedDestinations
    );
  } catch (error) {
    console.error(
      "[LUNAS] Failed to set default payment destination:",
      error
    );

    return false;
  }
}

export function deleteAccountPaymentDestination(
  destinationId: string
): boolean {
  if (typeof window === "undefined" || !currentDraftOwnerId) {
    return false;
  }

  try {
    const destinations = getAccountPaymentDestinations();

    const target = destinations.find(
      (item) => item.id === destinationId
    );

    if (!target) return false;

    const remainingDestinations = destinations.filter(
      (item) => item.id !== destinationId
    );

    let preferredDefaultId: string | undefined;

    if (
      isStructuredPaymentDestination(target) &&
      target.isDefault
    ) {
      const nextDefault = remainingDestinations.find(
        isStructuredPaymentDestination
      );

      preferredDefaultId = nextDefault?.id;
    } else {
      preferredDefaultId = remainingDestinations.find(
        (item) =>
          isStructuredPaymentDestination(item) &&
          item.isDefault
      )?.id;
    }

    const normalizedDestinations =
      normalizePaymentDestinationDefaults(
        remainingDestinations,
        preferredDefaultId
      );

    return writePaymentDestinationsForOwner(
      currentDraftOwnerId,
      normalizedDestinations
    );
  } catch (error) {
    console.error(
      "[LUNAS] Failed to delete payment destination:",
      error
    );

    return false;
  }
}
