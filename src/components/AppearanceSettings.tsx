import React, { useState, useRef } from "react";
import { X, Check, Eye, Palette, Sparkles, Sliders, RotateCcw } from "lucide-react";
import { safeSetLocalStorage } from "../utils/safeStorage";

export type AccentColorId =
  | "blue"
  | "emerald"
  | "purple"
  | "amber"
  | "rose"
  | "cyan"
  | "custom";

export interface ThemeColorPreset {
  id: Exclude<AccentColorId, "custom">;
  name: string;
  subtitle: string;
  primaryHex: string;
  darkHex: string;
  lightHex: string;
  gradientClass: string;
}

export const THEME_COLOR_PRESETS: ThemeColorPreset[] = [
  {
    id: "emerald",
    name: "Xanh lá tri thức (Mặc định)",
    subtitle: "Forest Green Academic #1B4332 · #2D6A4F",
    primaryHex: "#1B4332",
    darkHex: "#081C15",
    lightHex: "#D8F3DC",
    gradientClass: "from-[#081C15] via-[#1B4332] to-[#2D6A4F]",
  },
  {
    id: "blue",
    name: "Xanh dương học thuật",
    subtitle: "Xanh Navy #1E3A8A · Royal #2563EB",
    primaryHex: "#2563EB",
    darkHex: "#1E3A8A",
    lightHex: "#EFF6FF",
    gradientClass: "from-[#1E3A8A] to-[#2563EB]",
  },
  {
    id: "purple",
    name: "Tím hoàng gia",
    subtitle: "Sang trọng & Sáng tạo (#7C3AED)",
    primaryHex: "#7C3AED",
    darkHex: "#4C1D95",
    lightHex: "#F5F3FF",
    gradientClass: "from-[#4C1D95] to-[#7C3AED]",
  },
  {
    id: "amber",
    name: "Cam ấm áp",
    subtitle: "Cổ điển & Truyền cảm (#D97706)",
    primaryHex: "#D97706",
    darkHex: "#78350F",
    lightHex: "#FFFBEB",
    gradientClass: "from-[#78350F] to-[#D97706]",
  },
  {
    id: "rose",
    name: "Đỏ hồng ngọc",
    subtitle: "Nổi bật & Nhiệt huyết (#E11D48)",
    primaryHex: "#E11D48",
    darkHex: "#881337",
    lightHex: "#FFF1F2",
    gradientClass: "from-[#881337] to-[#E11D48]",
  },
  {
    id: "cyan",
    name: "Xanh đại dương",
    subtitle: "Khoáng đạt & Dịu mắt (#0284C7)",
    primaryHex: "#0284C7",
    darkHex: "#0C4A6E",
    lightHex: "#F0F9FF",
    gradientClass: "from-[#0C4A6E] to-[#0284C7]",
  },
];

export interface AppearanceConfig {
  theme: "light" | "alabaster" | "dark" | "sepia" | "oled" | "nordic";
  accentColor?: AccentColorId;
  customAccentHex?: string;
  fontSize: number; // 12 - 28
  fontFamily: "Be Vietnam Pro" | "Merriweather" | "Inter" | "Georgia" | "Literata";
  lineHeight: "1.4" | "1.6" | "1.8" | "2.0";
  textAlign: "justify" | "left";
  layoutMode: "reflow" | "page";
  focusMode: boolean;
}

export const DEFAULT_APPEARANCE_CONFIG: AppearanceConfig = {
  theme: "light",
  accentColor: "emerald",
  customAccentHex: "#1B4332",
  fontSize: 17,
  fontFamily: "Literata",
  lineHeight: "1.6",
  textAlign: "left",
  layoutMode: "reflow",
  focusMode: false,
};

