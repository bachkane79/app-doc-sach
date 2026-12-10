import {
  AfkPauseReason,
  READING_IDLE_TIMEOUT_MS,
  activeSegmentMs,
  classifyAfkPauseReason,
  getAfkWarningRemainingSeconds,
} from "../utils/activeReadingTime";
import {
  getAfkAlertCopy,
  notifyBrowserAfk,
  playGentleAfkChime,
} from "../utils/afkNotifier";
import { AfkReadingAlert, useAfkDocumentTitle } from "./AfkReadingAlert";
import { useGlobalAfkSettings } from "../utils/afkSettings";
import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Globe,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Play,
  Pause,
  ArrowLeft,
  RefreshCw,
  ShieldCheck,
  Maximize2,
  Minimize2,
  ExternalLink,
  Link2,
  Check,
} from "lucide-react";
import { buildBookShareUrl, copyTextWithFallback } from "../utils/bookDeepLink";
import { Book } from "../types";
import {
  getCurrentActiveAccountStorageId,
  normalizeAccountStorageId,
  formatTimerHHMMSS,
  loadReadingTimerState,
  saveReadingTimerState,
  generateReadingSessionId,
  upsertReadingSessionById,
  acquireGlobalReadingTimerLock,
  releaseGlobalReadingTimerLock,
  isGlobalReadingTimerOwner,
} from "../utils/readingTimerStorage";
import {
  FIRESTORE_SYNC_STATUS_EVENT,
  FirestoreSyncStatusDetail,
  getLastFirestoreSyncStatus,
  getVietnamDateKey,
  ReadingSessionSaveResult,
} from "../utils/readingAnalytics";
import { safeRemoveItem } from "../utils/safeStorage";

export const EXTERNAL_WEB_READING_STORAGE_KEY =
  "readplus_external_web_reading_session_v1";
export const EXTERNAL_WEB_START_SESSION_STORAGE_KEY =
  "readplus_external_web_start_ts_v1";
export const EXTERNAL_WEB_SESSION_SYNC_EVENT =
  "readplus-external-web-session-sync";
// Giới hạn trần tối đa 60 phút/lượt đối với sách dạng Link ngoài để tránh treo máy qua đêm
export const MAX_SAFE_EXTERNAL_READING_MINUTES = 60;
export const MAX_SAFE_EXTERNAL_READING_SECONDS = MAX_SAFE_EXTERNAL_READING_MINUTES * 60; // 3600 giây (60 phút)
export const AFK_TIMEOUT_SECONDS = Math.floor(READING_IDLE_TIMEOUT_MS / 1000);

function writeExternalStartTimestampToSessionStorage(payload: {
  startTime: number;
  sessionId: string;
  bookId: string;
  userId: string;
}): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.setItem(
      EXTERNAL_WEB_START_SESSION_STORAGE_KEY,
      JSON.stringify(payload)
    );
  } catch {}
}

function readExternalStartTimestampFromSessionStorage(bookId?: string): {
  startTime: number;
  sessionId: string;
  bookId: string;
  userId: string;
} | null {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(EXTERNAL_WEB_START_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.startTime !== "number" || !Number.isFinite(parsed.startTime)) {
      return null;
    }
    if (bookId && parsed.bookId && parsed.bookId !== bookId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearExternalStartTimestampInSessionStorage(): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.removeItem(EXTERNAL_WEB_START_SESSION_STORAGE_KEY);
  } catch {}
}

export interface ActiveExternalWebReadingSession {
  sessionId: string;
  userId: string;
  bookId: string;
  bookTitle: string;
  bookAuthor?: string;
  coverUrl?: string;
  category?: string;
  url: string;
  startTime: number;
}

export function isValidHttpUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || "").trim();
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      Boolean(parsed.hostname && parsed.hostname.includes("."))
    );
  } catch {
    return false;
  }
}

export function isExternalWebLinkBook(
  book?: Partial<
    Pick<
      Book,
      | "isExternalLink"
      | "externalUrl"
      | "isExternalWebBook"
      | "externalWebUrl"
      | "readUrl"
      | "fileUrl"
      | "fileType"
    >
  > | null
): boolean {
  if (!book) return false;
  if (book.isExternalLink || book.isExternalWebBook) return true;
  if (book.externalUrl && isValidHttpUrl(book.externalUrl)) return true;
  if (book.externalWebUrl && isValidHttpUrl(book.externalWebUrl)) return true;
  return false;
}

export function getBookExternalWebUrl(
  book?: Partial<
    Pick<
      Book,
      | "isExternalLink"
      | "externalUrl"
      | "isExternalWebBook"
      | "externalWebUrl"
      | "readUrl"
      | "fileUrl"
    >
  > | null
): string {
  if (!book) return "";
  const candidate =
    book.externalUrl ||
    book.externalWebUrl ||
    book.readUrl ||
    book.fileUrl ||
    "";
  return candidate.trim();
}

/**
 * Chuẩn hóa đường dẫn đọc trực tuyến sang dạng nhúng Iframe tối ưu (Heyzine, Google Drive, Docs...)
 */
export function normalizeEmbeddableBookUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const urlObj = new URL(trimmed);
    // Google Drive file link: /file/d/<ID>/view -> /file/d/<ID>/preview
    if (
      urlObj.hostname.includes("drive.google.com") &&
      /\/file\/d\/([^/]+)/.test(urlObj.pathname)
    ) {
      const match = urlObj.pathname.match(/\/file\/d\/([^/]+)/);
      if (match && match[1]) {
        return `https://drive.google.com/file/d/${match[1]}/preview`;
      }
    }
    return urlObj.href;
  } catch {
    return trimmed;
  }
}

export function clearActiveExternalWebSession(userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const norm = normalizeAccountStorageId(
      userId || getCurrentActiveAccountStorageId()
    );
    safeRemoveItem(`${EXTERNAL_WEB_READING_STORAGE_KEY}_${norm}`);
    safeRemoveItem(EXTERNAL_WEB_READING_STORAGE_KEY);
  } catch {}
}

