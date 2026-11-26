import React, { useState, useEffect } from "react";
import { Book, StudentVocabularyWord, StudentCornellNote } from "../types";
import { safeSetLocalStorage } from "../utils/safeStorage";
import {
  GraduationCap,
  Glasses,
  Timer,
  CheckCircle2,
  BookOpen,
  HelpCircle,
  Sparkles,
  ChevronRight,
  Plus,
  Trash2,
  RotateCw,
  Copy,
  PenTool,
  Bookmark,
  ShieldAlert,
  Flame,
  Clock,
  Eye,
  Minimize2,
  Camera
} from "lucide-react";

interface StudentReadingFeaturesProps {
  book: Book;
  currentPage: number;
  totalPages: number;
  onPageChange?: (page: number) => void;
  onOpenQuiz: () => void;
  isReadingRulerActive: boolean;
  onToggleReadingRuler: () => void;
  isBionicReadingActive: boolean;
  onToggleBionicReading: () => void;
}

const STORAGE_KEY_STUDENT_QUOTA = "readplus_student_session_quota_v1";
const STORAGE_KEY_CORNELL = "readplus_student_cornell_notes_v1";

// Sample literature vocabulary for students
const DEFAULT_STUDENT_VOCABULARY: Record<string, StudentVocabularyWord[]> = {
  "de-men-phieu-luu-ky": [
    {
      id: "v-1",
      word: "Cà khịa",
      category: "Từ ngữ địa phương",
      meaning: "Cố tình trêu chọc, gây gổ, khiêu khích để gây sự với người khác.",
      exampleInBook: "Tôi cà khịa với tất cả mọi người chung quanh: quát mắng Cào Cào, giơ chân đá ghẹo Cà Cuống..."
    },
    {
      id: "v-2",
      word: "Ăn xổi ở thì",
      category: "Thành ngữ",
      meaning: "Lối sống tạm bợ, qua loa, thiếu tính toán lo xa cho tương lai lâu dài.",
      exampleInBook: "Đã vậy tính nết lại ăn xổi ở thì, đào cái tổ nông choèn sát mặt đất..."
    },
    {
      id: "v-3",
      word: "Mẫm bóng",
      category: "Thuật ngữ nghệ thuật",
      meaning: "Béo tốt, tròn trĩnh, mỡ màng, toát lên vẻ khỏe mạnh tràn đầy sức sống của tuổi trẻ.",
      exampleInBook: "Đôi càng tôi mẫm bóng. Những cái vuốt ở chân, ở khoeo cứ cứng dần..."
    },
    {
      id: "v-4",
      word: "Tứ hải giai huynh đệ",
      category: "Hán Việt",
      meaning: "Bốn biển đều là anh em một nhà; tinh thần hòa bình đại đồng, tương thân tương ái giữa muôn loài.",
      exampleInBook: "Lời thề kết nghĩa của Dế Mèn và Dế Trũi trên đường chu du thiên hạ."
    }
  ],
  "chi-pheo-toan-van-goc": [
    {
      id: "v-cp-1",
      word: "Canh điền",
      category: "Từ cổ",
      meaning: "Người làm ruộng thuê cho địa chủ ngày xưa, cần cù chất phác và hiền lành.",
      exampleInBook: "Chí Phèo vốn là một anh canh điền khỏe mạnh, hiền như đất."
    },
    {
      id: "v-cp-2",
      word: "Lưu manh hóa",
      category: "Thuật ngữ nghệ thuật",
      meaning: "Quá trình một con người lương thiện bị hoàn cảnh bất công đẩy vào con đường tội lỗi, mất hết nhân tính.",
      exampleInBook: "Bá Kiến đã biến Chí Phèo thành công cụ đâm thuê chém mướn và con quỷ dữ làng Vũ Đại."
    },
    {
      id: "v-cp-3",
      word: "Bát cháo hành",
      category: "Thuật ngữ nghệ thuật",
      meaning: "Hình tượng nghệ thuật giàu giá trị nhân đạo: biểu tượng của tình người mộc mạc thức tỉnh lương tri Chí Phèo.",
      exampleInBook: "Hương vị bát cháo hành của Thị Nở lần đầu tiên đem hơi ấm tình người đến với Chí."
    }
  ]
};