function mixHex(hex1: string, hex2: string, weight: number): string {
  const clean1 = hex1.replace("#", "");
  const clean2 = hex2.replace("#", "");
  if (clean1.length !== 6 || clean2.length !== 6) return hex1;
  const r1 = parseInt(clean1.substring(0, 2), 16);
  const g1 = parseInt(clean1.substring(2, 4), 16);
  const b1 = parseInt(clean1.substring(4, 6), 16);
  const r2 = parseInt(clean2.substring(0, 2), 16);
  const g2 = parseInt(clean2.substring(2, 4), 16);
  const b2 = parseInt(clean2.substring(4, 6), 16);

  const r = Math.round(r1 * (1 - weight) + r2 * weight);
  const g = Math.round(g1 * (1 - weight) + g2 * weight);
  const b = Math.round(b1 * (1 - weight) + b2 * weight);
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export function applyAccentColorToDOM(
  accentColor: AccentColorId = "emerald",
  customHex: string = "#1B4332"
) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const customVars = [
    "--color-amber-50",
    "--color-amber-100",
    "--color-amber-200",
    "--color-amber-300",
    "--color-amber-400",
    "--color-amber-500",
    "--color-amber-600",
    "--color-amber-700",
    "--color-amber-800",
    "--color-amber-900",
    "--color-amber-950",
    "--theme-primary",
    "--theme-interactive",
    "--theme-primary-light",
    "--theme-ring-color",
  ];

  if (accentColor === "custom" && /^#[0-9A-Fa-f]{6}$/.test(customHex)) {
    root.setAttribute("data-accent", "custom");
    const c50 = mixHex(customHex, "#FFFFFF", 0.92);
    const c100 = mixHex(customHex, "#FFFFFF", 0.84);
    const c200 = mixHex(customHex, "#FFFFFF", 0.68);
    const c300 = mixHex(customHex, "#FFFFFF", 0.48);
    const c400 = mixHex(customHex, "#FFFFFF", 0.25);
    const c500 = mixHex(customHex, "#FFFFFF", 0.1);
    const c600 = customHex;
    const c700 = mixHex(customHex, "#0F172A", 0.18);
    const c800 = mixHex(customHex, "#0F172A", 0.35);
    const c900 = mixHex(customHex, "#0F172A", 0.52);
    const c950 = mixHex(customHex, "#0F172A", 0.72);

    root.style.setProperty("--color-amber-50", c50);
    root.style.setProperty("--color-amber-100", c100);
    root.style.setProperty("--color-amber-200", c200);
    root.style.setProperty("--color-amber-300", c300);
    root.style.setProperty("--color-amber-400", c400);
    root.style.setProperty("--color-amber-500", c500);
    root.style.setProperty("--color-amber-600", c600);
    root.style.setProperty("--color-amber-700", c700);
    root.style.setProperty("--color-amber-800", c800);
    root.style.setProperty("--color-amber-900", c900);
    root.style.setProperty("--color-amber-950", c950);
    root.style.setProperty("--theme-primary", c900);
    root.style.setProperty("--theme-interactive", c600);
    root.style.setProperty("--theme-primary-light", c50);
    root.style.setProperty("--theme-ring-color", c600);
  } else {
    customVars.forEach((v) => root.style.removeProperty(v));
    root.setAttribute("data-accent", accentColor || "emerald");
  }

  safeSetLocalStorage(
    "readplus_accent_color_v1",
    JSON.stringify({ accentColor, customHex })
  );
}

interface AppearanceProps {
  isOpen: boolean;
  onClose: () => void;
  config: AppearanceConfig;
  onChangeConfig: (newConfig: AppearanceConfig) => void;
}