export function loadActiveExternalWebSession(
  userId?: string | null
): ActiveExternalWebReadingSession | null {
  clearActiveExternalWebSession(userId);
  return null;
}

export function saveActiveExternalWebSession(
  _session: ActiveExternalWebReadingSession
): void {
  // Managed via active session timer state
}

export function calculateExternalReadingDuration(elapsedSecondsInput: number): {
  elapsedSeconds: number;
  rawMinutes: number;
  cappedMinutes: number;
  isOverMaxLimit: boolean;
  isUnderMinimumThreshold: boolean;
} {
  const elapsedSeconds = Math.max(0, Math.floor(Number(elapsedSecondsInput) || 0));
  const isUnderMinimumThreshold = elapsedSeconds < 60;
  const rawMinutes = isUnderMinimumThreshold
    ? 0
    : Math.floor(elapsedSeconds / 60);
  const isOverMaxLimit = rawMinutes > MAX_SAFE_EXTERNAL_READING_MINUTES;
  const cappedMinutes = isOverMaxLimit
    ? MAX_SAFE_EXTERNAL_READING_MINUTES
    : rawMinutes;

  return {
    elapsedSeconds,
    rawMinutes,
    cappedMinutes,
    isOverMaxLimit,
    isUnderMinimumThreshold,
  };
}

interface ExternalWebLinkReaderProps {
  book?: Book | null;
  userId?: string | null;
  isOpen?: boolean;
  inline?: boolean;
  onClose?: () => void;
  onRecordReadingSession: (
    minutesAdded: number,
    pagesAdded: number,
    bookInfo?: {
      id?: string;
      title?: string;
      author?: string;
      sessionId?: string;
      silent?: boolean;
      finalizeOnly?: boolean;
      deltaMinutes?: number;
      sessionTotalMinutes?: number;
    },
    secondsAdded?: number
  ) => Promise<ReadingSessionSaveResult | void> | void;
}

