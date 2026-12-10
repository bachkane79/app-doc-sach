import { useEffect, useState } from "react";
import {
  safeGetStorageItem,
  safeParseJson,
  safeSetStorageItem,
} from "./safeStorage";

export interface AfkSettingsState {
  afkEnabled: boolean;
  updatedAt: string | null;
  updatedBy?: string | null;
  loaded: boolean;
}

const STORAGE_KEY = "readplus_global_afk_settings_v1";
const CACHE_TTL_MS = 30_000;

function readInitialState(): AfkSettingsState {
  const raw = safeGetStorageItem(STORAGE_KEY);
  const parsed = safeParseJson<{ afkEnabled?: boolean; updatedAt?: string }>(
    raw,
    {}
  );
  return {
    afkEnabled:
      typeof parsed?.afkEnabled === "boolean" ? parsed.afkEnabled : true,
    updatedAt:
      typeof parsed?.updatedAt === "string" && parsed.updatedAt
        ? parsed.updatedAt
        : null,
    updatedBy: null,
    loaded: false,
  };
}

let currentState: AfkSettingsState = readInitialState();
let lastFetchedAtMs = 0;
let inFlightFetch: Promise<AfkSettingsState> | null = null;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {}
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    const parsed = safeParseJson<{ afkEnabled?: boolean; updatedAt?: string }>(
      e.newValue,
      {}
    );
    const nextEnabled =
      typeof parsed?.afkEnabled === "boolean"
        ? parsed.afkEnabled
        : currentState.afkEnabled;
    const nextUpdatedAt =
      typeof parsed?.updatedAt === "string" && parsed.updatedAt
        ? parsed.updatedAt
        : currentState.updatedAt;
    if (
      nextEnabled !== currentState.afkEnabled ||
      nextUpdatedAt !== currentState.updatedAt
    ) {
      currentState = {
        ...currentState,
        afkEnabled: nextEnabled,
        updatedAt: nextUpdatedAt,
      };
      notifyListeners();
    }
  });
}

export function getGlobalAfkSettings(): AfkSettingsState {
  return currentState;
}

export function setGlobalAfkSettingsLocally(
  partial: Partial<AfkSettingsState>
): AfkSettingsState {
  currentState = {
    ...currentState,
    ...partial,
  };
  safeSetStorageItem(
    STORAGE_KEY,
    JSON.stringify({
      afkEnabled: currentState.afkEnabled,
      updatedAt: currentState.updatedAt,
    })
  );
  notifyListeners();
  return currentState;
}

export async function fetchGlobalAfkSettings(
  force: boolean = false
): Promise<AfkSettingsState> {
  const now = Date.now();
  if (!force && lastFetchedAtMs > 0 && now - lastFetchedAtMs < CACHE_TTL_MS) {
    return currentState;
  }
  if (inFlightFetch) {
    return inFlightFetch;
  }

  inFlightFetch = (async () => {
    try {
      const res = await fetch("/api/public/reading-settings");
      if (!res.ok) {
        return currentState;
      }
      const data = await res.json().catch(() => ({}));
      lastFetchedAtMs = Date.now();
      return setGlobalAfkSettingsLocally({
        afkEnabled:
          typeof data?.afkEnabled === "boolean"
            ? data.afkEnabled
            : currentState.afkEnabled,
        updatedAt:
          typeof data?.updatedAt === "string"
            ? data.updatedAt
            : currentState.updatedAt,
        loaded: true,
      });
    } catch {
      return currentState;
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}

export async function fetchAdminAfkSettings(
  getAdminHeaders: () => Promise<Record<string, string>>
): Promise<AfkSettingsState> {
  try {
    const headers = await getAdminHeaders();
    const res = await fetch("/api/admin/settings/afk", { headers });
    if (!res.ok) {
      return await fetchGlobalAfkSettings(true);
    }
    const data = await res.json().catch(() => ({}));
    const settings = data?.settings;
    if (settings && typeof settings.afkEnabled === "boolean") {
      lastFetchedAtMs = Date.now();
      return setGlobalAfkSettingsLocally({
        afkEnabled: settings.afkEnabled,
        updatedAt:
          typeof settings.updatedAt === "string"
            ? settings.updatedAt
            : currentState.updatedAt,
        updatedBy:
          typeof settings.updatedBy === "string" ? settings.updatedBy : null,
        loaded: true,
      });
    }
    return await fetchGlobalAfkSettings(true);
  } catch {
    return await fetchGlobalAfkSettings(true);
  }
}

export async function updateGlobalAfkSettingByAdmin(
  afkEnabled: boolean,
  getAdminHeaders: () => Promise<Record<string, string>>
): Promise<{
  ok: boolean;
  settings?: AfkSettingsState;
  message?: string;
  error?: string;
}> {
  try {
    const headers = await getAdminHeaders();
    const res = await fetch("/api/admin/settings/afk", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ afkEnabled }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Không thể cập nhật chế độ AFK (HTTP ${res.status}).`,
      };
    }

    const nextEnabled =
      typeof data?.settings?.afkEnabled === "boolean"
        ? data.settings.afkEnabled
        : afkEnabled;
    lastFetchedAtMs = Date.now();
    const nextState = setGlobalAfkSettingsLocally({
      afkEnabled: nextEnabled,
      updatedAt:
        typeof data?.settings?.updatedAt === "string"
          ? data.settings.updatedAt
          : new Date().toISOString(),
      updatedBy:
        typeof data?.settings?.updatedBy === "string"
          ? data.settings.updatedBy
          : currentState.updatedBy,
      loaded: true,
    });

    return {
      ok: true,
      settings: nextState,
      message:
        data?.message ||
        (nextEnabled
          ? "Đã BẬT tính năng tự động tạm dừng AFK cho mọi tài khoản."
          : "Đã TẮT tính năng AFK cho mọi tài khoản."),
    };
  } catch {
    return {
      ok: false,
      error: "Lỗi kết nối máy chủ khi cập nhật chế độ AFK.",
    };
  }
}

export function useGlobalAfkSettings(): AfkSettingsState {
  const [state, setState] = useState<AfkSettingsState>(() => currentState);

  useEffect(() => {
    const sync = () => {
      setState(currentState);
    };
    listeners.add(sync);
    sync();
    void fetchGlobalAfkSettings(false);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return state;
}