export const AppearanceSettings: React.FC<AppearanceProps> = ({
  isOpen,
  onClose,
  config,
  onChangeConfig,
}) => {
  const [activeTab, setActiveTab] = useState<"theme" | "font" | "layout">("theme");
  const touchStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);

  if (!isOpen) return null;

  const currentTheme = config.theme || "light";
  const currentAccent = config.accentColor || "emerald";
  const currentCustomHex = config.customAccentHex || "#1B4332";
  const currentFont = config.fontFamily || "Literata";
  const currentSize = config.fontSize || 17;
  const currentLineHeight = config.lineHeight || "1.6";
  const currentAlign = config.textAlign || "left";
  const currentLayout = config.layoutMode || "reflow";
  const currentFocus = Boolean(config.focusMode);

  const handleSelectAccent = (accentId: AccentColorId, hex?: string) => {
    const nextHex = hex || currentCustomHex;
    applyAccentColorToDOM(accentId, nextHex);
    onChangeConfig({
      ...config,
      accentColor: accentId,
      customAccentHex: nextHex,
    });
  };

  // Swipe-down gesture handlers for Mobile Bottom Sheet Drawer
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(Math.min(delta, 240));
    }
  };

  const handleTouchEnd = () => {
    if (dragOffsetY > 90) {
      setDragOffsetY(0);
      touchStartYRef.current = null;
      onClose();
    } else {
      setDragOffsetY(0);
      touchStartYRef.current = null;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-stone-950/45 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl h-[85vh] sm:h-auto sm:max-h-[88vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-stone-900 p-5 sm:p-6 shadow-2xl border-t sm:border border-stone-200/90 dark:border-stone-800 flex flex-col overflow-hidden transition-transform duration-150"
        style={{
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Bottom Sheet Drag Handle */}
        <div
          className="sm:hidden pb-3 pt-1 cursor-grab active:cursor-grabbing shrink-0"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div className="w-12 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700 mx-auto" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-stone-200/80 dark:border-stone-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-900 text-white flex items-center justify-center shrink-0">
              <Palette className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Tùy chỉnh giao diện & Kiểu chữ
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Chuẩn hóa hệ màu Academic Blue và phông chữ tiếng Việt
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            id="close-appearance-modal-btn"
            className="p-2 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            title="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Control Tabs */}
        <div className="flex gap-1 my-3.5 p-1 bg-stone-100 dark:bg-stone-800/80 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("theme")}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === "theme"
                ? "bg-white dark:bg-stone-900 shadow-2xs text-amber-900 dark:text-amber-400"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Bảng màu</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("font")}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === "font"
                ? "bg-white dark:bg-stone-900 shadow-2xs text-amber-900 dark:text-amber-400"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Kiểu chữ</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("layout")}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === "layout"
                ? "bg-white dark:bg-stone-900 shadow-2xs text-amber-900 dark:text-amber-400"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Bố cục đọc</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="space-y-5 py-1 overflow-y-auto pr-1 flex-1">
          {activeTab === "theme" && (
            <div className="space-y-5">
              {/* Primary Accent Color Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Hệ màu chủ đạo (Primary Theme)
                  </label>
                  <span className="text-[11px] text-stone-500">
                    Lưu tự động vào trình duyệt
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {THEME_COLOR_PRESETS.map((preset) => {
                    const isSelected = currentAccent === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        id={`theme-preset-${preset.id}-btn`}
                        onClick={() => handleSelectAccent(preset.id, preset.primaryHex)}
                        className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                          isSelected
                            ? "border-amber-600 bg-amber-50/50 dark:bg-amber-950/30"
                            : "border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-stone-300"
                        }`}
                      >
                        <div
                          className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-white"
                          style={{ backgroundColor: preset.darkHex }}
                        >
                          {isSelected ? (
                            <Check className="w-4 h-4 text-white" />
                          ) : (
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: preset.primaryHex }}
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                            {preset.name}
                          </div>
                          <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                            {preset.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Color Picker */}
                <div className="p-3 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/40 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <label
                      htmlFor="custom-accent-color-picker"
                      className="relative w-8 h-8 rounded-lg overflow-hidden border border-stone-300 dark:border-stone-700 cursor-pointer shrink-0"
                      style={{ backgroundColor: currentCustomHex }}
                    >
                      <input
                        id="custom-accent-color-picker"
                        type="color"
                        value={currentCustomHex}
                        onChange={(e) => handleSelectAccent("custom", e.target.value)}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </label>
                    <div>
                      <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        Tùy chọn mã màu cá nhân
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Chạm vào ô màu để chọn sắc thái riêng
                      </p>
                    </div>
                  </div>
                  {currentAccent === "custom" && (
                    <span className="text-xs font-mono font-semibold text-amber-600">
                      {currentCustomHex.toUpperCase()}
                    </span>
                  )}
                </div>
              </div>

              {/* Surface / Canvas Mode */}
              <div className="space-y-2.5 pt-3 border-t border-stone-200/80 dark:border-stone-800">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
                  Màu nền không gian đọc (Canvas & Surface)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: "light",
                      name: "Slate Sáng",
                      sub: "Chuẩn #F8FAFC",
                      bg: "bg-[#F8FAFC]",
                      text: "text-[#0F172A]",
                      border: "border-stone-200",
                    },
                    {
                      id: "alabaster",
                      name: "Giấy Kem",
                      sub: "Dịu mắt ban ngày",
                      bg: "bg-[#FBF9F5]",
                      text: "text-[#2C2A29]",
                      border: "border-stone-200",
                    },
                    {
                      id: "sepia",
                      name: "Sepia Cổ điển",
                      sub: "Tông giấy ấm",
                      bg: "bg-[#F4ECD8]",
                      text: "text-[#3E3123]",
                      border: "border-stone-300",
                    },
                    {
                      id: "dark",
                      name: "Slate Tối",
                      sub: "Ban đêm #0F172A",
                      bg: "bg-[#0F172A]",
                      text: "text-stone-100",
                      border: "border-stone-700",
                    },
                    {
                      id: "nordic",
                      name: "Nordic Slate",
                      sub: "Xanh đêm dịu",
                      bg: "bg-[#0E1420]",
                      text: "text-[#DCE4EE]",
                      border: "border-sky-900",
                    },
                    {
                      id: "oled",
                      name: "OLED Black",
                      sub: "Đen tuyền",
                      bg: "bg-black",
                      text: "text-stone-300",
                      border: "border-stone-800",
                    },
                  ].map((item) => {
                    const isSelected = currentTheme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, theme: item.id as any })}
                        className={`p-3 rounded-2xl border flex flex-col text-left transition-all cursor-pointer ${item.bg} ${item.border} ${
                          isSelected ? "ring-2 ring-amber-600" : "opacity-90 hover:opacity-100"
                        }`}
                      >
                        <div className="flex items-center justify-between w-full mb-0.5">
                          <span className={`text-xs font-bold ${item.text}`}>{item.name}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        </div>
                        <span className={`text-[11px] opacity-75 ${item.text}`}>{item.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === "font" && (
            <div className="space-y-4">
              <div className="bg-stone-50 dark:bg-stone-800/50 p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Cỡ chữ nội dung đọc
                  </label>
                  <span className="text-xs font-mono font-bold text-amber-900 dark:text-amber-300">
                    {currentSize}px
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-stone-400 font-serif">A</span>
                  <input
                    type="range"
                    min="14"
                    max="26"
                    step="1"
                    value={currentSize}
                    onChange={(e) => onChangeConfig({ ...config, fontSize: Number(e.target.value) })}
                    className="w-full accent-amber-600 cursor-pointer h-1.5 bg-stone-200 dark:bg-stone-700 rounded-lg"
                  />
                  <span className="text-lg text-stone-700 dark:text-stone-300 font-serif font-bold">A</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-2">
                  Phông chữ tối ưu dấu thanh tiếng Việt
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      id: "Literata",
                      name: "Literata (Khuyến nghị)",
                      style: "font-serif",
                      badge: "Serif đọc sách kỹ thuật số",
                    },
                    {
                      id: "Merriweather",
                      name: "Merriweather",
                      style: "font-serif",
                      badge: "Serif học thuật cổ điển",
                    },
                    {
                      id: "Inter",
                      name: "Plus Jakarta / Inter",
                      style: "font-sans",
                      badge: "Sans-serif hiện đại sắc nét",
                    },
                    {
                      id: "Georgia",
                      name: "Georgia",
                      style: "font-serif",
                      badge: "Văn học truyền thống",
                    },
                  ].map((f) => {
                    const isSelected = currentFont === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, fontFamily: f.id as any })}
                        className={`p-3 rounded-2xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-amber-50/70 dark:bg-amber-950/40 border-amber-600 text-stone-900 dark:text-stone-100 font-bold"
                            : "bg-white dark:bg-stone-800/60 border-stone-200/80 dark:border-stone-700 text-stone-800 dark:text-stone-200"
                        }`}
                      >
                        <div>
                          <div className={`text-sm ${f.style}`}>{f.name}</div>
                          <div className="text-[11px] text-stone-500">{f.badge}</div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-amber-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-2">
                  Căn chỉnh lề văn bản
                </label>
                <div className="flex gap-2">
                  {[
                    { id: "left", label: "Căn trái tự nhiên" },
                    { id: "justify", label: "Căn đều 2 bên" },
                  ].map((align) => {
                    const isSelected = currentAlign === align.id;
                    return (
                      <button
                        key={align.id}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, textAlign: align.id as any })}
                        className={`flex-1 py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? "border-amber-600 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300"
                            : "border-stone-200/80 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                        }`}
                      >
                        {align.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === "layout" && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-2">
                  Chiều cao dòng (Line Height)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: "1.4", label: "1.4x", note: "Gọn" },
                    { id: "1.6", label: "1.6x", note: "Chuẩn" },
                    { id: "1.8", label: "1.8x", note: "Thoáng" },
                    { id: "2.0", label: "2.0x", note: "Rộng" },
                  ].map((lh) => {
                    const isSelected = currentLineHeight === lh.id;
                    return (
                      <button
                        key={lh.id}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, lineHeight: lh.id as any })}
                        className={`py-2.5 px-2 rounded-2xl border text-center transition-colors cursor-pointer ${
                          isSelected
                            ? "border-amber-600 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 font-bold"
                            : "border-stone-200/80 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                        }`}
                      >
                        <div className="text-xs font-bold">{lh.label}</div>
                        <div className="text-[10px] text-stone-500">{lh.note}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-2">
                  Chế độ hiển thị sách PDF
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      id: "reflow",
                      title: "Chế độ Văn bản (Reflow)",
                      desc: "Tùy biến phông chữ Literata, cỡ chữ và màu nền",
                    },
                    {
                      id: "page",
                      title: "Trang in gốc (Page View)",
                      desc: "Giữ nguyên bố cục dàn trang PDF ban đầu",
                    },
                  ].map((mode) => {
                    const isSelected = currentLayout === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, layoutMode: mode.id as any })}
                        className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer ${
                          isSelected
                            ? "border-amber-600 bg-amber-50/70 dark:bg-amber-950/40"
                            : "border-stone-200/80 dark:border-stone-700"
                        }`}
                      >
                        <div className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center justify-between mb-1">
                          <span>{mode.title}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-stone-500 leading-relaxed">{mode.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200/80 dark:border-stone-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                    Chế độ Tập trung (Focus Mode)
                  </div>
                  <div className="text-[11px] text-stone-500">
                    Tự động thu gọn thanh công cụ khi đang đọc sách
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, focusMode: !currentFocus })}
                  className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    currentFocus ? "bg-amber-600 justify-end" : "bg-stone-300 dark:bg-stone-700 justify-start"
                  }`}
                >
                  <div className="bg-white w-4 h-4 rounded-full shadow-2xs" />
                </button>
              </div>
            </div>
          )}

          {/* Live Typography Preview */}
          <div className="p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/30">
            <div className="flex items-center justify-between text-xs font-medium text-stone-500 mb-2">
              <span className="flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-amber-600" />
                Bản xem trước (Literata / Plus Jakarta Sans)
              </span>
            </div>
            <div
              className={`p-4 rounded-xl border ${
                currentTheme === "alabaster"
                  ? "bg-[#FBF9F5] text-[#2C2A29] border-stone-200"
                  : currentTheme === "sepia"
                  ? "bg-[#F4ECD8] text-[#3E3123] border-stone-300"
                  : currentTheme === "dark"
                  ? "bg-[#0F172A] text-stone-200 border-stone-800"
                  : currentTheme === "nordic"
                  ? "bg-[#0E1420] text-[#DCE4EE] border-sky-950"
                  : currentTheme === "oled"
                  ? "bg-black text-stone-300 border-stone-900"
                  : "bg-white text-[#0F172A] border-stone-200/80"
              }`}
              style={{
                fontFamily:
                  currentFont === "Merriweather" || currentFont === "Georgia" || currentFont === "Literata"
                    ? "'Literata', 'Merriweather', Georgia, serif"
                    : "'Plus Jakarta Sans', 'Inter', sans-serif",
                fontSize: `${currentSize}px`,
                lineHeight: currentLineHeight,
                textAlign: currentAlign,
              }}
            >
              "Người ta chỉ có thể nhìn thấy rõ ràng bằng trái tim. Những gì cốt lõi nhất thì vô hình đối với mắt trần."
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-stone-200/80 dark:border-stone-800 shrink-0 flex items-center gap-2.5">
          <button
            type="button"
            id="reset-default-theme-btn"
            onClick={() => {
              applyAccentColorToDOM("emerald", "#1B4332");
              onChangeConfig(DEFAULT_APPEARANCE_CONFIG);
            }}
            className="px-3.5 py-2.5 rounded-lg border border-stone-200/80 dark:border-stone-700 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Mặc định</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 bg-amber-900 hover:bg-amber-600 text-white font-semibold text-xs sm:text-sm rounded-lg transition-colors cursor-pointer"
          >
            Áp dụng thiết lập
          </button>
        </div>
      </div>
    </div>
  );
};

export default AppearanceSettings;
