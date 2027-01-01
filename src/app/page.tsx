
"use client";
import { localToday, validBillDate } from "@/features/bill/lib/billDate";


import { setDraftAccount, syncDrafts } from "@/features/bill/lib/draftSync";
import { useCallback, useEffect, useState } from "react";

import { useOrganizerAuth } from "@/features/auth/hooks/useOrganizerAuth";

import Groups from "@/features/groups/Groups";
import {Skeleton} from "@/components/layout/Surface";

import Support, { askSupport } from "@/features/reports/Support";
import HomeScreen from "@/features/home/components/HomeScreen";
import AuthScreen from "@/features/auth/components/AuthScreen";
import ActivityScreen from "@/features/activity/components/ActivityScreen";
import HistoryScreen from "@/features/history/components/HistoryScreen";
import AccountScreen from "@/features/account/components/AccountScreen";
import PaymentSettingsScreen from "@/features/account/components/PaymentSettingsScreen";
import HelpSupportScreen from "@/features/account/components/HelpSupportScreen";

import ImagePreviewScreen from "@/features/scan/components/ImagePreviewScreen";
import ScanReviewScreen from "@/features/scan/components/ScanReviewScreen";
import OcrItemsAllocationScreen from "@/features/scan/components/OcrItemsAllocationScreen";

import BillInfoScreen, {
  type BillInfoData,
} from "@/app/bill/components/BillInfoScreen";

import ParticipantsScreen, {
  type Participant,
} from "@/app/bill/components/ParticipantsScreen";

import ItemsAllocationScreen, {
  type BillItem,
  type BillCharges,
  type DraftBillItem,
  type DraftCharges,
} from "@/app/bill/components/ItemsAllocationScreen";

import {
  createDraftBill,
  updateDraftBill,
  getDraftBill,
  deleteDraftBill,
  setActiveDraftId,
  getActiveDraftId,
  clearActiveDraftId,
  getDraftReceiptFile,
  saveDraftReceiptFile,
  setDraftOwnerId,
  claimLegacyDraftsForOwner,
  prepareGuestDraftMigration,
  cancelGuestDraftMigration,
  verifyAndMergeGuestDrafts,
  type DraftBillPayload,
  type DraftBillStep,
  type SharedBillPaymentSettings,
  type DraftParsedReceipt,
} from "@/features/bill/lib/sharedBillStorage";

import { createClient } from "@/lib/supabase/client";

import BillReviewScreen from "@/app/bill/components/BillReviewScreen";
import BillShareScreen from "@/app/bill/components/BillShareScreen";
import OrganizerBillDetailScreen from "@/app/bill/components/OrganizerBillDetailScreen";

import homeStyles from "@/features/home/components/HomeScreen.module.css";

type Screen =
  | "groups"
  | "home"
  | "activity"
  | "history"
  | "account"
  | "payment-settings"
  | "image-preview"
  | "scan-review"
  | "bill-info"
  | "bill-participants"
  | "bill-items"
  | "ocr-items"
  | "bill-review"
  | "bill-share"
  | "bill-detail"
  | "help-support";

type BillFlowMode = "manual" | "ocr";

async function startGoogleOAuth(): Promise<void> {
  const supabase = createClient();

  const redirectTo = new URL(
    "/auth/callback",
    window.location.origin
  ).toString();

  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: {prompt:"select_account"},
    },
  });

  if (error) {
    throw error;
  }
}