export const ExternalWebLinkReader: React.FC<ExternalWebLinkReaderProps> = ({
  book,
  userId,
  isOpen = true,
  inline = false,
  onClose,
  onRecordReadingSession,
}) => {
  const effectiveUserId = normalizeAccountStorageId(
    userId || getCurrentActiveAccountStorageId()
  );

  const rawBookUrl = getBookExternalWebUrl(book);
  const embedUrl = normalizeEmbeddableBookUrl(rawBookUrl);

  // Số giây thực đọc tính dựa trên mốc thời gian thực Date.now(): elapsed = accumulatedTime + (Date.now() - startTime)
  // KHÔNG tạm dừng khi học sinh tương tác trong Flipbook hoặc chuyển sang đọc ở Tab mới (giới hạn trần 60 phút/lượt)
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const elapsedSecondsRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const startTimeRef = useRef<number | null>(null);
  const lastObservedTickRef = useRef<number | null>(null);
  const lastInteractionRef = useRef<number>(Date.now());
  const sessionIdRef = useRef<string>(generateReadingSessionId(effectiveUserId));
  const sessionDateKeyRef = useRef<string>(getVietnamDateKey());
  const CLOUD_SYNC_BATCH_MINUTES = 1;
  // Lưu chính xác số phút ĐÃ đẩy lên Cloud trong phiên này (bắt đầu từ 0)
  const creditedMinutesRef = useRef<number>(0);
  const [isSavingToCloud, setIsSavingToCloud] = useState<boolean>(false);
  const lastPeriodicSaveAtRef = useRef<number>(Date.now());
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isIntervalTickingRef = useRef<boolean>(false);

  const [isManuallyPaused, setIsManuallyPaused] = useState<boolean>(true);
  const isManuallyPausedRef = useRef<boolean>(true);
  const bookRef = useRef<Book | null | undefined>(book);

  // Trạng thái đồng bộ Firestore trực tiếp trên giao diện đọc
  const [firestoreSyncStatus, setFirestoreSyncStatus] =
    useState<FirestoreSyncStatusDetail | null>(() => getLastFirestoreSyncStatus());
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const linkCopiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (linkCopiedTimerRef.current) {
        window.clearTimeout(linkCopiedTimerRef.current);
      }
    };
  }, []);

  const handleCopyExternalBookLink = useCallback(async () => {
    if (!book?.id) return;
    const shareUrl = buildBookShareUrl(book.id, 1);
    await copyTextWithFallback(shareUrl);
    setLinkCopied(true);
    if (linkCopiedTimerRef.current) {
      window.clearTimeout(linkCopiedTimerRef.current);
    }
    linkCopiedTimerRef.current = window.setTimeout(() => {
      setLinkCopied(false);
    }, 2800);
  }, [book?.id]);

  useEffect(() => {
    const handleSyncEvent = (e: Event) => {
      const custom = e as CustomEvent<FirestoreSyncStatusDetail>;
      if (custom.detail) {
        setFirestoreSyncStatus(custom.detail);
      }
    };
    window.addEventListener(FIRESTORE_SYNC_STATUS_EVENT, handleSyncEvent);
    return () => {
      window.removeEventListener(FIRESTORE_SYNC_STATUS_EVENT, handleSyncEvent);
    };
  }, []);

  useEffect(() => {
    bookRef.current = book;
  }, [book]);

  // Chiếm khóa đồng hồ toàn cục khi mở ExternalWebLinkReader và nhả khóa khi đóng
  useEffect(() => {
    if (!isOpen || inline) return;
    acquireGlobalReadingTimerLock("external-web-reader");
    return () => {
      releaseGlobalReadingTimerLock("external-web-reader");
    };
  }, [isOpen, inline]);

  // Trạng thái kiểm tra & tải iframe
  const [isCheckingIframe, setIsCheckingIframe] = useState<boolean>(false);
  const [isIframeLoaded, setIsIframeLoaded] = useState<boolean>(false);
  const [iframeBlockedReason, setIframeBlockedReason] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [isCompactHeader, setIsCompactHeader] = useState<boolean>(false);

  // Thông báo lỗi / trạng thái khi bấm lưu
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [afkWarningSeconds, setAfkWarningSeconds] = useState<number | null>(null);
  const afkWarningSecondsRef = useRef<number | null>(null);
  const [afkAlert, setAfkAlert] = useState<{
    reason: AfkPauseReason;
    pausedAtMs: number;
  } | null>(null);
  useAfkDocumentTitle(
    isOpen && !inline && Boolean(afkAlert),
    isOpen && !inline ? afkWarningSeconds : null
  );

  const updateAfkWarning = useCallback((next: number | null) => {
    if (afkWarningSecondsRef.current !== next) {
      afkWarningSecondsRef.current = next;
      setAfkWarningSeconds(next);
    }
  }, []);

  const { afkEnabled } = useGlobalAfkSettings();
  const afkEnabledRef = useRef<boolean>(afkEnabled);
  useEffect(() => {
    afkEnabledRef.current = afkEnabled;
    if (!afkEnabled) {
      setAfkAlert(null);
      updateAfkWarning(null);
    }
  }, [afkEnabled, updateAfkWarning]);

  const triggerAfkAlert = useCallback(
    (reason: AfkPauseReason, nowMs: number) => {
      if (!afkEnabledRef.current) return;
      updateAfkWarning(null);
      setAfkAlert({ reason, pausedAtMs: nowMs });
      if (reason !== "visibility") {
        playGentleAfkChime();
      }
      const copy = getAfkAlertCopy(reason);
      notifyBrowserAfk(
        copy.title,
        `${bookRef.current?.title ? `${bookRef.current.title}: ` : ""}${copy.description}`
      );
    },
    [updateAfkWarning]
  );

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const hasCommittedRef = useRef<boolean>(false);
  const onRecordReadingSessionRef = useRef(onRecordReadingSession);
  useEffect(() => {
    onRecordReadingSessionRef.current = onRecordReadingSession;
  }, [onRecordReadingSession]);

  // Hàm tính tổng thời gian đọc chính xác tới từng mili-giây theo công thức: accumulatedTime + (Date.now() - startTime)
  // Giới hạn trần tối đa 60 phút/lượt (MAX_SAFE_EXTERNAL_READING_SECONDS)
  const computeExactElapsedMs = useCallback((): number => {
    const activeDelta =
      startTimeRef.current !== null
        ? activeSegmentMs(
            startTimeRef.current,
            Date.now(),
            lastObservedTickRef.current,
            lastInteractionRef.current,
            true,
            afkEnabledRef.current
          )
        : 0;
    return Math.min(
      MAX_SAFE_EXTERNAL_READING_SECONDS * 1000,
      Math.max(0, accumulatedMsRef.current + activeDelta)
    );
  }, []);

  // Đồng bộ theo chu kỳ 5 phút lên Firestore (hoặc xả nốt phút lẻ khi forceFlush = true)
  const syncNewlyCompletedMinutesToFirestore = useCallback(
    (
      nowMs = Date.now(),
      forceFlush = false
    ): { exactSec: number; completedWholeMinutes: number } => {
      const totalElapsedMs = computeExactElapsedMs();
      const exactSec = Math.min(
        MAX_SAFE_EXTERNAL_READING_SECONDS,
        Math.floor(totalElapsedMs / 1000)
      );
      if (exactSec !== elapsedSecondsRef.current) {
        elapsedSecondsRef.current = exactSec;
        setElapsedSeconds(exactSec);
      }

      const completedWholeMinutes = Math.min(
        MAX_SAFE_EXTERNAL_READING_MINUTES,
        Math.floor(exactSec / 60)
      );

      const uncreditedMinutes = completedWholeMinutes - creditedMinutesRef.current;
      if (
        uncreditedMinutes > 0 &&
        bookRef.current &&
        (forceFlush || uncreditedMinutes >= CLOUD_SYNC_BATCH_MINUTES)
      ) {
        const deltaToPush = forceFlush
          ? uncreditedMinutes
          : Math.floor(uncreditedMinutes / CLOUD_SYNC_BATCH_MINUTES) *
            CLOUD_SYNC_BATCH_MINUTES;
        if (deltaToPush > 0) {
          creditedMinutesRef.current += deltaToPush;
          const estPages = Math.max(1, Math.round(completedWholeMinutes * 0.8));

          upsertReadingSessionById({
            sessionId: sessionIdRef.current,
            userId: effectiveUserId,
            elapsedSeconds: exactSec,
            sessionPages: estPages,
            bookId: bookRef.current.id,
            bookTitle: bookRef.current.title,
            bookAuthor: bookRef.current.author || "Sách trực tuyến",
          });

          Promise.resolve(
            onRecordReadingSessionRef.current(
              completedWholeMinutes,
              estPages,
              {
                id: bookRef.current.id,
                title: bookRef.current.title,
                author: bookRef.current.author || "Sách trực tuyến",
                sessionId: sessionIdRef.current,
                silent: true,
                finalizeOnly: false,
                deltaMinutes: deltaToPush,
                sessionTotalMinutes: completedWholeMinutes,
              },
              exactSec
            )
          ).then((res) => {
            if (res && res.ok === false) {
              creditedMinutesRef.current = Math.max(
                0,
                creditedMinutesRef.current - deltaToPush
              );
            }
          });
        }
      }

      if (bookRef.current && nowMs - lastPeriodicSaveAtRef.current >= 5000) {
        lastPeriodicSaveAtRef.current = nowMs;
        saveReadingTimerState(
          {
            sessionId: sessionIdRef.current,
            isReading: true,
            isPaused: isManuallyPausedRef.current,
            elapsedSeconds: exactSec,
            accumulatedMs: totalElapsedMs,
            lastTickAt: isManuallyPausedRef.current ? null : nowMs,
            sessionPages: Math.max(
              1,
              Math.round(Math.max(1, completedWholeMinutes) * 0.8)
            ),
            bookId: bookRef.current.id,
            bookTitle: bookRef.current.title,
            bookAuthor: bookRef.current.author || "Sách trực tuyến",
            userId: effectiveUserId,
          },
          false
        );
      }

      return { exactSec, completedWholeMinutes };
    },
    [computeExactElapsedMs, effectiveUserId]
  );

  // Hàm tạm dừng thủ công hoặc khi thoát hẳn khỏi màn hình đọc
  const pauseTimerAndAccumulate = useCallback(
    (persistNow = true) => {
      const now = Date.now();
      syncNewlyCompletedMinutesToFirestore(now);
      if (startTimeRef.current !== null) {
        accumulatedMsRef.current = Math.min(
          MAX_SAFE_EXTERNAL_READING_SECONDS * 1000,
          accumulatedMsRef.current +
            activeSegmentMs(
              startTimeRef.current,
              now,
              lastObservedTickRef.current,
              lastInteractionRef.current,
              true,
              afkEnabledRef.current
            )
        );
        startTimeRef.current = null;
      }
      const exactSec = Math.min(
        MAX_SAFE_EXTERNAL_READING_SECONDS,
        Math.floor(accumulatedMsRef.current / 1000)
      );
      elapsedSecondsRef.current = exactSec;
      setElapsedSeconds(exactSec);

      if (persistNow && bookRef.current) {
        lastPeriodicSaveAtRef.current = now;
        const estPages = Math.max(1, Math.round(Math.max(1, Math.floor(exactSec / 60)) * 0.8));
        saveReadingTimerState(
          {
            sessionId: sessionIdRef.current,
            isReading: true,
            isPaused: true,
            elapsedSeconds: exactSec,
            accumulatedMs: accumulatedMsRef.current,
            lastTickAt: null,
            sessionPages: estPages,
            bookId: bookRef.current.id,
            bookTitle: bookRef.current.title,
            bookAuthor: bookRef.current.author || "Sách trực tuyến",
            userId: effectiveUserId,
          },
          false
        );
      }
    },
    [effectiveUserId, syncNewlyCompletedMinutesToFirestore]
  );

  useEffect(() => {
    clearActiveExternalWebSession(effectiveUserId);
  }, [effectiveUserId]);

  // Khởi tạo / khôi phục thời gian đọc khi mở màn hình đọc sách trực tuyến
  useEffect(() => {
    if (!isOpen || !book || inline) return;
    const restored = loadReadingTimerState(effectiveUserId);
    const isSameBook = Boolean(restored.bookId && restored.bookId === book.id);
    const rawInitialMs = isSameBook
      ? typeof restored.accumulatedMs === "number" && restored.accumulatedMs >= 0
        ? restored.accumulatedMs
        : restored.elapsedSeconds * 1000
      : 0;
    const initialMs =
      rawInitialMs >= MAX_SAFE_EXTERNAL_READING_SECONDS * 1000 ? 0 : rawInitialMs;
    const initialSec = Math.floor(initialMs / 1000);
    const now = Date.now();

    sessionIdRef.current =
      isSameBook && restored.sessionId && initialMs > 0
        ? restored.sessionId
        : generateReadingSessionId(effectiveUserId);
    sessionDateKeyRef.current = getVietnamDateKey(new Date(now));
    accumulatedMsRef.current = initialMs;
    creditedMinutesRef.current = 0;
    startTimeRef.current = null;
    lastObservedTickRef.current = now;
    lastInteractionRef.current = now;
    clearExternalStartTimestampInSessionStorage();
    lastPeriodicSaveAtRef.current = now;
    elapsedSecondsRef.current = initialSec;
    setElapsedSeconds(initialSec);

    isManuallyPausedRef.current = true;
    setIsManuallyPaused(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    setAfkAlert(null);
    updateAfkWarning(null);
    setIsIframeLoaded(false);
    setIframeBlockedReason(null);
    hasCommittedRef.current = false;

    saveReadingTimerState(
      {
        sessionId: sessionIdRef.current,
        isReading: true,
        isPaused: true,
        elapsedSeconds: initialSec,
        accumulatedMs: initialMs,
        lastTickAt: now,
        sessionPages: 1,
        bookId: book.id,
        bookTitle: book.title,
        bookAuthor: book.author || "Sách trực tuyến",
        userId: effectiveUserId,
      },
      false
    );
  }, [isOpen, book?.id, embedUrl, inline, effectiveUserId]);

  // Kiểm tra xem link nguồn có hỗ trợ nhúng Iframe không (nhưng KHÔNG ngắt đồng hồ vì học sinh vẫn có thể đọc trên tab mới!)
  useEffect(() => {
    if (!isOpen || !book) return;
    if (!embedUrl || !isValidHttpUrl(embedUrl)) {
      pauseTimerAndAccumulate(true);
      const reason =
        "Cuốn sách này chưa có đường dẫn đọc trực tuyến hợp lệ (http/https). Vui lòng liên hệ Quản trị viên để cập nhật lại đường dẫn.";
      setIframeBlockedReason(reason);
      return;
    }

    let cancelled = false;
    setIsCheckingIframe(true);
    setIframeBlockedReason(null);

    fetch(`/api/books/check-iframe?url=${encodeURIComponent(embedUrl)}`)
      .then((res) => (res.ok ? res.json() : { embeddable: true }))
      .then((data) => {
        if (cancelled) return;
        if (data && data.embeddable === false) {
          const reason =
            data.reason ||
            "Trang web nguồn hạn chế nhúng trực tiếp trong khung đọc. Bạn có thể bấm \"Mở sách ở Tab mới\" bên dưới để đọc — đồng hồ READ+ sẽ tạm dừng khi rời tab; bấm Tiếp tục khi quay lại.";
          setIframeBlockedReason(reason);
        }
      })
      .catch(() => {
        // Cho phép trình duyệt thử tải iframe
      })
      .finally(() => {
        if (!cancelled) {
          setIsCheckingIframe(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, book, embedUrl, iframeKey, pauseTimerAndAccumulate]);

  // Lắng nghe sự kiện khi học sinh quay lại từ tab đọc sách bên ngoài (visibilitychange / focus)
  // để lập tức tính `Date.now() - startTime` và cộng ngay số phút đọc hợp lệ lên Firestore
  useEffect(() => {
    if (!isOpen || inline) return;

    const handleVisibilityOrFocus = () => {
      if (afkEnabledRef.current && document.visibilityState === "hidden") {
        const wasRunning = !isManuallyPausedRef.current;
        pauseTimerAndAccumulate(true);
        isManuallyPausedRef.current = true;
        setIsManuallyPaused(true);
        clearExternalStartTimestampInSessionStorage();
        syncNewlyCompletedMinutesToFirestore(Date.now(), true);
        if (wasRunning) {
          triggerAfkAlert("visibility", Date.now());
        }
      }
    };
    const interact = () => {
      lastInteractionRef.current = Date.now();
      updateAfkWarning(null);
    };
    document.addEventListener("scroll", interact, { passive: true, capture: true });
    window.addEventListener("pointerdown", interact, { passive: true });
    window.addEventListener("pointermove", interact, { passive: true });
    window.addEventListener("mousemove", interact, { passive: true });
    window.addEventListener("click", interact, { passive: true });
    window.addEventListener("keydown", interact, { passive: true });
    window.addEventListener("wheel", interact, { passive: true });
    window.addEventListener("touchstart", interact, { passive: true });
    window.addEventListener("touchmove", interact, { passive: true });
    const handleBeforeUnload = () => {
      clearActiveExternalWebSession(effectiveUserId);
      clearExternalStartTimestampInSessionStorage();
      syncNewlyCompletedMinutesToFirestore(Date.now(), true);
      pauseTimerAndAccumulate(true);
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handleBeforeUnload);

    return () => {
      document.removeEventListener("scroll", interact, { capture: true });
      window.removeEventListener("pointerdown", interact);
      window.removeEventListener("pointermove", interact);
      window.removeEventListener("mousemove", interact);
      window.removeEventListener("click", interact);
      window.removeEventListener("keydown", interact);
      window.removeEventListener("wheel", interact);
      window.removeEventListener("touchstart", interact);
      window.removeEventListener("touchmove", interact);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handleBeforeUnload);
    };
  }, [
    isOpen,
    inline,
    effectiveUserId,
    pauseTimerAndAccumulate,
    syncNewlyCompletedMinutesToFirestore,
    triggerAfkAlert,
    updateAfkWarning,
  ]);

  const isUrlInvalid = !embedUrl || !isValidHttpUrl(embedUrl);
  const isTimerRunning =
    isOpen &&
    Boolean(book) &&
    !isUrlInvalid &&
    !isManuallyPaused;

  // Vòng lặp 250ms: Tính thời gian bằng mốc thời gian thực Date.now()
  // KHÔNG dừng đồng hồ khi chuyển tab hoặc đọc trong Flipbook/Tab mới, giới hạn trần tối đa 60 phút/lượt
  useEffect(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    isIntervalTickingRef.current = false;

    if (!isOpen || !book || inline || isUrlInvalid) return;

    acquireGlobalReadingTimerLock("external-web-reader");
    timerIntervalRef.current = setInterval(() => {
      if (isIntervalTickingRef.current) return;
      if (!isGlobalReadingTimerOwner("external-web-reader")) return;
      isIntervalTickingRef.current = true;
      try {
        const now = Date.now();

        if (isManuallyPausedRef.current) {
          if (startTimeRef.current !== null) {
            pauseTimerAndAccumulate(true);
          }
          return;
        }

        const isHidden = afkEnabledRef.current && document.visibilityState !== "visible";
        const isIdle =
          afkEnabledRef.current &&
          now - lastInteractionRef.current >= AFK_TIMEOUT_SECONDS * 1000;
        const isSuspended =
          afkEnabledRef.current &&
          lastObservedTickRef.current !== null &&
          now - lastObservedTickRef.current > 2000;
        if (isHidden || isIdle || isSuspended) {
          pauseTimerAndAccumulate(true);
          isManuallyPausedRef.current = true;
          setIsManuallyPaused(true);
          triggerAfkAlert(
            classifyAfkPauseReason({ isHidden, isIdle, isSuspended }),
            now
          );
          return;
        }
        updateAfkWarning(
          afkEnabledRef.current
            ? getAfkWarningRemainingSeconds(
                now,
                lastInteractionRef.current,
                AFK_TIMEOUT_SECONDS * 1000
              )
            : null
        );
        if (startTimeRef.current === null) startTimeRef.current = now;
        lastObservedTickRef.current = now;

        const currentDateKey = getVietnamDateKey(new Date(now));
        if (currentDateKey !== sessionDateKeyRef.current) {
          if (Math.floor(elapsedSecondsRef.current / 60) > creditedMinutesRef.current) {
            syncNewlyCompletedMinutesToFirestore(now, true);
          }
          sessionDateKeyRef.current = currentDateKey;
          sessionIdRef.current = generateReadingSessionId(effectiveUserId);
          accumulatedMsRef.current = 0;
          creditedMinutesRef.current = 0;
          startTimeRef.current = now;
          elapsedSecondsRef.current = 0;
          setElapsedSeconds(0);
          return;
        }

        const { exactSec } = syncNewlyCompletedMinutesToFirestore(now);

        // Giới hạn trần tối đa mỗi lượt đọc sách link ngoài là 60 phút (3600 giây) để tránh treo máy qua đêm
        if (exactSec >= MAX_SAFE_EXTERNAL_READING_SECONDS) {
          accumulatedMsRef.current = MAX_SAFE_EXTERNAL_READING_SECONDS * 1000;
          startTimeRef.current = null;
          isManuallyPausedRef.current = true;
          setIsManuallyPaused(true);
          pauseTimerAndAccumulate(true);
          setNoticeMessage(
            "Lượt đọc sách qua link đã đạt giới hạn trần tối đa 60 phút/lượt và đã được đồng bộ đầy đủ lên Firestore!"
          );
          return;
        }
      } finally {
        isIntervalTickingRef.current = false;
      }
    }, 250);

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      releaseGlobalReadingTimerLock("external-web-reader");
      isIntervalTickingRef.current = false;
    };
  }, [
    isOpen,
    book,
    inline,
    isUrlInvalid,
    pauseTimerAndAccumulate,
    syncNewlyCompletedMinutesToFirestore,
    triggerAfkAlert,
    updateAfkWarning,
  ]);

  if (inline || !isOpen || !book) return null;

  const durationInfo = calculateExternalReadingDuration(elapsedSeconds);

  const handleToggleManualPause = () => {
    if (isManuallyPausedRef.current) {
      const now = Date.now();
      if (accumulatedMsRef.current >= MAX_SAFE_EXTERNAL_READING_SECONDS * 1000) {
        sessionIdRef.current = generateReadingSessionId(effectiveUserId);
        accumulatedMsRef.current = 0;
        elapsedSecondsRef.current = 0;
        creditedMinutesRef.current = 0;
        setElapsedSeconds(0);
      }
      isManuallyPausedRef.current = false;
      lastObservedTickRef.current = now;
      lastInteractionRef.current = now;
      startTimeRef.current = now;
      setAfkAlert(null);
      updateAfkWarning(null);
      setIsManuallyPaused(false);
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: false,
          elapsedSeconds: Math.floor(accumulatedMsRef.current / 1000),
          accumulatedMs: accumulatedMsRef.current,
          lastTickAt: now,
          sessionPages: 1,
          bookId: book.id,
          bookTitle: book.title,
          bookAuthor: book.author || "Sách trực tuyến",
          userId: effectiveUserId,
        },
        false
      );
    } else {
      isManuallyPausedRef.current = true;
      setIsManuallyPaused(true);
      setAfkAlert(null);
      updateAfkWarning(null);
      pauseTimerAndAccumulate(true);
    }
  };

  const handleFinishAndSaveSession = async () => {
    if (hasCommittedRef.current || isSavingToCloud) return;
    setErrorMessage(null);

    const totalElapsedMs = computeExactElapsedMs();
    const currentSeconds = Math.min(
      MAX_SAFE_EXTERNAL_READING_SECONDS,
      Math.floor(totalElapsedMs / 1000)
    );
    const dur = calculateExternalReadingDuration(currentSeconds);

    if (dur.isUnderMinimumThreshold) {
      setErrorMessage(
        `Bạn mới đọc được ${dur.elapsedSeconds} giây. Đọc đủ ít nhất 1 phút (60 giây) để lưu phiên đọc lên Cloud!`
      );
      return;
    }

    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }

    const activeSessionId = sessionIdRef.current || generateReadingSessionId(effectiveUserId);
    const totalWholeMinutes = dur.cappedMinutes;
    const remainingDelta = Math.max(0, totalWholeMinutes - creditedMinutesRef.current);
    const estimatedPages = Math.max(1, Math.round(totalWholeMinutes * 0.8));

    setIsSavingToCloud(true);
    setNoticeMessage(`Đang lưu ${totalWholeMinutes} phút lên Cloud...`);

    upsertReadingSessionById({
      sessionId: activeSessionId,
      userId: effectiveUserId,
      elapsedSeconds: currentSeconds,
      sessionPages: estimatedPages,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor: book.author || "Sách trực tuyến",
    });

    let saveResult: ReadingSessionSaveResult | void;
    try {
      saveResult = await onRecordReadingSessionRef.current(
        totalWholeMinutes,
        estimatedPages,
        {
          id: book.id,
          title: book.title,
          author: book.author || "Sách trực tuyến",
          sessionId: activeSessionId,
          silent: false,
          finalizeOnly: false,
          deltaMinutes: remainingDelta,
          sessionTotalMinutes: totalWholeMinutes,
        },
        Math.min(MAX_SAFE_EXTERNAL_READING_SECONDS, currentSeconds)
      );
    } catch (err: any) {
      saveResult = {
        ok: false,
        sessionId: activeSessionId,
        minutes: totalWholeMinutes,
        errorMessage: err?.message || String(err),
      };
    } finally {
      setIsSavingToCloud(false);
    }

    if (saveResult && saveResult.ok === false) {
      setNoticeMessage(null);
      setErrorMessage(
        `LỖI LƯU CLOUD: ${saveResult.errorMessage || "Không thể ghi dữ liệu lên Firestore"}`
      );
      return;
    }

    hasCommittedRef.current = true;
    accumulatedMsRef.current = 0;
    startTimeRef.current = null;
    elapsedSecondsRef.current = 0;
    creditedMinutesRef.current = 0;

    clearExternalStartTimestampInSessionStorage();
    clearActiveExternalWebSession(effectiveUserId);
    saveReadingTimerState(
      {
        sessionId: "",
        isReading: false,
        isPaused: false,
        elapsedSeconds: 0,
        accumulatedMs: 0,
        lastTickAt: null,
        sessionPages: 1,
        bookId: book.id,
        bookTitle: book.title,
        bookAuthor: book.author || "Sách trực tuyến",
        userId: effectiveUserId,
      },
      false
    );

    if (onClose) {
      onClose();
    }
  };

  const handleBackToLibrary = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    pauseTimerAndAccumulate(true);

    clearExternalStartTimestampInSessionStorage();
    clearActiveExternalWebSession(effectiveUserId);
    if (onClose) {
      onClose();
    }
  };

  const handleOpenExternalTabClick = () => {
    const now = Date.now();
    if (!isManuallyPausedRef.current && startTimeRef.current === null) {
      startTimeRef.current = now;
    }
    if (bookRef.current) {
      writeExternalStartTimestampToSessionStorage({
        startTime: startTimeRef.current ?? now,
        sessionId: sessionIdRef.current,
        bookId: bookRef.current.id,
        userId: effectiveUserId,
      });
    }
  };

  // Xác định nhãn trạng thái bộ đếm
  let timerStatusText = "Đang tính giờ đọc";
  let timerStatusColor = "bg-emerald-500/20 text-emerald-300 border-emerald-400/40";
  let dotColor = "bg-emerald-400 animate-ping";

  if (isUrlInvalid) {
    timerStatusText = "Đường dẫn sách không hợp lệ";
    timerStatusColor = "bg-rose-500/20 text-rose-200 border-rose-400/40";
    dotColor = "bg-rose-400";
  } else if (isManuallyPaused) {
    timerStatusText = "Đã tạm dừng";
    timerStatusColor = "bg-slate-700 text-slate-300 border-slate-600";
    dotColor = "bg-slate-400";
  }

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-slate-950 text-white select-none">
      {/* THANH ĐIỀU KHIỂN TRÌNH ĐỌC TOÀN MÀN HÌNH */}
      <header
        className={`bg-gradient-to-r from-[#0F291E] via-[#133829] to-[#1B4332] border-b border-emerald-500/30 px-3 sm:px-5 ${
          isCompactHeader ? "py-1.5" : "py-2.5"
        } flex flex-wrap items-center justify-between gap-2.5 shadow-lg shrink-0 z-20 transition-all`}
      >
        {/* Trái: Nút quay lại & Thông tin sách */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleBackToLibrary}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 border border-white/15 transition-colors cursor-pointer shrink-0"
            title="Quay lại thư viện"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Thư viện</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-emerald-200 text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1 shrink-0">
                <Globe className="w-3 h-3" />
                <span>Đọc trực tuyến</span>
              </span>
              <span className="text-xs sm:text-sm font-serif font-bold text-white truncate max-w-[180px] sm:max-w-[340px] md:max-w-[460px]">
                {book.title}
              </span>
            </div>
            {!isCompactHeader && (
              <p className="text-[11px] text-emerald-200/80 truncate hidden sm:block">
                Tác giả: <strong className="text-white">{book.author}</strong> •{" "}
                {book.category || "Sách trực tuyến"}
              </p>
            )}
          </div>
        </div>

        {/* Giữa & Phải: Đồng hồ thời gian thực + Trạng thái đồng bộ Firestore + Mở Tab mới + Hoàn thành */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          {/* Thông báo trạng thái đồng bộ Firestore trực tiếp trên giao diện đọc */}
          {firestoreSyncStatus && firestoreSyncStatus.status !== "idle" && (
            <div
              className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 ${
                firestoreSyncStatus.status === "success"
                  ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                  : firestoreSyncStatus.status === "syncing"
                  ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                  : "bg-rose-500/25 border-rose-400/50 text-rose-200"
              }`}
              title={firestoreSyncStatus.docId ? `Firestore ID: ${firestoreSyncStatus.docId}` : undefined}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  firestoreSyncStatus.status === "success"
                    ? "bg-emerald-400"
                    : firestoreSyncStatus.status === "syncing"
                    ? "bg-amber-400 animate-ping"
                    : "bg-rose-400"
                }`}
              />
              <span className="max-w-[220px] sm:max-w-[280px] truncate">
                {firestoreSyncStatus.message}
              </span>
            </div>
          )}

          {/* Trạng thái & Đồng hồ */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-black/35 border border-white/15">
            <div
              className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold inline-flex items-center gap-1.5 ${timerStatusColor}`}
            >
              <span className={`w-2 h-2 rounded-full ${dotColor}`} />
              <span>{timerStatusText}</span>
            </div>

            <div className="flex items-center gap-1.5 font-mono font-black text-base sm:text-lg text-amber-300 tabular-nums">
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{formatTimerHHMMSS(elapsedSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={handleToggleManualPause}
              disabled={isUrlInvalid}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-40 cursor-pointer"
              title={
                isManuallyPaused
                  ? "Tiếp tục tính giờ đọc"
                  : "Tạm dừng đồng hồ"
              }
            >
              {isManuallyPaused || !isTimerRunning ? (
                <Play className="w-3.5 h-3.5 fill-current text-emerald-300" />
              ) : (
                <Pause className="w-3.5 h-3.5 text-amber-200" />
              )}
            </button>
          </div>

          {/* Nút Sao chép link chia sẻ trực tiếp cuốn sách */}
          <button
            type="button"
            onClick={handleCopyExternalBookLink}
            className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer shrink-0 ${
              linkCopied
                ? "bg-emerald-500 text-white border-emerald-400 shadow-sm"
                : "bg-white/10 hover:bg-white/20 text-emerald-100 border-white/15"
            }`}
            title="Sao chép đường dẫn trực tiếp tới cuốn sách này"
          >
            {linkCopied ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Link2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {linkCopied ? "Đã sao chép link sách!" : "Sao chép link"}
            </span>
          </button>

          {/* Nút Mở sách ở Tab mới (vẫn tiếp tục tính giờ theo Date.now()) */}
          {!isUrlInvalid && (
            <a
              href={rawBookUrl || embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenExternalTabClick}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-100 text-xs font-bold inline-flex items-center gap-1.5 border border-white/15 transition-colors shrink-0"
              title="Mở sách ở tab mới (đồng hồ tạm dừng khi rời READ+)"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Mở Tab mới</span>
            </a>
          )}

          {/* Nút thu gọn thanh tiêu đề */}
          <button
            type="button"
            onClick={() => setIsCompactHeader((prev) => !prev)}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-100 hidden md:inline-flex items-center justify-center cursor-pointer"
            title={isCompactHeader ? "Mở rộng thanh công cụ" : "Thu gọn thanh công cụ"}
          >
            {isCompactHeader ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>

          {/* Nút Hoàn thành & Lưu phiên đọc */}
          <button
            type="button"
            onClick={handleFinishAndSaveSession}
            disabled={isSavingToCloud}
            className="px-3.5 sm:px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-md transition-all cursor-pointer shrink-0"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {isSavingToCloud ? "Đang lưu Cloud..." : "Hoàn thành & Lưu phiên đọc"}
            </span>
          </button>
        </div>
      </header>

      {/* Thông báo lỗi nếu người dùng bấm Lưu khi chưa đủ 60 giây */}
      {errorMessage && (
        <div className="bg-rose-950/95 border-b border-rose-500/40 px-4 py-2.5 text-xs sm:text-sm text-rose-100 flex items-center justify-between gap-3 z-20">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs font-bold underline shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {noticeMessage && (
        <div className="bg-emerald-950/95 border-b border-emerald-500/40 px-4 py-2 text-xs sm:text-sm text-emerald-100 flex items-center justify-between gap-3 z-20">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{noticeMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeMessage(null)}
            className="text-xs font-bold underline shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      <AfkReadingAlert
        variant="modal"
        warningSeconds={afkWarningSeconds}
        pausedReason={afkAlert?.reason ?? null}
        pausedAtMs={afkAlert?.pausedAtMs ?? null}
        elapsedSeconds={elapsedSeconds}
        bookTitle={book.title}
        onConfirmActive={() => {
          lastInteractionRef.current = Date.now();
          updateAfkWarning(null);
        }}
        onResume={() => {
          if (isManuallyPausedRef.current) {
            handleToggleManualPause();
          } else {
            setAfkAlert(null);
          }
        }}
        onDismiss={() => setAfkAlert(null)}
      />

      {/* KHU VỰC NHÚNG TRÌNH ĐỌC SÁCH <IFRAME> TOÀN MÀN HÌNH */}
      <div className="relative flex-1 w-full h-full bg-slate-900 overflow-hidden">
        {iframeBlockedReason ? (
          /* Giao diện hỗ trợ mở Tab mới khi trang nguồn hạn chế Iframe — Đồng hồ vẫn tính giờ liên tục theo Date.now() */
          <div className="absolute inset-0 flex items-center justify-center p-4 bg-slate-950/95 z-30">
            <div className="max-w-lg w-full rounded-3xl bg-slate-900 border border-emerald-500/40 p-6 sm:p-7 text-center space-y-4 shadow-2xl">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
                <ExternalLink className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-extrabold uppercase tracking-wider">
                  Đồng hồ vẫn đang chạy ({formatTimerHHMMSS(elapsedSeconds)})
                </span>
                <h3 className="font-serif font-bold text-lg sm:text-xl text-white">
                  Đọc sách trên Tab mới
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {iframeBlockedReason}
                </p>
                <p className="text-xs text-emerald-200/80 leading-relaxed">
                  Hãy bấm <strong>"Mở sách ở Tab mới"</strong> để đọc. Đồng hồ tạm dừng khi rời READ+. Khi quay lại, bấm Tiếp tục để bắt đầu tính giờ đọc trong READ+.
                </p>
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                {!isUrlInvalid && (
                  <a
                    href={rawBookUrl || embedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleOpenExternalTabClick}
                    className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-lg"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Mở sách ở Tab mới</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIframeBlockedReason(null);
                    setIframeKey((k) => k + 1);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 border border-slate-700 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Thử tải lại khung nhúng</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {(isCheckingIframe || !isIframeLoaded) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 z-10 pointer-events-none space-y-3">
                <div className="w-10 h-10 rounded-full border-3 border-emerald-400 border-t-transparent animate-spin" />
                <p className="text-xs sm:text-sm font-semibold text-emerald-100">
                  Đang tải sách trực tuyến "{book.title}" vào khung đọc READ+...
                </p>
              </div>
            )}

            <iframe
              key={iframeKey}
              ref={iframeRef}
              src={embedUrl}
              title={book.title}
              className="w-full h-full border-0 bg-white"
              allow="fullscreen; autoplay; clipboard-write"
              allowFullScreen
              onLoad={() => {
                setIsIframeLoaded(true);
              }}
              onError={() => {
                setIframeBlockedReason(
                  "Không thể tải trực tiếp vào khung Iframe. Bạn có thể bấm \"Mở sách ở Tab mới\" để đọc. Đồng hồ READ+ tạm dừng khi rời tab."
                );
              }}
            />
          </>
        )}
      </div>

      {/* THANH CHÂN TRANG NHỎ: THÔNG TIN ĐỒNG HỒ THỜI GIAN THỰC & HỖ TRỢ TAB MỚI */}
      <footer className="bg-slate-950 border-t border-slate-800 px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 shrink-0 z-20">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>
            Chế độ đọc Link ngoài (Flipbook / Web ngoài): Chỉ tính giờ khi đang đọc trong READ+; tự dừng khi rời tab hoặc không tương tác {Math.round(AFK_TIMEOUT_SECONDS / 60)} phút •{" "}
            {durationInfo.isUnderMinimumThreshold
              ? `Cần đọc thêm ${Math.max(0, 60 - elapsedSeconds)} giây để ghi nhận phút tiếp theo`
              : `Đã tích lũy: ${durationInfo.cappedMinutes} phút đọc thực tế (Tự động lưu Firestore)`}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {!isUrlInvalid && (
            <a
              href={rawBookUrl || embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenExternalTabClick}
              className="text-amber-300 hover:text-amber-200 font-bold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Mở ở Tab mới</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => setIframeKey((k) => k + 1)}
            className="hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Tải lại khung sách</span>
          </button>
          {!iframeBlockedReason && (
            <button
              type="button"
              onClick={() =>
                setIframeBlockedReason(
                  "Nếu khung sách bên dưới không hiển thị trên trình duyệt của bạn, hãy bấm \"Mở sách ở Tab mới\" để đọc bình thường."
                )
              }
              className="text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
            >
              Khung sách bị trắng? Mở Tab mới
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};

/**
 * Không còn dùng thanh đếm giờ chạy ngầm toàn cục vì bộ đếm chỉ chạy trực tiếp trong khung đọc Iframe
 */
export const ActiveExternalReadingFloatingBar: React.FC<{
  userId?: string | null;
  onOpenModal: () => void;
  onRecordReadingSession: (
    minutesAdded: number,
    pagesAdded: number,
    bookInfo?: { id?: string; title?: string; author?: string },
    secondsAdded?: number
  ) => void;
}> = () => {
  return null;
};
