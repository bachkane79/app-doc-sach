import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  Upload,
  FileText,
  FileCode,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  Search,
  BookOpen,
  Database,
  ExternalLink,
} from "lucide-react";
import { UnifiedCatalogItem } from "../types";
import { getStoredAuthHeader } from "../services/sqlApiClient";

interface AdminCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCatalogUpdated?: () => void;
}

export const AdminCatalogModal: React.FC<AdminCatalogModalProps> = ({
  isOpen,
  onClose,
  onCatalogUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<"import_json" | "import_csv" | "add_manual" | "upload_content" | "list">("import_json");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // JSON Import state
  const [jsonInput, setJsonInput] = useState("");

  // CSV Import state
  const [csvInput, setCsvInput] = useState("");

  // Manual Add Form state
  const [manualTitle, setManualTitle] = useState("");
  const [manualAuthors, setManualAuthors] = useState("");
  const [manualLang, setManualLang] = useState("vi");
  const [manualAltTitles, setManualAltTitles] = useState("");
  const [manualPublisher, setManualPublisher] = useState("");
  const [manualYear, setManualYear] = useState("");
  const [manualIsbn, setManualIsbn] = useState("");
  const [manualAccessLevel, setManualAccessLevel] = useState<"full_text" | "preview" | "external_source" | "metadata_only">("metadata_only");
  const [manualRights, setManualRights] = useState<"public_domain" | "copyrighted" | "creative_commons" | "undetermined">("public_domain");
  const [manualSourceUrl, setManualSourceUrl] = useState("");
  const [manualDescription, setManualDescription] = useState("");

  // Upload Full Content state
  const [contentTitle, setContentTitle] = useState("");
  const [contentAuthor, setContentAuthor] = useState("");
  const [contentText, setContentText] = useState("");
  const [contentRights, setContentRights] = useState("Tác phẩm thuộc phạm vi công cộng (Public Domain)");
  const [contentEvidence, setContentEvidence] = useState("");

  // Catalog list state
  const [catalogItems, setCatalogItems] = useState<UnifiedCatalogItem[]>([]);
  const [listSearch, setListSearch] = useState("");

  useEffect(() => {
    if (isOpen) {
      loadCatalogList();
    }
  }, [isOpen]);

  const notify = (text: string, type: "success" | "error" = "success") => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 5000);
  };

  const loadCatalogList = async () => {
    try {
      const res = await fetch("/api/catalog/works");
      if (res.ok) {
        const data = await res.json();
        setCatalogItems(data.works || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // 1. Submit JSON import
  const handleImportJson = async () => {
    if (!jsonInput.trim()) {
      notify("Vui lòng dán nội dung JSON hợp lệ.", "error");
      return;
    }
    try {
      const parsed = JSON.parse(jsonInput);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      setIsLoading(true);

      const res = await fetch("/api/catalog/import-json", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getStoredAuthHeader() },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (res.ok) {
        notify(data.message || `Đã nạp ${data.count} tác phẩm.`, "success");
        setJsonInput("");
        loadCatalogList();
        if (onCatalogUpdated) onCatalogUpdated();
      } else {
        notify(data.error || "Lỗi nạp JSON.", "error");
      }
    } catch (e: any) {
      notify(`JSON không đúng cú pháp: ${e.message}`, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Submit CSV import
  const handleImportCsv = async () => {
    if (!csvInput.trim()) {
      notify("Vui lòng dán nội dung CSV hợp lệ.", "error");
      return;
    }
    try {
      setIsLoading(true);
      const res = await fetch("/api/catalog/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getStoredAuthHeader() },
        body: JSON.stringify({ csvText: csvInput }),
      });
      const data = await res.json();
      if (res.ok) {
        notify(data.message || `Đã nạp ${data.count} tác phẩm từ CSV.`, "success");
        setCsvInput("");
        loadCatalogList();
        if (onCatalogUpdated) onCatalogUpdated();
      } else {
        notify(data.error || "Lỗi nạp CSV.", "error");
      }
    } catch (e: any) {
      notify(`Lỗi: ${e.message}`, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // 3. Submit Manual Add
  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) {
      notify("Vui lòng nhập tên tác phẩm.", "error");
      return;
    }
    const authors = manualAuthors
      .split(/[,;\n]/)
      .map((a) => a.trim())
      .filter(Boolean);

    const alts = manualAltTitles
      .split(/[,;\n]/)
      .map((a) => a.trim())
      .filter(Boolean);

    setIsLoading(true);
    try {
      const res = await fetch("/api/catalog/works", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getStoredAuthHeader() },
        body: JSON.stringify({
          title: manualTitle.trim(),
          authors: authors.length > 0 ? authors : ["Chưa rõ tác giả"],
          language: manualLang,
          alternateTitles: alts,
          publisher: manualPublisher.trim() || undefined,
          publishedYear: manualYear.trim() || undefined,
          isbn: manualIsbn.trim() || undefined,
          accessLevel: manualAccessLevel,
          rightsStatus: manualRights,
          sourceUrl: manualSourceUrl.trim() || undefined,
          description: manualDescription.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        notify(`Đã thêm tác phẩm "${manualTitle}" vào danh mục thành công.`, "success");
        setManualTitle("");
        setManualAuthors("");
        setManualAltTitles("");
        setManualPublisher("");
        setManualYear("");
        setManualIsbn("");
        setManualSourceUrl("");
        setManualDescription("");
        loadCatalogList();
        if (onCatalogUpdated) onCatalogUpdated();
      } else {
        notify(data.error || "Lỗi thêm tác phẩm.", "error");
      }
    } catch (err: any) {
      notify(`Lỗi: ${err.message}`, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Submit Full Text Upload
  const handleUploadContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentTitle.trim() || !contentText.trim()) {
      notify("Vui lòng nhập tên sách và nội dung văn bản.", "error");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch("/api/catalog/upload-content", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getStoredAuthHeader() },
        body: JSON.stringify({
          title: contentTitle.trim(),
          author: contentAuthor.trim() || "Chưa rõ tác giả",
          contentText: contentText.trim(),
          rightsDeclaration: contentRights,
          rightsEvidenceUrl: contentEvidence.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        notify(data.message || "Đã nạp toàn văn thành công.", "success");
        setContentTitle("");
        setContentAuthor("");
        setContentText("");
        setContentEvidence("");
        loadCatalogList();
        if (onCatalogUpdated) onCatalogUpdated();
      } else {
        notify(data.error || "Lỗi nạp nội dung.", "error");
      }
    } catch (err: any) {
      notify(`Lỗi: ${err.message}`, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // 5. Delete an item
  const handleDeleteItem = async (id: string, title: string) => {
    if (!confirm(`Bạn có chắc muốn xóa tác phẩm "${title}" khỏi danh mục nạp?`)) return;
    try {
      const res = await fetch(`/api/catalog/works/${id}`, {
        method: "DELETE",
        headers: getStoredAuthHeader(),
      });
      if (res.ok) {
        notify(`Đã xóa "${title}".`, "success");
        loadCatalogList();
        if (onCatalogUpdated) onCatalogUpdated();
      }
    } catch (err: any) {
      notify(`Lỗi xóa: ${err.message}`, "error");
    }
  };

  if (!isOpen) return null;

  const filteredCatalog = catalogItems.filter((i) => {
    const q = listSearch.toLowerCase();
    return (
      i.title.toLowerCase().includes(q) ||
      i.authors.some((a) => a.toLowerCase().includes(q)) ||
      (i.publisher && i.publisher.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-white dark:bg-stone-900 rounded-2xl shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <span>Quản Trị Danh Mục & Kho Sách Việt</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-sans font-semibold">
                  Dữ Liệu Thật
                </span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Nhập danh mục CSV/JSON, bổ sung tên tác phẩm, tác giả, tên gọi khác và nạp file toàn văn có bản quyền
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-stone-200/50 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex overflow-x-auto px-5 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 gap-2 pt-2 scrollbar-none">
          <button
            onClick={() => setActiveTab("import_json")}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
              activeTab === "import_json"
                ? "border-amber-600 text-amber-700 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/20"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>Nhập JSON</span>
          </button>
          <button
            onClick={() => setActiveTab("import_csv")}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
              activeTab === "import_csv"
                ? "border-amber-600 text-amber-700 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/20"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Nhập CSV</span>
          </button>
          <button
            onClick={() => setActiveTab("add_manual")}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
              activeTab === "add_manual"
                ? "border-amber-600 text-amber-700 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/20"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm Tác Phẩm Thủ Công</span>
          </button>
          <button
            onClick={() => setActiveTab("upload_content")}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
              activeTab === "upload_content"
                ? "border-amber-600 text-amber-700 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/20"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Nạp Nội Dung File Có Bản Quyền</span>
          </button>
          <button
            onClick={() => setActiveTab("list")}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
              activeTab === "list"
                ? "border-amber-600 text-amber-700 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/20"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Kho Tác Phẩm ({catalogItems.length})</span>
          </button>
        </div>

        {/* Feedback Message */}
        {statusMsg && (
          <div
            className={`mx-5 mt-3 p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
              statusMsg.type === "success"
                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                : "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
            }`}
          >
            {statusMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* TAB 1: JSON IMPORT */}
          {activeTab === "import_json" && (
            <div className="space-y-4">
              <div className="bg-amber-50/60 dark:bg-amber-950/20 p-3.5 rounded-xl border border-amber-200/60 dark:border-amber-900/40 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <p className="font-semibold">Mẫu JSON chuẩn các trường:</p>
                <code className="block bg-white dark:bg-stone-950 p-2.5 rounded-lg border border-amber-200 dark:border-amber-800 font-mono text-[11px] overflow-x-auto text-stone-800 dark:text-stone-200">
                  {`[
  {
    "title": "Vợ chồng A Phủ",
    "authors": ["Tô Hoài"],
    "language": "vi",
    "alternateTitles": ["Vo chong A Phu", "Truyện Tây Bắc"],
    "publishedYear": 1952,
    "publisher": "Hội Văn nghệ Việt Nam",
    "accessLevel": "metadata_only",
    "rightsStatus": "copyrighted",
    "rightsEvidenceUrl": "https://nxbkimdong.com.vn",
    "description": "Tác phẩm trong tập Truyện Tây Bắc của Tô Hoài."
  }
]`}
                </code>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                  Dán nội dung JSON vào đây:
                </label>
                <textarea
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                  placeholder="Dán mảng JSON các tác phẩm..."
                  rows={8}
                  className="w-full p-3 font-mono text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                onClick={handleImportJson}
                disabled={isLoading || !jsonInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>Nạp Dữ Liệu JSON</span>
              </button>
            </div>
          )}

          {/* TAB 2: CSV IMPORT */}
          {activeTab === "import_csv" && (
            <div className="space-y-4">
              <div className="bg-stone-100 dark:bg-stone-800/60 p-3.5 rounded-xl text-xs text-stone-700 dark:text-stone-300 space-y-1">
                <p className="font-semibold">Cấu trúc dòng tiêu đề CSV được hỗ trợ:</p>
                <p className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                  title,authors,year,isbn,language,accessLevel,rightsStatus,sourceUrl,description
                </p>
                <p className="text-[11px] text-stone-500">
                  Ví dụ accessLevel: full_text | preview | external_source | metadata_only
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                  Dán nội dung CSV vào đây:
                </label>
                <textarea
                  value={csvInput}
                  onChange={(e) => setCsvInput(e.target.value)}
                  placeholder={`title,authors,year,language,accessLevel,rightsStatus\nChí Phèo,Nam Cao,1941,vi,full_text,public_domain\nVợ chồng A Phủ,Tô Hoài,1952,vi,metadata_only,copyrighted`}
                  rows={8}
                  className="w-full p-3 font-mono text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                onClick={handleImportCsv}
                disabled={isLoading || !csvInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>Nạp Dữ Liệu CSV</span>
              </button>
            </div>
          )}

          {/* TAB 3: MANUAL ADD */}
          {activeTab === "add_manual" && (
            <form onSubmit={handleManualAdd} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Tên tác phẩm (Work title) *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="VD: Vợ chồng A Phủ"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Tác giả (phân tách bởi dấu phẩy) *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualAuthors}
                    onChange={(e) => setManualAuthors(e.target.value)}
                    placeholder="VD: Tô Hoài"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Tên gọi khác / Tên không dấu (alternateTitles)
                  </label>
                  <input
                    type="text"
                    value={manualAltTitles}
                    onChange={(e) => setManualAltTitles(e.target.value)}
                    placeholder="VD: Vo chong A Phu, Mị và A Phủ"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Năm ra đời
                    </label>
                    <input
                      type="text"
                      value={manualYear}
                      onChange={(e) => setManualYear(e.target.value)}
                      placeholder="VD: 1952"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Ngôn ngữ
                    </label>
                    <select
                      value={manualLang}
                      onChange={(e) => setManualLang(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="vi">Tiếng Việt (vi)</option>
                      <option value="en">English (en)</option>
                      <option value="fr">Français (fr)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Nhà xuất bản / Đơn vị ấn hành
                  </label>
                  <input
                    type="text"
                    value={manualPublisher}
                    onChange={(e) => setManualPublisher(e.target.value)}
                    placeholder="VD: NXB Kim Đồng / Hội Văn nghệ"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Mã chuẩn ISBN (nếu có)
                  </label>
                  <input
                    type="text"
                    value={manualIsbn}
                    onChange={(e) => setManualIsbn(e.target.value)}
                    placeholder="VD: 978-604-2-12345-6"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Trạng thái truy cập (accessLevel) *
                  </label>
                  <select
                    value={manualAccessLevel}
                    onChange={(e: any) => setManualAccessLevel(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="full_text">Có bản đọc (Toàn văn 100% trong kho)</option>
                    <option value="preview">Có bản xem trước (Trích đoạn hợp pháp)</option>
                    <option value="external_source">Đọc tại nguồn (Liên kết trực tiếp uy tín)</option>
                    <option value="metadata_only">Chỉ có thông tin (Chưa có bản đọc trong kho)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Tình trạng bản quyền (rightsStatus) *
                  </label>
                  <select
                    value={manualRights}
                    onChange={(e: any) => setManualRights(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="public_domain">Phạm vi công cộng (Public Domain)</option>
                    <option value="copyrighted">Có bản quyền thương mại (Copyrighted)</option>
                    <option value="creative_commons">Giấy phép mở (Creative Commons)</option>
                    <option value="undetermined">Chưa xác định</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Link nguồn / Bằng chứng bản quyền (sourceUrl)
                  </label>
                  <input
                    type="url"
                    value={manualSourceUrl}
                    onChange={(e) => setManualSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Mô tả tác phẩm (Description)
                  </label>
                  <textarea
                    value={manualDescription}
                    onChange={(e) => setManualDescription(e.target.value)}
                    placeholder="Tóm tắt bối cảnh, giá trị nghệ thuật..."
                    rows={3}
                    className="w-full p-2.5 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Lưu Tác Phẩm Vào Danh Mục</span>
              </button>
            </form>
          )}

          {/* TAB 4: UPLOAD FULL CONTENT */}
          {activeTab === "upload_content" && (
            <form onSubmit={handleUploadContent} className="space-y-4">
              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Quy tắc nạp toàn văn có quyền sử dụng:</span>
                </p>
                <p>
                  Chỉ nạp toàn văn từ các tác phẩm thuộc phạm vi công cộng hoặc có sự đồng ý của tác giả/nhà xuất bản.
                  Hệ thống sẽ tự động phân trang theo chương hoặc đoạn văn hợp lý để đọc mượt mà.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Tên tác phẩm *
                  </label>
                  <input
                    type="text"
                    required
                    value={contentTitle}
                    onChange={(e) => setContentTitle(e.target.value)}
                    placeholder="VD: Nhật Ký Trong Tù"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Tác giả *
                  </label>
                  <input
                    type="text"
                    required
                    value={contentAuthor}
                    onChange={(e) => setContentAuthor(e.target.value)}
                    placeholder="VD: Hồ Chí Minh"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Tuyên bố quyền sử dụng *
                  </label>
                  <input
                    type="text"
                    required
                    value={contentRights}
                    onChange={(e) => setContentRights(e.target.value)}
                    placeholder="VD: Phạm vi công cộng (Public Domain)"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Link chứng minh quyền / Nguồn số hóa
                  </label>
                  <input
                    type="url"
                    value={contentEvidence}
                    onChange={(e) => setContentEvidence(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Nội dung toàn văn (dán text hoặc chia theo Chương I, Chương II...) *
                  </label>
                  <textarea
                    required
                    value={contentText}
                    onChange={(e) => setContentText(e.target.value)}
                    placeholder="Dán toàn bộ nội dung văn bản tác phẩm vào đây..."
                    rows={10}
                    className="w-full p-3 font-mono text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>Xác Nhận & Nạp Toàn Văn</span>
              </button>
            </form>
          )}

          {/* TAB 5: CATALOG WORK LIST */}
          {activeTab === "list" && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  placeholder="Lọc tác phẩm trong danh mục theo tên, tác giả..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {filteredCatalog.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-800/40 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-stone-900 dark:text-stone-100 text-sm">
                          {item.title}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-medium">
                          {item.language === "vi" ? "Tiếng Việt" : item.language}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            item.accessLevel === "full_text"
                              ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300"
                              : item.accessLevel === "preview"
                              ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                              : item.accessLevel === "external_source"
                              ? "bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300"
                              : "bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300"
                          }`}
                        >
                          {item.accessLevel === "full_text"
                            ? "Có bản đọc"
                            : item.accessLevel === "preview"
                            ? "Có bản xem trước"
                            : item.accessLevel === "external_source"
                            ? "Đọc tại nguồn"
                            : "Chỉ có thông tin"}
                        </span>
                      </div>
                      <p className="text-stone-600 dark:text-stone-400">
                        Tác giả: <span className="font-medium text-stone-800 dark:text-stone-200">{item.authors.join(", ")}</span>
                        {item.publishedYear ? ` • Năm: ${item.publishedYear}` : ""}
                        {item.publisher ? ` • NXB: ${item.publisher}` : ""}
                      </p>
                      {item.alternateTitles && item.alternateTitles.length > 0 && (
                        <p className="text-[11px] text-stone-500">
                          Tên khác: {item.alternateTitles.join(", ")}
                        </p>
                      )}
                      {item.sourceUrl && (
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-amber-600 hover:underline"
                        >
                          <span>Nguồn liên kết</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {item.provider === "admin_imported" && (
                      <button
                        onClick={() => handleDeleteItem(item.id, item.title)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 cursor-pointer"
                        title="Xóa tác phẩm này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}

                {filteredCatalog.length === 0 && (
                  <p className="py-8 text-center text-stone-400 text-xs">
                    Không tìm thấy tác phẩm nào phù hợp trong danh mục.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500">
          <span>Hệ thống READ+ đảm bảo nguyên tắc dữ liệu thật 100%</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminCatalogModal;