export default function App() {
  const {
    status: organizerAuthStatus,
    user: organizerUser,
    error: organizerAuthError,
    retry: retryOrganizerAuth,
    isAnonymous: isGuestOrganizer,
    isGoogleAuthenticated,
    hasOrganizerSession,
    displayName: googleUserName,
    email: googleUserEmail,
  } = useOrganizerAuth();

  const organizerUserId = organizerUser?.id ?? null;

  useEffect(() => {
    setDraftAccount(isGoogleAuthenticated ? organizerUserId : null);
    return () => setDraftAccount(null);
  }, [isGoogleAuthenticated, organizerUserId]);

  useEffect(() => {
    if (
      organizerAuthStatus === "ready" &&
      organizerUserId
    ) {
      setDraftOwnerId(organizerUserId);
    } else {
      setDraftOwnerId(null);
    }
  }, [organizerAuthStatus, organizerUserId]);

  const handleRetryGuestMigration = useCallback(async () => {
      if (!organizerUserId || isGuestOrganizer) {
          window.alert("Silakan login terlebih dahulu.");
          return;
      }

      try {
          const response = await fetch(
              "/api/auth/migration-ticket/retry",
              {
                  method: "POST",
                  credentials: "same-origin",
              },
          );

          const result = await response.json();

          if (!response.ok || result?.success !== true) {
              window.alert(
                  result?.message ??
                      "Migrasi belum berhasil. Silakan coba kembali.",
              );
              return;
          }

          const localMigrationSuccess =
              await verifyAndMergeGuestDrafts(organizerUserId);

          if (!localMigrationSuccess) {
              window.alert(
                  "Migrasi tagihan server berhasil, tetapi draft lokal belum berhasil dipindahkan. Jangan hapus data browser. Silakan muat ulang dan coba kembali.",
              );
              return;
          }

          window.alert(
              `Migrasi berhasil. ${result.data?.migratedBills ?? 0} tagihan berhasil dipindahkan.`,
          );

          window.location.reload();
      } catch (error) {
          console.error(
              "[LUNAS] Retry migration request failed:",
              error,
          );

          window.alert(
              "Tidak dapat menghubungi server. Periksa koneksi internet dan coba kembali.",
          );
      }
  }, [organizerUserId,isGuestOrganizer]);

  const [loginOpen,showLogin]=useState(false);
  const [showSettlement, setShowSettlement] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [fromBell,bell]=useState(false);const [intent,setIntent] = useState(()=>{
    if(typeof window==="undefined")return null;
    const code=window.location.hash.match(/^#join=([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i)?.[1];
    if(code)return code;
    return sessionStorage.getItem("lunas:group-login");
  });
  useEffect(()=>{
    const followInvitation=()=>{
      const code=window.location.hash.match(/^#join=([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i)?.[1];
      if(code){
        setGroupId("");
        setIntent(code);
      }
    };
    window.addEventListener("hashchange",followInvitation);
    return ()=>window.removeEventListener("hashchange",followInvitation);
  },[]);
  const [invite,setInvite]=useState("");
  const [skipDraft] = useState(()=>!!intent || (typeof window!=="undefined" && new URLSearchParams(window.location.search).get("activity")==="1"));
  const [screen, setScreen] = useState<Screen>("home");
  const openGroup = useCallback((id:string, settlement = false) => {
    setShowSettlement(settlement);
    setInvite("");
    setGroupId(id);
    if(!isGoogleAuthenticated){
      sessionStorage.setItem("lunas:group-login","groups");
      showLogin(true);
    }else setScreen("groups");
    window.scrollTo(0,0)
  }, [isGoogleAuthenticated]);
  useEffect(()=>{
    const go=()=>openGroup("");
    window.addEventListener("lunas:groups",go);
    return ()=>window.removeEventListener("lunas:groups",go);
  },[openGroup]);


  useEffect(() => {
    if (screen.startsWith("bill-") || ["image-preview", "scan-review", "ocr-items"].includes(screen)) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [screen]);

  const [billDraft, setBillDraft] =
    useState<DraftBillPayload | null>(null);

  const [billFlowMode, setBillFlowMode] =
    useState<BillFlowMode>("manual");

  const [isScanSourceOpen, setIsScanSourceOpen] =
    useState(false);

  // =====================================================
  // OCR MONTHLY QUOTA
  // =====================================================

  type OcrQuota = {
    remaining: number;
    limit: number;
  };

  const [ocrQuota, setOcrQuota] =
    useState<OcrQuota | null>(null);

  const [isOcrQuotaLoading, setIsOcrQuotaLoading] =
    useState(false);

  const [quotaMessage,setQuotaMessage]=useState("");const [isOcrQuotaError, setIsOcrQuotaError] = useState(false);

  const [selectedReceiptFile, setSelectedReceiptFile] =
    useState<File | null>(null);

  const [billCharges, setBillCharges] =
    useState<BillCharges | null>(null);

  const [billInfo, setBillInfo] =
    useState<BillInfoData | null>(null);

  const [billParticipants, setBillParticipants] =
    useState<Participant[]>([]);

  const [billItems, setBillItems] =
    useState<BillItem[]>([]);

  const [ocrSplitEvenly, setOcrSplitEvenly] = useState(false);

  const [billShareLink, setBillShareLink] =
    useState("");


  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);

  const [billDetailOrigin, setBillDetailOrigin] =
    useState<"activity" | "history">("history");

  // =====================================================
  // OPEN BILL FROM PUSH NOTIFICATION
  // =====================================================

  useEffect(() => {
      if (
          organizerAuthStatus !== "ready" ||
          !organizerUserId
      ) {
          return;
      }

      const url = new URL(window.location.href);
      if(intent && !url.searchParams.has("billId") && !url.searchParams.has("activity")){
        if(url.hash.startsWith("#join="))window.history.replaceState({},"",url.pathname+url.search);
        if(isGoogleAuthenticated)sessionStorage.removeItem("lunas:group-login");
        else sessionStorage.setItem("lunas:group-login",intent);
        queueMicrotask(()=>{
          setInvite(intent==="groups"?"":intent);
          setIntent(null);
          if(isGoogleAuthenticated)setScreen("groups");else showLogin(true)
        });
        return;
      }
      if (url.searchParams.get("activity")==="1") {
        url.searchParams.delete("activity");
        window.history.replaceState({}, "",url.href);
        queueMicrotask(()=>{bell(true);setScreen("activity")});
        return;
      }
      const billId = url.searchParams.get("billId");

      if (!billId) {
          return;
      }

      const UUID_PATTERN =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

      if (!UUID_PATTERN.test(billId)) {
          url.searchParams.delete("billId");

          window.history.replaceState(
              {},
              "",
              `${url.pathname}${url.search}${url.hash}`,
          );

          return;
      }

      queueMicrotask(()=>{
        setSelectedBillId(billId);
        setBillDetailOrigin("history");
        setScreen("bill-detail");
      });

      // Bersihkan parameter setelah diproses.
      url.searchParams.delete("billId");

      window.history.replaceState(
          {},
          "",
          `${url.pathname}${url.search}${url.hash}`,
      );
  }, [organizerAuthStatus, organizerUserId,intent,isGoogleAuthenticated]);

  const [isReturnHomeModalOpen, setIsReturnHomeModalOpen] =
    useState(false);

  // =====================================================
  // RESTORE ACTIVE DRAFT + LOCAL MIGRATION
  // =====================================================

  useEffect(() => {
    if (
      organizerAuthStatus !== "ready" ||
      !organizerUserId
    ) {
      return;
    }

    let cancelled = false;

    const initializeDraftStorage = async () => {
      // Tetapkan UID aktif sebelum mengakses draft.
      setDraftOwnerId(organizerUserId);

      // Draft legacy tanpa owner hanya boleh diklaim
      // ketika sesi aktif masih berupa Guest.
      if (isGuestOrganizer) {
        const claimed = claimLegacyDraftsForOwner(
          organizerUserId
        );

        if (!claimed) {
          console.error(
            "[LUNAS] Failed to claim legacy Guest drafts."
          );
        }
      }

      const params = new URLSearchParams(
        window.location.search
      );

      const authError = params.get("googleAuthError");

      const migrationSuccess =
        params.get("googleMigration") === "success";

      const migrationError = params.get(
        "googleMigrationError"
      );

      if (!isGuestOrganizer && !migrationError && !authError) {
        const migrated = await verifyAndMergeGuestDrafts(organizerUserId);
        if (cancelled) return;
        if (!migrated && migrationSuccess) {
          window.alert("Draf tamu masih tersimpan di browser ini. Muat ulang untuk mencoba lagi.");
          return;
        }
      }

      // Kegagalan OAuth selain konflik identitas.
      // Jangan hapus marker lokal atau migration ticket.

      if (authError) {
        params.delete("googleAuthError");

        const query = params.toString();

        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${query ? `?${query}` : ""}`
        );

        showLogin(true);

        window.alert(
          "Login belum berhasil. Draft Guest tetap tersimpan. Silakan coba kembali."
        );

        return;
      }

      if (migrationError) {
        // Jangan hapus marker lokal atau migration ticket.
        // Pengguna masih bisa mencoba migrasi kembali.

        if(window.confirm("Login berhasil, tetapi tagihan tamu belum dipindahkan. Coba pindahkan lagi?")) void handleRetryGuestMigration();
      }

      // Bersihkan parameter callback yang sudah diproses.
      if (migrationSuccess || migrationError) {
        params.delete("googleMigration");
        params.delete("googleMigrationError");

        const query = params.toString();

        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${query ? `?${query}` : ""}`
        );
      }

      if (isGoogleAuthenticated) {
        if (migrationSuccess) {
          const synced = await syncDrafts();
          if (cancelled) return;
          if (!synced) window.alert("Draf tetap tersimpan di browser ini. Buka Riwayat untuk mencoba sinkronisasi lagi.");
        } else void syncDrafts();
      }
      const activeDraftId = getActiveDraftId();

      if (!activeDraftId || skipDraft) return;

      const draft = getDraftBill(activeDraftId);

      if (!draft) {
        clearActiveDraftId(activeDraftId);
        return;
      }

      const receiptFile = await getDraftReceiptFile(
        draft.draftId
      );

      if (cancelled) return;

      setBillDraft(draft);
      setBillInfo(draft.billInfo as BillInfoData);

      setBillParticipants(
        draft.participants as Participant[]
      );

      setBillItems(draft.items as BillItem[]);
      setOcrSplitEvenly(draft.ocrSplitEvenly);

      setBillCharges(
        draft.charges as BillCharges | null
      );

      setSelectedReceiptFile(receiptFile);

      setBillFlowMode(
        receiptFile ? "ocr" : "manual"
      );

      setScreen(draft.lastStep ?? "bill-info");
    };

    void initializeDraftStorage();

    return () => {
      cancelled = true;
    };
  }, [
    organizerAuthStatus,
    organizerUserId,
    isGuestOrganizer,
    handleRetryGuestMigration,
    isGoogleAuthenticated,
    skipDraft,
  ]);

  // =====================================================
  // DRAFT STEP MANAGEMENT
  // =====================================================

  const navigateToDraftStep = (step: DraftBillStep) => {
    const draftId = billDraft?.draftId;

    if (draftId) {
      const saved = updateDraftBill(draftId, {
        lastStep: step,
      });

      if (!saved) {
        window.alert(
          "Posisi terakhir tagihan gagal disimpan. Coba kembali."
        );
        return;
      }

      setBillDraft(saved);
    }

    setScreen(step);
  };

  // =====================================================
  // OCR QUOTA MANAGEMENT
  // =====================================================

  const fetchOcrQuota = useCallback(async () => {
    if (!isGoogleAuthenticated) {
      setOcrQuota(null);
      setIsOcrQuotaLoading(false);
      return;
    }

    setIsOcrQuotaLoading(true);
    setIsOcrQuotaError(false);

    try {
      const response = await fetch("/api/ocr/quota", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });

      const result = await response.json();

      if (
        !response.ok ||
        result?.success !== true ||
        typeof result.data?.remaining !== "number" ||
        typeof result.data?.limit !== "number"
      ) {
        throw new Error(
          result?.error?.message ??
            "Gagal mengambil informasi kuota OCR."
        );
      }

      setOcrQuota({
        remaining: result.data.remaining,
        limit: result.data.limit,
      });
      setIsOcrQuotaError(false);
    } catch (error) {
      console.error("[LUNAS] Failed to fetch OCR quota:", error);
      setOcrQuota(null);
      setQuotaMessage(error instanceof Error && error.message.startsWith("Kuota")?error.message:"Pemeriksaan kuota belum berhasil. Cek koneksi atau coba lagi.");setIsOcrQuotaError(true);
    } finally {
      setIsOcrQuotaLoading(false);
    }
  }, [isGoogleAuthenticated]);

  useEffect(() => {
    if (!isScanSourceOpen) return;

    const timer = setTimeout(fetchOcrQuota,0);
    return ()=>clearTimeout(timer);
  }, [isScanSourceOpen, fetchOcrQuota]);

  // =====================================================
  // SCAN RECEIPT FLOW
  // =====================================================

  const handleScanReceipt = () => {
    setBillFlowMode("ocr");

    setBillDraft(null);
    setBillInfo(null);
    setBillParticipants([]);
    setBillItems([]);
    setOcrSplitEvenly(false);
    setBillCharges(null);
    setBillShareLink("");
    setSelectedBillId(null);
    setSelectedReceiptFile(null);

    if (isGoogleAuthenticated) {
      setIsScanSourceOpen(true);
      return;
    }

    showLogin(true);
  };

  const handleGoogleLogin = async (email?:string) => {
    if (!organizerUserId || !isGuestOrganizer) {
      window.alert(
        "Sesi Guest tidak valid. Silakan muat ulang aplikasi dan coba kembali."
      );
      return;
    }

    try {
      // 1. Pastikan owner lokal adalah UID Guest aktif.
      setDraftOwnerId(organizerUserId);

      // 2. Siapkan draft lokal Guest untuk migrasi.
      const localDraftPrepared =
        prepareGuestDraftMigration(organizerUserId);

      if (!localDraftPrepared) {
        window.alert(
          "Draft lokal gagal disiapkan untuk migrasi. Silakan coba kembali."
        );
        return;
      }

      // 3. Buat migration ticket sebelum OAuth.
      const ticketResponse = await fetch(
        "/api/auth/migration-ticket",
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
        }
      );

      const ticketResult = await ticketResponse.json();

      if (!ticketResponse.ok || !ticketResult?.success) {
        cancelGuestDraftMigration();

        window.alert(
          ticketResult?.message ??
            "Gagal menyiapkan migrasi akun. Silakan coba kembali."
        );
        return;
      }

      if(email){
const {error}=await createClient().auth.signInWithOtp({email,options:{shouldCreateUser:true,emailRedirectTo:new URL("/auth/callback",window.location.origin).href}})
if(error)throw error
return true;
}
      await startGoogleOAuth();
    } catch (error) {
      cancelGuestDraftMigration();

      console.error(
        "[LUNAS] Google authentication error:",
        error
      );

      window.alert(
        "Login gagal dimulai. Draft Guest tetap tersimpan. Silakan coba kembali."
      );
    }
  };

  const handleProfileLogin = () => {
    showLogin(true);
  };

  const handleLogout = async () => {
    try {
      const supabase = createClient();

      await syncDrafts();
      const { error } = await supabase.auth.signOut({
        scope: "local",
      });

      if (error) throw error;
      setDraftOwnerId(null);

      // Kembali ke Home.
      // Hook useOrganizerAuth akan membuat sesi Guest baru.
      setScreen("home");
    } catch (error) {
      console.error("[LUNAS] Logout failed:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Gagal keluar dari akun. Silakan coba kembali."
      );
    }
  };

  const handleCloseScanSource = () => {
    setIsScanSourceOpen(false);
    setScreen("home");
  };

  const handleReceiptSelected = async (file: File) => {
    let draft = billDraft;

    // Gunakan draft OCR yang sedang aktif jika pengguna mengganti foto.
    if (!draft || billFlowMode !== "ocr") {
      draft = createDraftBill("ocr");
    }

    if (!draft) {
      window.alert(
        "Draft gagal dibuat. Periksa penyimpanan browser dan coba kembali."
      );
      return;
    }

    setBillDraft(draft);
    setBillFlowMode("ocr");
    setActiveDraftId(draft.draftId);

    const imageSaved = await saveDraftReceiptFile(
      draft.draftId,
      file
    );

    if (!imageSaved) {
      window.alert(
        "Foto struk gagal disimpan. Periksa penyimpanan browser dan coba kembali."
      );
      return;
    }

    const savedDraft = updateDraftBill(draft.draftId, {
      lastStep: "image-preview",
    });

    if (!savedDraft) {
      window.alert(
        "Status draft gagal disimpan. Coba kembali."
      );
      return;
    }
    const resetDraft = updateDraftBill(draft.draftId, {
      parsedReceipt: null,
      billInfo: {
        date: localToday(),
        billTitle: "",
        merchant: "",
        notes: "",
      },
      participants: [],
      items: [],
      charges: null,
      ocrSplitEvenly: false,
      lastStep: "image-preview",
    });

    if (!resetDraft) {
      window.alert(
        "Draft gagal diperbarui. Silakan coba kembali.",
      );
      return;
    }

    draft = resetDraft;

    setBillInfo(null);
    setBillParticipants([]);
    setBillItems([]);
    setBillCharges(null);
    setOcrSplitEvenly(false);

    setBillDraft(resetDraft);

    setSelectedReceiptFile(file);
    setIsScanSourceOpen(false);
    setScreen("image-preview");
  };

  const handleParsedReceiptSaved = useCallback(
    (receipt: DraftParsedReceipt) => {
      const draftId = billDraft?.draftId;

      if (!draftId) return;

      const currentInfo = billDraft.billInfo as BillInfoData;

      const updatedInfo: BillInfoData = {
        ...currentInfo,
        merchant: receipt.merchant,
        billTitle: receipt.merchant.trim(),
        date: receipt.date,
        notes: currentInfo.notes ?? "",
      };

      const saved = updateDraftBill(draftId, {
        parsedReceipt: receipt,
        billInfo: updatedInfo,
        lastStep: "scan-review",
      });

      if (saved) {
        setBillDraft(saved);
        setBillInfo(updatedInfo);
      }
    },
    [billDraft],
  );

  const handleBillNoteChange = useCallback(
    (note: string) => {
      const draftId = billDraft?.draftId;
      if (!draftId) return;

      const currentInfo = billDraft.billInfo as BillInfoData;

      const updatedInfo: BillInfoData = {
        ...currentInfo,
        notes: note,
      };

      const saved = updateDraftBill(draftId, {
        billInfo: updatedInfo,
        lastStep: "scan-review",
      });

      if (saved) {
        setBillDraft(saved);
        setBillInfo(updatedInfo);
      }
    },
    [billDraft],
  );

  const handleOcrManualFallback = () => {
    const draftId = billDraft?.draftId;

    if (!draftId) {
      window.alert(
        "Draft tidak ditemukan. Silakan mulai kembali."
      );
      return;
    }

    const saved = updateDraftBill(draftId, {
      flowMode: "manual",
      billInfo: {
        date: localToday(),
        billTitle: "",
        merchant: "",
        notes: "",
      },
      participants: [],
      items: [],
      charges: null,
      parsedReceipt: null,
      lastStep: "bill-info",
    });

    if (!saved) {
      window.alert(
        "Draft gagal diperbarui. Silakan coba kembali."
      );
      return;
    }

    setBillDraft(saved);
    setBillFlowMode("manual");

    setBillInfo(null);
    setBillParticipants([]);
    setBillItems([]);
    setBillCharges(null);
    setOcrSplitEvenly(false);

    setScreen("bill-info");
  };

  const handleParsedReceiptContinue = (
    receipt: DraftParsedReceipt, participants:Participant[], selections:string[][],title:string,even:boolean,
  ) => {
    if (!billDraft) {
      window.alert(
        "Draft tidak ditemukan. Silakan mulai Scan Receipt kembali.",
      );
      return;
    }

    const subtotal = receipt.items.reduce(
      (sum, item) =>
        sum + item.unitPrice * item.quantity,
      0,
    );

    const toBillCharge = (
      charge: DraftParsedReceipt["tax"],
    ) => {
      const amount =
        charge.mode === "percentage"
          ? Math.round(subtotal * charge.value / 100)
          : Math.round(charge.value);

      return {
        mode: charge.mode,
        value: charge.value,
        amount,
      } as const;
    };

    const items: BillItem[] = receipt.items.map(
      (item,index) => ({
        id: crypto.randomUUID(),
        name: item.name.trim(),
        unitPrice: Math.round(item.unitPrice),
        quantity: Math.max(1, Math.round(item.quantity)),
        participantIds:selections[index],
allocations:selections[index].map((participantId,i)=>{const n=selections[index].length,v=Math.round(item.unitPrice)*Math.round(item.quantity);return {participantId,amount:Math.floor(v/n)+(i<v%n?1:0)}}),
      }),
    );

    const charges: BillCharges = {
      tax: toBillCharge(receipt.tax),
      serviceCharge: toBillCharge(receipt.serviceCharge),
      discount: toBillCharge(receipt.discount),
      taxTreatment:
        receipt.taxTreatment === "included"
          ? "included"
          : "excluded",
    };

    const info: BillInfoData = {
      date: receipt.date,
      billTitle:title.trim()||receipt.merchant.trim(),
      merchant: "",
      notes: "",
    };

    const saved = updateDraftBill(billDraft.draftId, {
      parsedReceipt: receipt,
      billInfo: info,
      items,
      charges,
      participants,
      ocrSplitEvenly: even,
      lastStep: "bill-review",
    });

    if (!saved) {
      window.alert(
        "Hasil AI gagal disimpan. Periksa penyimpanan browser dan coba kembali.",
      );
      return;
    }

    setBillDraft(saved);
    setBillInfo(info);
    setBillItems(items);
    setBillCharges(charges);
    setBillParticipants(participants);
    setOcrSplitEvenly(even);
    setBillFlowMode("ocr");

    setScreen("bill-review");
  };

  const handleReplaceReceiptImage = () => {
    setScreen("home");
    setIsScanSourceOpen(true);
  };

  // =====================================================
  // MANUAL BILL FLOW
  // =====================================================

  const handleManualBill = () => {
    const newDraft = createDraftBill("manual");

    if (!newDraft) {
      window.alert(
        "Draft gagal dibuat. Periksa penyimpanan browser dan coba kembali."
      );
      return;
    }

    setBillDraft(newDraft);
    setBillFlowMode("manual");

    setBillInfo(null);
    setBillParticipants([]);
    setBillItems([]);
    setOcrSplitEvenly(false);
    setBillCharges(null);
    setBillShareLink("");
    setSelectedBillId(null);

    setSelectedReceiptFile(null);
    setIsScanSourceOpen(false);

    setScreen("bill-info");
  };

  // =====================================================
  // OPEN EXISTING DRAFT FROM HISTORY
  // =====================================================

  const handleOpenDraft = async (historyDraft: DraftBillPayload) => {
    const draft = getDraftBill(historyDraft.draftId);

    if (!draft) {
      window.alert(
        "Draft tidak ditemukan atau sudah dihapus."
      );
      return;
    }

    const receiptFile = await getDraftReceiptFile(draft.draftId);

    setBillDraft(draft);
    setBillFlowMode(draft.flowMode);
    setActiveDraftId(draft.draftId);

    setBillInfo(draft.billInfo as BillInfoData);
    setBillParticipants(draft.participants as Participant[]);
    setBillItems(draft.items as BillItem[]);
    setOcrSplitEvenly(draft.ocrSplitEvenly);
    setBillCharges(draft.charges as BillCharges | null);

    setBillShareLink("");
    setSelectedBillId(null);
    setSelectedReceiptFile(receiptFile);
    setIsScanSourceOpen(false);

    const destination = draft.lastStep ?? (
      draft.flowMode === "ocr"
        ? draft.parsedReceipt
          ? "scan-review"
          : "image-preview"
        : "bill-info"
    );

    setScreen(destination);
  };

  // =====================================================
  // BILL INFO
  // =====================================================

  const handleBillInfoChange = (data: BillInfoData) => {
    setBillInfo(data);

    if (!billDraft) return;

    const saved = updateDraftBill(billDraft.draftId, {
      billInfo: data,
      lastStep: "bill-info",
    });

    if (saved) {
      setBillDraft(saved);
    }
  };

  const handleBillInfoContinue = (data: BillInfoData,participants:Participant[]) => {
    setBillInfo(data);setBillParticipants(participants);

    if (billDraft) {
      const saved = updateDraftBill(billDraft.draftId, {
        billInfo: data, participants,
        lastStep: "bill-items",
      });

      if (!saved) {
        window.alert(
          "Data tagihan gagal disimpan. Coba kembali."
        );
        return;
      }

      setBillDraft(saved);
    }

    setScreen("bill-items");
  };

  // =====================================================
  // PARTICIPANTS
  // =====================================================

  const handleParticipantsChange = useCallback(
    (participants: Participant[]) => {
      setBillParticipants(participants);

      const draftId = billDraft?.draftId;

      if (!draftId) return;

      const saved = updateDraftBill(draftId, {
        participants,
        lastStep: "bill-participants",
      });

      if (!saved) {
        console.error(
          "[LUNAS] Gagal menyimpan peserta:",
          draftId
        );
        return;
      }

      setBillDraft(saved);
    },
    [billDraft?.draftId]
  );

  const handleParticipantsContinue = (
    participants: Participant[]
  ) => {
    setBillParticipants(participants);

    if (billFlowMode === "manual" && billDraft) {
      const saved = updateDraftBill(billDraft.draftId, {
        participants,
        lastStep: "bill-items",
      });

      if (!saved) {
        window.alert(
          "Data peserta gagal disimpan. Coba kembali."
        );
        return;
      }

      setBillDraft(saved);
    }

    if (billFlowMode === "ocr") {
      if (billDraft) {
        const saved = updateDraftBill(billDraft.draftId, {
          participants,
          lastStep: "ocr-items",
        });

        if (!saved) {
          window.alert(
            "Data peserta gagal disimpan. Coba kembali."
          );
          return;
        }

        setBillDraft(saved);
      }

      setScreen("ocr-items");
      return;
    }

    setScreen("bill-items");
  };

  // =====================================================
  // ITEMS DRAFT
  // =====================================================

  const handleItemsDraftChange = useCallback(
    (data: {
      items: DraftBillItem[];
      charges: DraftCharges;
      splitEvenly: boolean;
    }) => {
      const draftId = billDraft?.draftId;

      if (!draftId || billFlowMode !== "manual") return;

      const saved = updateDraftBill(draftId, {
        formItemsDraft: data.items,
        formChargesDraft: data.charges,
        formSplitEvenly: data.splitEvenly,
        lastStep: "bill-items",
      });

      if (saved) {
        setBillDraft(saved);
      }
    },
    [billDraft?.draftId, billFlowMode]
  );

  const handleItemsContinue = (
    items: BillItem[],
    charges: BillCharges
  ) => {
    setBillItems(items);
    setBillCharges(charges);

    if (billDraft) {
      const saved = updateDraftBill(billDraft.draftId, {
        items,
        charges,
        lastStep: "bill-review",
      });

      if (!saved) {
        window.alert(
          "Data item dan biaya gagal disimpan. Coba kembali."
        );
        return;
      }

      setBillDraft(saved);
    }

    setScreen("bill-review");
  };

  // =====================================================
  // PAYMENT SETTINGS
  // =====================================================

  const handlePaymentSettingsChange = useCallback(
    (settings: SharedBillPaymentSettings) => {
      const draftId = billDraft?.draftId;

      if (!draftId) return;

      const saved = updateDraftBill(draftId, {
        paymentSettings: settings,
        lastStep: "bill-review",
      });

      if (saved) {
        setBillDraft(saved);
      }
    },
    [billDraft?.draftId],
  );
  // =====================================================
  // OCR ITEMS
  // =====================================================

  const handleOcrItemsDraftChange = useCallback(
    (
      items: BillItem[],
      isSplitEvenly: boolean
    ) => {
      setBillItems(items);
      setOcrSplitEvenly(isSplitEvenly);

      const draftId = billDraft?.draftId;

      if (!draftId || billFlowMode !== "ocr") return;

      const saved = updateDraftBill(draftId, {
        items,
        ocrSplitEvenly: isSplitEvenly,
        lastStep: "ocr-items",
      });

      if (!saved) {
        console.error(
          "[LUNAS] Gagal menyimpan alokasi OCR:",
          draftId
        );
      }
    },
    [billDraft?.draftId, billFlowMode]
  );

  const handleOcrItemsContinue = (
    items: BillItem[],
    charges: BillCharges
  ) => {
    setBillItems(items);
    setBillCharges(charges);

    if (billDraft) {
      const saved = updateDraftBill(billDraft.draftId, {
        items,
        charges,
        lastStep: "bill-review",
      });

      if (!saved) {
        window.alert(
          "Data pembagian item gagal disimpan. Coba kembali."
        );
        return;
      }

      setBillDraft(saved);
    }

    setScreen("bill-review");
  };

  // =====================================================
  // PUBLISH BILL
  // =====================================================

  const handleBillReviewContinue = async (
    paymentSettings: SharedBillPaymentSettings,
    resolvedCharges: BillCharges
  ) => {
    if (
      !billInfo ||
      billParticipants.length === 0
    ) {
      return;
    }

    if (!validBillDate(billInfo.date)) {
      window.alert("Lengkapi tanggal tagihan sebelum membagikan.");
      navigateToDraftStep(billFlowMode === "ocr" && selectedReceiptFile ? "scan-review" : "bill-info");
      return;
    }

    setBillCharges(resolvedCharges);

    if (billDraft) {
      const saved = updateDraftBill(billDraft.draftId, {
        charges: resolvedCharges,
        paymentSettings,
      });

      if (!saved) {
        window.alert(
          "Perubahan biaya gagal disimpan. Coba kembali."
        );
        return;
      }

      setBillDraft(saved);
    }

    try {
      const response = await fetch("/api/organizer/bills", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          billTitle: billInfo.billTitle,
          billDate: billInfo.date,
          merchant: billInfo.merchant || null,
          notes: billInfo.notes || null,
          participants: billParticipants,
          items: billItems,
          splitEvenlyEnabled:
            billFlowMode === "ocr"
              ? ocrSplitEvenly
              : billDraft?.formSplitEvenly === true,
          proofRequired: paymentSettings.requirePaymentProof,
          charges: {
            taxAmount: resolvedCharges.tax.amount,
            taxTreatment:
              resolvedCharges.taxTreatment === "included"
                ? "included"
                : "excluded",
            serviceChargeAmount: resolvedCharges.serviceCharge.amount,
            discountAmount: resolvedCharges.discount.amount,
          },
          paymentDestination: paymentSettings.destination,
        }),
      });

      const result = await response.json();

      if (
        !response.ok ||
        !result.success ||
        typeof result.data?.shareToken !== "string" ||
        typeof result.data?.billId !== "string"
      ) {
        window.alert(
          result.error?.message ??
            "Tagihan gagal dipublikasikan. Silakan coba kembali."
        );
        return;
      }

      const shareToken = result.data.shareToken;
      const billId = result.data.billId;

      const generatedLink =
        `${window.location.origin}/bill/${shareToken}`;

      // Hapus draft hanya setelah publish database berhasil.
      if (billDraft) {
        const deleted = deleteDraftBill(billDraft.draftId);

        if (!deleted) {
          console.error(
            "[LUNAS] Tagihan berhasil dipublikasikan, tetapi Draft lama gagal dihapus."
          );
        }

        setBillDraft(null);
      }

      setSelectedReceiptFile(null);
      setBillShareLink(generatedLink);
      setSelectedBillId(billId);
      setScreen("bill-share");
      askSupport();
    } catch (error) {
      console.error("[LUNAS] Publish bill failed:", error);

      window.alert(
        "Terjadi kesalahan saat menghubungkan ke server. Silakan coba kembali."
      );
    }
  };

  const handleResumeActiveDraft = async () => {
    const activeDraftId =
      billDraft?.draftId ?? getActiveDraftId();

    if (!activeDraftId) {
      setIsReturnHomeModalOpen(false);
      setScreen("home");
      return;
    }

  const draft = getDraftBill(activeDraftId);

  if (!draft) {
    clearActiveDraftId(activeDraftId);
    setBillDraft(null);
    setIsReturnHomeModalOpen(false);
    setScreen("home");
    return;
  }

  setIsReturnHomeModalOpen(false);

  const receiptFile = await getDraftReceiptFile(
    draft.draftId
  );

  setActiveDraftId(draft.draftId);

  setBillDraft(draft);
  setBillInfo(draft.billInfo as BillInfoData);
  setBillParticipants(
    draft.participants as Participant[]
  );
  setBillItems(draft.items as BillItem[]);
  setOcrSplitEvenly(draft.ocrSplitEvenly);
  setBillCharges(draft.charges as BillCharges | null);

  setSelectedReceiptFile(receiptFile);

  setBillFlowMode(draft.flowMode);

  // Langsung kembali ke halaman terakhir yang tersimpan.
  setScreen(
    draft.lastStep ??
      (
        draft.flowMode === "ocr"
          ? draft.parsedReceipt
            ? "scan-review"
            : "image-preview"
          : "bill-info"
      )
  );
};

  // =====================================================
  // NAVIGATION
  // =====================================================

  const handleHomeClick = () => {
    const draftId =
      billDraft?.draftId ?? getActiveDraftId();

    const draft = draftId
      ? getDraftBill(draftId)
      : null;

    if (draft) {
      setBillDraft(draft);
      setIsReturnHomeModalOpen(true);
      return;
    }

    if (draftId) {
      clearActiveDraftId(draftId);
    }

    setIsReturnHomeModalOpen(false);
    setScreen("home");
  };

  const handleActivityClick = () => {bell(false);
    setScreen("activity");
  };

  const handleHistoryClick = () => {
    setScreen("history");
  };

  const handleProfileClick = () => {
    window.scrollTo(0,0);setScreen("account");
  };

  const handlePaymentSettingsClick = () => {
    window.scrollTo(0,0);setScreen("payment-settings");
  };

  const handleHelpSupportClick = () => {
    window.scrollTo(0,0);setScreen("help-support");
  };

  const handleOpenBill = (
    billId: string,
    origin: "activity" | "history" = "history"
  ) => {
    setSelectedBillId(billId);
    setBillDetailOrigin(origin);
    setScreen("bill-detail");
  };

  // =====================================================
  // RENDER
  // =====================================================

