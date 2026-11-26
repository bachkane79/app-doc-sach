import React, { useState } from "react";
import { Sparkles, X, Loader2, BookOpen, Heart, Compass, CheckCircle2 } from "lucide-react";
import Markdown from "react-markdown";

interface BookFinderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectRecommendedBook?: (title: string) => void;
}

export const BookFinderModal: React.FC<BookFinderModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [mood, setMood] = useState<string>("Cần động lực và cảm hứng sống");
  const [topic, setTopic] = useState<string>("Văn học kinh điển và Triết lý phát triển");
  const [customRequest, setCustomRequest] = useState<string>("");
  const [recommendations, setRecommendations] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const moodPresets = [
    "Cần động lực và cảm hứng",
    "Muốn tìm sự tĩnh lặng bình an",
    "Khám phá trí tuệ và tư duy",
    "Đang mệt mỏi sau ngày dài",
    "Hồi hộp ly kỳ phiêu lưu",
  ];

  const topicPresets = [
    "Văn học & Nghệ thuật",
    "Tâm lý học & Não bộ",
    "Triết học ứng dụng",
    "Kinh doanh & Phát triển",
    "Khoa học & Vũ trụ",
  ];

  const handleFindBooks = async () => {
    setIsLoading(true);
    setError(null);
    setRecommendations(null);

    try {
      const res = await fetch("/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mood,
          topic,
          currentFavorites: customRequest,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể tìm sách lúc này.");
      }

      setRecommendations(data.recommendations);
    } catch (err: any) {
      setError(err.message || "Lỗi khi gọi Gemini AI.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Modal Header */}
        <div className="p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/50 dark:bg-stone-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                Tìm sách cho tôi (AI Book Curator)
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Gemini lắng nghe tâm trạng và đề xuất cuốn sách chạm đúng tâm tư của bạn
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Mood selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300 flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-amber-600" />
              <span>Tâm trạng hôm nay của bạn?</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {moodPresets.map((m) => (
                <button
                  key={m}
                  onClick={() => setMood(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    mood === m
                      ? "bg-amber-600 text-white"
                      : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Topic selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-amber-600" />
              <span>Chủ đề bạn quan tâm?</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {topicPresets.map((t) => (
                <button
                  key={t}
                  onClick={() => setTopic(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    topic === t
                      ? "bg-stone-900 dark:bg-stone-100 text-stone-100 dark:text-stone-900"
                      : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Custom description / note */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
              Gợi ý thêm về sở thích của bạn (Tùy chọn)
            </label>
            <input
              type="text"
              value={customRequest}
              onChange={(e) => setCustomRequest(e.target.value)}
              placeholder="Ví dụ: Tôi thích các tác phẩm có giọng văn nhẹ nhàng như Haruki Murakami..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {/* Submit button */}
          <button
            onClick={handleFindBooks}
            disabled={isLoading}
            id="start-find-books-btn"
            className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Gemini đang tuyển chọn sách cho bạn...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Đề xuất sách phù hợp với tôi</span>
              </>
            )}
          </button>

          {/* Error notice */}
          {error && (
            <div className="p-3.5 rounded-xl bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs leading-relaxed">
              {error}
            </div>
          )}

          {/* AI Output Recommendations */}
          {recommendations && (
            <div className="p-5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider border-b border-amber-200/50 dark:border-amber-900/40 pb-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Tuyển tập sách gợi ý từ Gemini AI</span>
              </div>
              <div className="text-xs sm:text-sm prose prose-stone dark:prose-invert max-w-none leading-relaxed">
                <Markdown>{recommendations}</Markdown>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BookFinderModal;