export const StudentReadingFeatures: React.FC<StudentReadingFeaturesProps> = ({
  book,
  currentPage,
  totalPages,
  onPageChange,
  onOpenQuiz,
  isReadingRulerActive,
  onToggleReadingRuler,
  isBionicReadingActive,
  onToggleBionicReading,
}) => {
  // Student Session Reading Quota (Target pages per study session)
  const [sessionPageTarget, setSessionPageTarget] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_STUDENT_QUOTA);
      if (saved) return parseInt(saved, 10) || 5;
    } catch (_) {}
    return 5;
  });

  const [activeTab, setActiveTab] = useState<"progress" | "vocab" | "cornell" | "pomodoro">("progress");

  // Cornell Notes State
  const [cornellNotes, setCornellNotes] = useState<StudentCornellNote[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CORNELL);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return [
      {
        id: "cn-1",
        bookId: book.id,
        pageNumber: currentPage,
        chapterTitle: book.pages[currentPage - 1]?.chapterTitle || "Bài học",
        cues: ["Bài học đường đời", "Hậu quả thói kiêu ngạo"],
        notes: "- Dế Mèn kiêu ngạo, trêu chị Cốc dẫn đến cái chết oan của Dế Choắt.\n- Lời trăn trối của Dế Choắt: Ở đời có óc phải biết nghĩ, thói hung hăng sớm muộn cũng mang vạ.",
        summary: "Sự bồng bột nông nổi và tính hung hăng bậy bạ phải trả giá đắt. Cần sống thấu hiểu, khiêm nhường và trân trọng đồng loại.",
        createdAt: new Date().toLocaleDateString("vi-VN"),
      },
    ];
  });

  const [newCue, setNewCue] = useState<string>("");
  const [newNoteBody, setNewNoteBody] = useState<string>("");
  const [newSummary, setNewSummary] = useState<string>("");

  // Vocabulary Flashcards State
  const vocabList = DEFAULT_STUDENT_VOCABULARY[book.id] || [
    {
      id: "v-gen-1",
      word: "Nhân sinh quan",
      category: "Hán Việt",
      meaning: "Cách nhìn nhận, đánh giá toàn diện về mục đích, ý nghĩa và giá trị của cuộc sống con người.",
      exampleInBook: `Thông điệp xuyên suốt trong tác phẩm "${book.title}" của ${book.author}.`
    },
    {
      id: "v-gen-2",
      word: "Biện pháp tu từ",
      category: "Thuật ngữ nghệ thuật",
      meaning: "Cách phối hợp sử dụng ngôn từ đặc biệt (so sánh, nhân hóa, ẩn dụ, hoán dụ) nhằm tăng tính biểu cảm và hình tượng.",
      exampleInBook: "Các ngòi bút văn học kinh điển sử dụng để tạo chiều sâu cho tác phẩm."
    }
  ];

  const [activeVocabCardIndex, setActiveVocabCardIndex] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);

  // Student Pomodoro Timer State (25 mins study / 5 mins break)
  const [pomodoroSeconds, setPomodoroSeconds] = useState<number>(25 * 60);
  const [isPomodoroRunning, setIsPomodoroRunning] = useState<boolean>(false);
  const [pomodoroMode, setPomodoroMode] = useState<"study" | "break">("study");

  useEffect(() => {
    let interval: any = null;
    if (isPomodoroRunning) {
      interval = setInterval(() => {
        setPomodoroSeconds((prev) => {
          if (prev <= 1) {
            if (pomodoroMode === "study") {
              setPomodoroMode("break");
              alert("🔔 Hết 25 phút đọc tập trung! Hãy nghỉ giải lao 5 phút, uống nước và cho mắt thư giãn.");
              return 5 * 60;
            } else {
              setPomodoroMode("study");
              alert("✨ Hết thời gian nghỉ ngơi! Bắt đầu phiên đọc tập trung 25 phút tiếp theo nhé.");
              return 25 * 60;
            }
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isPomodoroRunning, pomodoroMode]);

  // Sync cornell notes to localStorage
  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEY_CORNELL, JSON.stringify(cornellNotes));
  }, [cornellNotes]);

  // Calculations for Student Progress
  const bookProgressPercent = Math.min(100, Math.round((currentPage / Math.max(totalPages, 1)) * 100));
  const pagesReadInSession = Math.min(currentPage, sessionPageTarget);
  const sessionQuotaPercent = Math.min(100, Math.round((pagesReadInSession / Math.max(sessionPageTarget, 1)) * 100));
  const isSessionQuotaAchieved = currentPage >= sessionPageTarget;

  const handleAddCornellNote = () => {
    if (!newNoteBody.trim()) return;
    const note: StudentCornellNote = {
      id: `cn-${Date.now()}`,
      bookId: book.id,
      pageNumber: currentPage,
      chapterTitle: book.pages[currentPage - 1]?.chapterTitle || `Trang ${currentPage}`,
      cues: newCue ? newCue.split(",").map((s) => s.trim()).filter(Boolean) : ["Ý chính"],
      notes: newNoteBody,
      summary: newSummary || "Đã nắm trọn vẹn nội dung phần đọc.",
      createdAt: new Date().toLocaleDateString("vi-VN"),
    };
    setCornellNotes([note, ...cornellNotes]);
    setNewCue("");
    setNewNoteBody("");
    setNewSummary("");
  };

  const handleDeleteCornellNote = (id: string) => {
    setCornellNotes(cornellNotes.filter((n) => n.id !== id));
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const currentVocab = vocabList[activeVocabCardIndex] || vocabList[0];

  return (
    <div
      id="student-reading-features-panel"
      className="bg-white/95 dark:bg-stone-900/95 backdrop-blur-md rounded-2xl border border-amber-200/80 dark:border-stone-800 shadow-md p-4 sm:p-5 space-y-4 transition-all"
    >
      {/* Top Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100">
                Góc Đọc Học Sinh & Theo Dõi Tiến Độ
              </h3>
              <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                Học Đường
              </span>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Công cụ hỗ trợ học sinh: Thước đọc tập trung, ghi chú Cornell, từ vựng và thi trắc nghiệm giám sát Camera AI
            </p>
          </div>
        </div>

        {/* Big Action: Open Knowledge Test with Camera Proctor */}
        <button
          type="button"
          id="student-open-quiz-btn"
          onClick={onOpenQuiz}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 via-amber-600 to-amber-700 hover:from-rose-500 hover:to-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
        >
          <Camera className="w-4 h-4" />
          <span>Kiểm Tra Kiến Thức Sách (Giám sát Camera AI)</span>
        </button>
      </div>

      {/* Feature Navigation Tabs */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 overflow-x-auto text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab("progress")}
          className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "progress"
              ? "bg-white dark:bg-stone-900 text-amber-700 dark:text-amber-400 shadow-2xs font-bold"
              : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Tiến độ học tập ({bookProgressPercent}%)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("vocab")}
          className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "vocab"
              ? "bg-white dark:bg-stone-900 text-amber-700 dark:text-amber-400 shadow-2xs font-bold"
              : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Flashcard Từ Khó ({vocabList.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("cornell")}
          className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "cornell"
              ? "bg-white dark:bg-stone-900 text-amber-700 dark:text-amber-400 shadow-2xs font-bold"
              : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
          }`}
        >
          <PenTool className="w-3.5 h-3.5" />
          <span>Ghi Chú Cornell ({cornellNotes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("pomodoro")}
          className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "pomodoro"
              ? "bg-white dark:bg-stone-900 text-amber-700 dark:text-amber-400 shadow-2xs font-bold"
              : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
          }`}
        >
          <Timer className="w-3.5 h-3.5" />
          <span>Pomodoro 25m</span>
        </button>
      </div>

      {/* Quick Visual Study Accessibility Toggles */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          id="student-reading-ruler-toggle"
          onClick={onToggleReadingRuler}
          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
            isReadingRulerActive
              ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
              : "bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-300"
          }`}
        >
          <Glasses className="w-3.5 h-3.5" />
          <span>Thước đọc tập trung (Line Focus): {isReadingRulerActive ? "BẬT" : "TẮT"}</span>
        </button>

        <button
          type="button"
          id="student-bionic-reading-toggle"
          onClick={onToggleBionicReading}
          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
            isBionicReadingActive
              ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
              : "bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-300"
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Đọc nhanh Bionic: {isBionicReadingActive ? "BẬT" : "TẮT"}</span>
        </button>
      </div>

      {/* TAB 1: STUDENT LEARNING PROGRESS BAR & QUOTA */}
      {activeTab === "progress" && (
        <div className="space-y-4 pt-1">
          {/* Progress Level 1: Book Completion */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                <span>Tiến độ đọc toàn tác phẩm: Trang {currentPage} / {totalPages}</span>
              </span>
              <span className="text-amber-600 dark:text-amber-400 font-bold font-serif text-sm">
                {bookProgressPercent}%
              </span>
            </div>
            
            {/* Student Book Progress Bar */}
            <div 
              id="student-book-progress-bar-track"
              className="w-full h-3 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden border border-stone-200 dark:border-stone-700/80 p-0.5"
            >
              <div
                id="student-book-progress-bar-fill"
                className="h-full bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-400 rounded-full transition-all duration-500"
                style={{ width: `${Math.max(3, bookProgressPercent)}%` }}
              />
            </div>
          </div>

          {/* Progress Level 2: Study Session Target Quota */}
          <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-bold text-amber-950 dark:text-amber-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Mục tiêu buổi học hôm nay:</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-xs text-stone-600 dark:text-stone-400">Chỉ tiêu:</span>
                <select
                  value={sessionPageTarget}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSessionPageTarget(v);
                    safeSetLocalStorage(STORAGE_KEY_STUDENT_QUOTA, v.toString());
                  }}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-800 dark:text-amber-300 cursor-pointer"
                >
                  <option value={3}>3 trang / buổi</option>
                  <option value={5}>5 trang / buổi (Khuyên dùng)</option>
                  <option value={8}>8 trang / buổi</option>
                  <option value={10}>10 trang / buổi</option>
                </select>
              </div>
            </div>

            {/* Session Quota Progress Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400 font-medium">
                <span>
                  Đã đạt: <strong>{pagesReadInSession}</strong> / {sessionPageTarget} trang
                </span>
                <span className="font-bold text-amber-600">{sessionQuotaPercent}%</span>
              </div>
              <div className="w-full h-2 bg-white dark:bg-stone-800 rounded-full overflow-hidden border border-amber-200 dark:border-amber-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isSessionQuotaAchieved
                      ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                      : "bg-gradient-to-r from-amber-500 to-amber-600"
                  }`}
                  style={{ width: `${sessionQuotaPercent}%` }}
                />
              </div>
            </div>

            {isSessionQuotaAchieved && (
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-1 pt-0.5">
                <Sparkles className="w-3 h-3 text-emerald-600" />
                <span>Hoan hô! Bạn đã hoàn thành chỉ tiêu bài đọc của buổi học hôm nay!</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: VOCABULARY & GLOSSARY FLASHCARDS */}
      {activeTab === "vocab" && currentVocab && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-stone-700 dark:text-stone-300">
              Thẻ từ khó: {activeVocabCardIndex + 1} / {vocabList.length}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
              {currentVocab.category}
            </span>
          </div>

          {/* Flashcard with 3D Flip */}
          <div
            onClick={() => setIsFlipped((prev) => !prev)}
            className="w-full min-h-[140px] p-5 rounded-2xl border border-amber-300/80 dark:border-amber-800/60 bg-gradient-to-br from-amber-500/5 via-white to-amber-500/10 dark:from-stone-800 dark:via-stone-900 dark:to-amber-950/30 flex flex-col justify-center items-center text-center cursor-pointer shadow-xs hover:border-amber-400 transition-all select-none"
          >
            {!isFlipped ? (
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                  Nhấp để lật xem giải nghĩa
                </span>
                <h4 className="text-xl sm:text-2xl font-serif font-black text-stone-900 dark:text-stone-100">
                  {currentVocab.word}
                </h4>
                {currentVocab.exampleInBook && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 italic max-w-md">
                    "{currentVocab.exampleInBook}"
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2 animate-fadeIn">
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center justify-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Định nghĩa & Bài học
                </span>
                <p className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200 max-w-md leading-relaxed">
                  {currentVocab.meaning}
                </p>
                <span className="text-[10px] text-stone-400 block">
                  (Nhấp chuột để lật lại mặt trước)
                </span>
              </div>
            )}
          </div>

          {/* Flashcard Next / Previous controls */}
          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={activeVocabCardIndex === 0}
              onClick={() => {
                setActiveVocabCardIndex((prev) => Math.max(0, prev - 1));
                setIsFlipped(false);
              }}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 disabled:opacity-40 font-semibold cursor-pointer"
            >
              Thẻ trước
            </button>
            <button
              type="button"
              onClick={() => setIsFlipped((prev) => !prev)}
              className="px-3 py-1.5 text-stone-600 dark:text-stone-400 hover:text-stone-900 flex items-center gap-1 font-medium cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span>Lật thẻ</span>
            </button>
            <button
              type="button"
              disabled={activeVocabCardIndex === vocabList.length - 1}
              onClick={() => {
                setActiveVocabCardIndex((prev) => Math.min(vocabList.length - 1, prev + 1));
                setIsFlipped(false);
              }}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 disabled:opacity-40 font-semibold cursor-pointer"
            >
              Thẻ tiếp theo
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: CORNELL NOTES */}
      {activeTab === "cornell" && (
        <div className="space-y-4 pt-1">
          {/* Note Input */}
          <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700/80 space-y-3">
            <span className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5 text-amber-600" />
              Ghi chép theo phương pháp Cornell (Trang {currentPage}):
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-400 block">
                  Từ khóa / Câu hỏi ôn tập:
                </label>
                <input
                  type="text"
                  value={newCue}
                  onChange={(e) => setNewCue(e.target.value)}
                  placeholder="VD: Nghệ thuật trào phúng, bi kịch..."
                  className="w-full text-xs p-2 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-400 block">
                  Nội dung ghi chép bài học:
                </label>
                <textarea
                  rows={2}
                  value={newNoteBody}
                  onChange={(e) => setNewNoteBody(e.target.value)}
                  placeholder="Ý chính tác phẩm, phân tích nhân vật, câu văn tâm đắc..."
                  className="w-full text-xs p-2 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-400 block">
                Tóm tắt cô đọng (2-3 câu):
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Bài học nhân sinh hoặc thông điệp cốt lõi rút ra..."
                  className="flex-1 text-xs p-2 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                <button
                  type="button"
                  onClick={handleAddCornellNote}
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  Lưu Ghi Chú
                </button>
              </div>
            </div>
          </div>

          {/* List of saved Cornell notes */}
          <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
            {cornellNotes.map((note) => (
              <div
                key={note.id}
                className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs space-y-2"
              >
                <div className="flex items-center justify-between pb-1 border-b border-stone-100 dark:border-stone-800">
                  <span className="font-bold text-stone-900 dark:text-stone-100">
                    Trang {note.pageNumber} • {note.chapterTitle}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-stone-400">{note.createdAt}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteCornellNote(note.id)}
                      className="text-stone-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="bg-amber-50/50 dark:bg-amber-950/20 p-2 rounded-lg">
                    <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 block mb-1">
                      Từ khóa / Cues:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {note.cues.map((c, i) => (
                        <span key={i} className="px-1.5 py-0.5 rounded bg-amber-200/60 dark:bg-amber-900/60 text-[10px] font-medium">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="sm:col-span-2 bg-stone-50 dark:bg-stone-800/50 p-2 rounded-lg">
                    <span className="text-[10px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                      Nội dung:
                    </span>
                    <p className="whitespace-pre-line text-stone-600 dark:text-stone-300">
                      {note.notes}
                    </p>
                  </div>
                </div>

                {note.summary && (
                  <div className="p-2 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 text-emerald-900 dark:text-emerald-200 text-[11px] italic">
                    <strong>Tóm tắt: </strong>{note.summary}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: POMODORO TIMER */}
      {activeTab === "pomodoro" && (
        <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <span className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 justify-center sm:justify-start">
              <Timer className="w-4 h-4 text-amber-600" />
              Đồng hồ tập trung học sinh (Pomodoro):
            </span>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {pomodoroMode === "study"
                ? "📖 Đọc tập trung 25 phút không gián đoạn, rèn luyện tư duy sâu sắc"
                : "☕ Nghỉ ngơi giải lao 5 phút, phóng tầm mắt ra xa để thư giãn cơ mắt"}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-2xl sm:text-3xl font-mono font-black text-amber-600 dark:text-amber-400 px-3 py-1 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-2xs">
              {formatTimer(pomodoroSeconds)}
            </div>

            <button
              type="button"
              id="student-pomodoro-toggle-btn"
              onClick={() => setIsPomodoroRunning((prev) => !prev)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer ${
                isPomodoroRunning
                  ? "bg-rose-600 hover:bg-rose-500 text-white"
                  : "bg-emerald-600 hover:bg-emerald-500 text-white"
              }`}
            >
              {isPomodoroRunning ? "Tạm dừng" : "Bắt đầu"}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsPomodoroRunning(false);
                setPomodoroSeconds(25 * 60);
                setPomodoroMode("study");
              }}
              className="p-2 rounded-xl text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
              title="Đặt lại 25 phút"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentReadingFeatures;