// =====================================================
// ORGANIZER AUTH GATE
// =====================================================

if (organizerAuthStatus === "loading") return <Skeleton home/>;

if (organizerAuthStatus === "error") {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        textAlign: "center",
      }}
    >
      <div>
        <h1>Gagal menyiapkan sesi</h1>

        <p role="alert">
          {organizerAuthError ??
            "Terjadi kesalahan saat menyiapkan sesi Organizer."}
        </p>

        <button
          type="button"
          onClick={retryOrganizerAuth}
        >
          Coba Lagi
        </button>
      </div>
    </main>
  );
}

  return (
    <>
      <Support/>
      {screen === "home" && (
        <HomeScreen accountId={isGoogleAuthenticated ? organizerUserId : null} onOpenGroup={openGroup} onBell={()=>{bell(true);setScreen("activity")}}
          displayName={isGoogleAuthenticated?googleUserName:"Tamu"}
          loginOpen={loginOpen}
          onGroups={()=>openGroup("")}
          onScanReceipt={handleScanReceipt}
          onManualBill={handleManualBill}
          isScanSourceOpen={isScanSourceOpen}
          onCloseScanSource={handleCloseScanSource}
          onSelectReceipt={handleReceiptSelected}
          onActivityClick={handleActivityClick}
          onHistoryClick={handleHistoryClick}
          onProfileClick={handleProfileClick}
          ocrQuota={ocrQuota}
          isOcrQuotaLoading={isOcrQuotaLoading}
          isOcrQuotaError={isOcrQuotaError} onRetryQuota={fetchOcrQuota} quotaMessage={quotaMessage}
        />
      )}

      {screen==="groups"&&isGoogleAuthenticated&&<Groups settlement={showSettlement && !!groupId} accountName={googleUserName} key={organizerUserId+":"+invite} initial={groupId} invite={invite} onHomeClick={handleHomeClick} onHistoryClick={handleHistoryClick} onActivityClick={handleActivityClick} onProfileClick={handleProfileClick}/>}
      {/* ACTIVITY */}
      {screen === "activity" && (
        <ActivityScreen notifications={fromBell} key={organizerUserId} openGroup={openGroup}
          onHomeClick={handleHomeClick}
          onHistoryClick={handleHistoryClick}
          onProfileClick={handleProfileClick}
          onOpenBill={(billId) => handleOpenBill(billId, "activity")}
        />
      )}

      {/* HISTORY */}
      {screen === "history" && (
        <HistoryScreen key={organizerUserId}
          onHomeClick={handleHomeClick}
          onActivityClick={handleActivityClick}
          onOpenDraft={handleOpenDraft}
          onOpenBill={handleOpenBill}
          onProfileClick={handleProfileClick}
        />
      )}

      {/* ACCOUNT / PROFILE */}
      {screen === "account" && (
        <AccountScreen
          onHomeClick={handleHomeClick}
          onHistoryClick={handleHistoryClick}
          onActivityClick={handleActivityClick}
          onPaymentSettingsClick={handlePaymentSettingsClick}
          onHelpSupportClick={handleHelpSupportClick}
          onLoginClick={handleProfileLogin}
          onLogout={handleLogout}
          userName={
            isGoogleAuthenticated
              ? googleUserName
              : "Pengguna LUNAS"
          }
          userEmail={
            isGoogleAuthenticated
              ? googleUserEmail
              : ""
          }
          isGoogleAuthenticated={isGoogleAuthenticated}
        />
      )}

      {/* PAYMENT SETTINGS */}
      {screen === "payment-settings" && (
        <PaymentSettingsScreen
          onHomeClick={handleHomeClick}
          onHistoryClick={handleHistoryClick}
          onActivityClick={handleActivityClick}
          onProfileClick={handleProfileClick}
        />
      )}

      {/* HELP & SUPPORT / FAQ */}
      {screen === "help-support" && (
        <HelpSupportScreen
          onHomeClick={handleHomeClick}
          onHistoryClick={handleHistoryClick}
          onActivityClick={handleActivityClick}
          onProfileClick={handleProfileClick}
        />
      )}

      {/* AUTH */}
      {loginOpen && !isGoogleAuthenticated && (
        <AuthScreen
          onBack={()=>{sessionStorage.removeItem("lunas:group-login");showLogin(false)}}
          onGoogleLogin={handleGoogleLogin}
        />
      )}

      {/* SCR-01 IMAGE PREVIEW */}
      {selectedReceiptFile &&
        screen === "image-preview" && (
          <ImagePreviewScreen
            receiptFile={selectedReceiptFile}
            onHomeClick={handleHomeClick}
            onHistoryClick={handleHistoryClick}
            onActivityClick={handleActivityClick}
            onProfileClick={handleProfileClick}
            onBack={() => {
              setSelectedReceiptFile(null);
              setScreen("home");
            }}
            onContinue={(file) => {
              setSelectedReceiptFile(file);
              navigateToDraftStep("scan-review");
            }}
            onReplaceImage={handleReplaceReceiptImage}
          />
        )}

      {/* SCAN & REVIEW STRUK */}
      {selectedReceiptFile &&
        billFlowMode === "ocr" &&
        screen === "scan-review" && (
          <ScanReviewScreen initialEven={ocrSplitEvenly} initialPeople={billParticipants} accountName={isGoogleAuthenticated?googleUserName:""} initialSelections={billItems.map(x=>x.participantIds)} initialTitle={billInfo?.billTitle||""}
            receiptFile={selectedReceiptFile}
            initialParsedReceipt={billDraft?.parsedReceipt ?? null}
            initialBillNote={
              (billDraft?.billInfo as BillInfoData | undefined)?.notes ?? ""
            }
            onBillNoteChange={handleBillNoteChange}
            onHomeClick={handleHomeClick}
            onHistoryClick={handleHistoryClick}
            onActivityClick={handleActivityClick}
            onProfileClick={handleProfileClick}
            onBack={() => {
              setSelectedReceiptFile(null);
              setScreen("home");
            }}
            onReplaceImage={handleReplaceReceiptImage}
            onManualFallback={handleOcrManualFallback}
            onContinue={handleParsedReceiptContinue}
            onParsedReceipt={handleParsedReceiptSaved}
          />
        )}

      {/* BIL-01 MANUAL */}
      {screen === "bill-info" && (
        <BillInfoScreen initialPeople={billParticipants} accountName={isGoogleAuthenticated?googleUserName:""}
          initialData={billDraft?.billInfo}
          onChange={handleBillInfoChange}
          onHomeClick={handleHomeClick}
          onHistoryClick={handleHistoryClick}
          onActivityClick={handleActivityClick}
          onProfileClick={handleProfileClick}
          onBack={handleHomeClick}
          onContinue={handleBillInfoContinue}
        />
      )}

      {/* BIL-02 PARTICIPANTS */}
      {screen === "bill-participants" && (
        <ParticipantsScreen
          initialOrganizerName={
            isGoogleAuthenticated ? googleUserName : ""
          }
          initialParticipants={billParticipants}
          isGuest={isGuestOrganizer}
          onHomeClick={handleHomeClick}
          onHistoryClick={handleHistoryClick}
          onActivityClick={handleActivityClick}
          onProfileClick={handleProfileClick}
          onBack={() =>
            navigateToDraftStep(
              billFlowMode === "ocr"
                ? "scan-review"
                : "bill-info"
            )
          }
          onParticipantsChange={handleParticipantsChange}
          onContinue={handleParticipantsContinue}
        />
      )}

      {/* BIL-03 MANUAL */}
      {screen === "bill-items" && (
        <ItemsAllocationScreen
          participants={billParticipants}
          initialItems={billItems}
          initialCharges={billCharges}
          initialDraftItems={
            billDraft?.formItemsDraft as
              | DraftBillItem[]
              | undefined
          }
          initialSplitEvenly={billDraft?.formSplitEvenly ?? false}
          initialDraftCharges={
            billDraft?.formChargesDraft as
              | DraftCharges
              | null
          }
          onDraftChange={handleItemsDraftChange}
          onHomeClick={handleHomeClick}
          onHistoryClick={handleHistoryClick}
          onActivityClick={handleActivityClick}
          onProfileClick={handleProfileClick}
          onBack={() => {
            navigateToDraftStep(billFlowMode==="ocr"&&selectedReceiptFile?"scan-review":"bill-info");
          }}
          onContinue={handleItemsContinue}
        />
      )}

      {/* BIL-03 OCR */}
      {billFlowMode === "ocr" &&
        billInfo &&
        billCharges &&
        screen === "ocr-items" && (
          <div
            style={{
              display:
                screen === "ocr-items" ? "block" : "none",
            }}
          >
            <OcrItemsAllocationScreen
              participants={billParticipants}
              initialItems={billItems}
              initialSplitEvenly={ocrSplitEvenly}
              charges={billCharges}
              onHomeClick={handleHomeClick}
              onHistoryClick={handleHistoryClick}
              onActivityClick={handleActivityClick}
              onProfileClick={handleProfileClick}
              onBack={() =>
                navigateToDraftStep(billFlowMode==="ocr"&&selectedReceiptFile?"scan-review":"bill-info")
              }
              onDraftChange={handleOcrItemsDraftChange}
              onContinue={handleOcrItemsContinue}
            />
          </div>
        )}

      {/* BIL-05 REVIEW */}
      {screen === "bill-review" &&
        billInfo &&
        billCharges && (
          <BillReviewScreen
            billInfo={billInfo}
            participants={billParticipants}
            items={billItems}
            charges={billCharges}
            initialPaymentSettings={
              billDraft?.paymentSettings
            }
            onPaymentSettingsChange={
              handlePaymentSettingsChange
            }
            onHomeClick={handleHomeClick}
            onHistoryClick={handleHistoryClick}
            onActivityClick={handleActivityClick}
            onProfileClick={handleProfileClick}
            onBack={() => {
              navigateToDraftStep(
                billFlowMode === "manual"
                  ? "bill-items"
                  : selectedReceiptFile?"scan-review":"ocr-items"
              );
            }}
            onEditInfo={() =>
              navigateToDraftStep(
                billFlowMode === "ocr"
                  ? "scan-review"
                  : "bill-info"
              )
            }
            onEditParticipants={() =>
              navigateToDraftStep(billFlowMode==="ocr"&&selectedReceiptFile?"scan-review":"bill-info")
            }
            onEditItems={() =>
              navigateToDraftStep(
                billFlowMode === "ocr"
                  ? selectedReceiptFile?"scan-review":"ocr-items"
                  : "bill-items"
              )
            }
            isOrganizerAuthenticated={hasOrganizerSession}
            onContinue={handleBillReviewContinue}
          />
        )}

      {/* BIL-06 SHARE */}
      {screen === "bill-share" &&
        billShareLink && (
          <>

          <BillShareScreen
            billLink={billShareLink}
            onHomeClick={handleHomeClick}
            onHistoryClick={handleHistoryClick}
            onActivityClick={handleActivityClick}
            onProfileClick={handleProfileClick}
            onViewBill={() => {
              if (selectedBillId) {
                handleOpenBill(selectedBillId, "history");
              }
            }}
          /></>
        )}

      {/* BIL-07 ORGANIZER BILL DETAIL */}
      {screen === "bill-detail" && selectedBillId && (
        <OrganizerBillDetailScreen
          billId={selectedBillId}
          origin={billDetailOrigin}
          onBack={() => setScreen(billDetailOrigin)}
          onHomeClick={handleHomeClick}
          onActivityClick={handleActivityClick}
          onHistoryClick={handleHistoryClick}
          onProfileClick={handleProfileClick}
          onDeleted={() => setScreen(billDetailOrigin)}
        />
      )}
      {/* RETURN TO HOME CONFIRMATION */}
      {isReturnHomeModalOpen && (
        <div
          className={homeStyles.modalOverlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsReturnHomeModalOpen(false);
            }
          }}
        >
          <section
            className={homeStyles.returnHomeModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="return-home-title"
          >
            <div className={homeStyles.returnHomeModalIcon}>
              ↻
            </div>

            <span className={homeStyles.modalEyebrow}>
              LUNAS
            </span>

            <h2 id="return-home-title">
              Kamu masih punya tagihan yang belum selesai
            </h2>

            <p>
              Progres pembuatan tagihan kamu sudah tersimpan.
              Mau melanjutkan dari tahap terakhir?
            </p>

            <div className={homeStyles.returnHomeModalActions}>
              <button
                type="button"
                className={homeStyles.returnHomePrimaryButton}
                onClick={() => {
                  setIsReturnHomeModalOpen(false);
                  void handleResumeActiveDraft();
                }}
              >
                Lanjutkan Pembuatan Tagihan
              </button>

              <button
                type="button"
                className={homeStyles.returnHomeSecondaryButton}
                onClick={() => {
                  setIsReturnHomeModalOpen(false);
                  setScreen("home");
                }}
              >
                Tidak, Kembali ke Beranda
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

