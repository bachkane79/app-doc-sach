import React, { useEffect, useRef } from "react";
import { AlertTriangle, Clock, Play, X, Sparkles } from "lucide-react";
import type { AfkPauseReason } from "../utils/activeReadingTime";
import {
  formatAfkElapsedClock,
  formatVietnamClockTime,
  getAfkAlertCopy,
} from "../utils/afkNotifier";

/**
 * Updates `document.title` when an active AFK pause or pre-AFK countdown occurs,
 * restoring the previous document title immediately once resolved or unmounted.
 */
export function useAfkDocumentTitle(
  active: boolean,
  warningSeconds?: number | null
): void {
  const savedTitleRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;

    if (active) {
      if (savedTitleRef.current === null) {
        savedTitleRef.current = document.title;
      }
      document.title = "⏸ Tạm dừng đọc (AFK) — READ+";
    } else if (typeof warningSeconds === "number" && warningSeconds > 0) {
      if (savedTitleRef.current === null) {
        savedTitleRef.current = document.title;
      }
      document.title = `⏳ Sắp tạm dừng (${warningSeconds}s) — READ+`;
    } else if (savedTitleRef.current !== null) {
      document.title = savedTitleRef.current;
      savedTitleRef.current = null;
    }
  }, [active, warningSeconds]);

  useEffect(() => {
    return () => {
      if (typeof document !== "undefined" && savedTitleRef.current !== null) {
        document.title = savedTitleRef.current;
        savedTitleRef.current = null;
      }
    };
  }, []);
}

export interface AfkReadingAlertProps {
  variant: "modal" | "banner";
  warningSeconds: number | null;
  pausedReason: AfkPauseReason | null;
  pausedAtMs?: number | null;
  elapsedSeconds: number;
  bookTitle?: string;
  onConfirmActive: () => void;
  onResume: () => void;
  onDismiss: () => void;
  className?: string;
}

/**
 * Reusable pre-AFK warning countdown + persistent AFK auto-pause notification.
 * Supports fullscreen modal overlay (Reader, ExternalWebLinkReader) and compact inline banner
 * (Corner Reader, Journal Stopwatch, Paper Book Camera).
 */
export const AfkReadingAlert: React.FC<AfkReadingAlertProps> = ({
  variant,
  warningSeconds,
  pausedReason,
  pausedAtMs,
  elapsedSeconds,
  bookTitle,
  onConfirmActive,
  onResume,
  onDismiss,
  className = "",
}) => {
  if (pausedReason !== null) {
    const copy = getAfkAlertCopy(pausedReason);
    const preservedTime = formatAfkElapsedClock(elapsedSeconds);
    const pausedTimeStr = pausedAtMs ? formatVietnamClockTime(pausedAtMs) : "";

    if (variant === "modal") {
      return (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="afk-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-amber-400/50 dark:border-amber-500/40 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-amber-50 to-emerald-50/70 dark:from-amber-950/50 dark:to-emerald-950/40 border-b border-amber-200/70 dark:border-amber-800/40 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/25">
                    {copy.badge}
                  </span>
                  <h3
                    id="afk-modal-title"
                    className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug"
                  >
                    {copy.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Đóng thông báo"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {copy.description}
              </p>

              <div className="rounded-2xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/80 dark:border-slate-700 p-3.5 space-y-2 text-xs">
                {bookTitle && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Sách đang đọc:</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {bookTitle}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Đã bảo toàn thời gian:</span>
                  <span className="font-mono font-bold text-[#1B4332] dark:text-emerald-300">
                    {preservedTime} đọc thực tế
                  </span>
                </div>
                {pausedTimeStr && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Thời điểm tạm dừng:</span>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      Lúc {pausedTimeStr}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onResume}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold shadow-md transition-all cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Tiếp tục đọc</span>
                </button>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-stone-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Đóng thông báo
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className={`rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/60 p-3.5 text-amber-950 dark:text-amber-100 shadow-xs space-y-2.5 ${className}`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs sm:text-sm font-extrabold">{copy.title}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 border border-amber-500/25">
                  {copy.badge}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-amber-900/85 dark:text-amber-200/90 leading-relaxed">
                {copy.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng thông báo AFK"
            className="p-1 rounded-lg text-amber-700/70 hover:text-amber-950 dark:text-amber-300/70 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/80 dark:border-amber-800/50">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 font-mono text-[#1B4332] dark:text-emerald-300">
              <Clock className="w-3.5 h-3.5" />
              Đã bảo toàn {preservedTime}
            </span>
            {pausedTimeStr && (
              <span className="text-amber-800/80 dark:text-amber-200/80 font-mono">
                Tạm dừng lúc {pausedTimeStr}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onResume}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Tiếp tục đọc</span>
          </button>
        </div>
      </div>
    );
  }

  if (typeof warningSeconds === "number" && warningSeconds > 0) {
    const progressPct = Math.min(100, Math.max(4, Math.round((warningSeconds / 30) * 100)));

    if (variant === "modal") {
      return (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl bg-slate-900/95 text-white border border-amber-400/50 shadow-2xl p-3.5 space-y-2.5 backdrop-blur-xs"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-200 leading-snug">
                  Phát hiện ít tương tác — tự tạm dừng sau{" "}
                  <span className="font-mono text-sm text-white">{warningSeconds}s</span>
                </p>
                <p className="text-[11px] text-slate-300 truncate">
                  {bookTitle ? `Đang đọc: ${bookTitle}` : "Hãy chạm hoặc bấm nút để tiếp tục tính giờ"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onConfirmActive}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              Tôi vẫn đang đọc
            </button>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-700 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      );
    }

    return (
      <div
        role="status"
        aria-live="polite"
        className={`rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-700/50 p-3 space-y-2 text-amber-950 dark:text-amber-100 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
            <span>
              Phát hiện ít tương tác — tự tạm dừng sau{" "}
              <span className="font-mono text-sm underline decoration-amber-500">
                {warningSeconds}s
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onConfirmActive}
            className="px-3 py-1 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer transition-colors"
          >
            Tôi vẫn đang đọc
          </button>
        </div>
        <div className="w-full h-1.5 rounded-full bg-amber-200/80 dark:bg-amber-900/60 overflow-hidden">
          <div
            className="h-full bg-amber-500 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    );
  }

  return null;
};
