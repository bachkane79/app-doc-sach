import { READING_IDLE_TIMEOUT_MS, type AfkPauseReason } from "./activeReadingTime";
import { VIETNAM_TIME_ZONE } from "./vietnamTime";

/**
 * Plays a soft two-tone chime when AFK pause triggers so the user notices immediately
 * even if looking away from the screen. Silently no-ops if blocked or unsupported.
 */
export function playGentleAfkChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.05, now + startOffset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playNote(523.25, 0, 0.16);
    playNote(440.0, 0.15, 0.22);

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore Web Audio API restrictions
  }
}

/**
 * Fires a browser notification only when the tab is hidden and permission was already granted.
 */
export function notifyBrowserAfk(title: string, body: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (!("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  if (document.visibilityState !== "hidden") return;
  try {
    new Notification(title, {
      body,
      tag: "readplus-afk-pause",
    });
  } catch {
    // Ignore notification restrictions
  }
}

export function formatVietnamClockTime(tsMs: number): string {
  try {
    return new Date(tsMs).toLocaleTimeString("en-GB", {
      timeZone: VIETNAM_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return "";
  }
}

export function formatAfkElapsedClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function getAfkAlertCopy(reason: AfkPauseReason): {
  title: string;
  badge: string;
  description: string;
} {
  if (reason === "visibility") {
    return {
      title: "Đã tạm dừng vì bạn rời trang đọc",
      badge: "Chuyển tab / Thu nhỏ màn hình",
      description:
        "Hệ thống phát hiện bạn đã chuyển sang cửa sổ khác hoặc ẩn màn hình đọc. Đồng hồ đã dừng đúng lúc để bảo toàn thời gian đọc thực tế.",
    };
  }
  if (reason === "suspended") {
    return {
      title: "Đã tạm dừng do thiết bị tạm nghỉ",
      badge: "Gián đoạn phiên đọc",
      description:
        "Trình duyệt hoặc thiết bị vừa tạm ngưng hoạt động nên hệ thống không cộng thời gian treo máy. Hãy bấm Tiếp tục để đọc tiếp.",
    };
  }
  const idleTimeoutMinutes = Math.round(READING_IDLE_TIMEOUT_MS / 60_000);
  return {
    title: "Phát hiện bạn đang AFK — Đã tạm dừng bộ đếm",
    badge: `Không tương tác quá ${idleTimeoutMinutes} phút`,
    description:
      `Hệ thống chưa ghi nhận thao tác lật trang, cuộn hoặc tương tác trong ${idleTimeoutMinutes} phút gần nhất nên đã tạm dừng đồng hồ để giữ số liệu chính xác.`,
  };
}
