import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Book,
  BookQuiz,
  QuizQuestion,
  QuizResult,
  QuizViolation,
} from "../types";
import { getQuizForBook } from "../data/bookQuizzes";
import { QuizCameraProctor } from "./QuizCameraProctor";
import { formatVietnamTimeAndDate, getVietnamDateKey } from "../utils/vietnamTime";
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  Award,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  X,
  Sparkles,
  BookOpen,
  Volume2,
  FileCheck,
  Flag,
  Camera,
  Video,
  Eye,
  EyeOff,
  UserCheck,
  Image as ImageIcon,
  ZoomIn,
} from "lucide-react";
import confetti from "canvas-confetti";
import { useAuth } from "../contexts/AuthContext";
import { recordGlobalReadingSession } from "../utils/readingAnalytics";
import { safeGetItem, safeSetItem, safeParseJson } from "../utils/safeStorage";

interface BookQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  book: Book;
  onQuizCompleted?: (result: QuizResult) => void;
}

export const BookQuizModal: React.FC<BookQuizModalProps> = ({
  isOpen,
  onClose,
  book,
  onQuizCompleted,
}) => {
  const { user } = useAuth();
  const [quiz, setQuiz] = useState<BookQuiz>(() => getQuizForBook(book));

  // Current state of the quiz session
  const [sessionState, setSessionState] = useState<"intro" | "in_progress" | "completed">("intro");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [userAnswers, setUserAnswers] = useState<{ [qId: string]: number }>({});
  
  // Anti-cheat out-app & camera state
  const [isCameraEnabled, setIsCameraEnabled] = useState<boolean>(true);
  const [cameraMetrics, setCameraMetrics] = useState<{
    totalChecks: number;
    validChecks: number;
    lookAwayChecks: number;
    absenceChecks: number;
  }>({ totalChecks: 0, validChecks: 0, lookAwayChecks: 0, absenceChecks: 0 });
  const [violations, setViolations] = useState<QuizViolation[]>([]);
  const [isViolationOverlayOpen, setIsViolationOverlayOpen] = useState<boolean>(false);
  const [latestViolationMessage, setLatestViolationMessage] = useState<string>("");
  const [latestViolationSnapshot, setLatestViolationSnapshot] = useState<string>("");
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState<string | null>(null);
  
  // Timer state
  const [secondsRemaining, setSecondsRemaining] = useState<number>(quiz.timeLimitMinutes * 60);
  const [timeTakenSeconds, setTimeTakenSeconds] = useState<number>(0);

  // Result state
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);

  // Refs for audio and event tracking
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sessionActiveRef = useRef<boolean>(false);
  const violationsRef = useRef<QuizViolation[]>([]);
  violationsRef.current = violations;

  // Sound generator using Web Audio API (no external mp3 dependency)
  const playAlertSound = useCallback(() => {
    try {
      if (!audioCtxRef.current) {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          audioCtxRef.current = new AudioContextClass();
        }
      }
      if (audioCtxRef.current) {
        if (audioCtxRef.current.state === "suspended") {
          audioCtxRef.current.resume();
        }
        const ctx = audioCtxRef.current;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.35);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      }
    } catch (_) {}
  }, []);

  // Update quiz when book changes
  useEffect(() => {
    const q = getQuizForBook(book);
    setQuiz(q);
    setSecondsRemaining(q.timeLimitMinutes * 60);
    resetQuizSession();
  }, [book]);

  const resetQuizSession = () => {
    setSessionState("intro");
    setCurrentQuestionIndex(0);
    setUserAnswers({});
    setViolations([]);
    setIsViolationOverlayOpen(false);
    setLatestViolationMessage("");
    setLatestViolationSnapshot("");
    setQuizResult(null);
    setCameraMetrics({ totalChecks: 0, validChecks: 0, lookAwayChecks: 0, absenceChecks: 0 });
    setSecondsRemaining(quiz.timeLimitMinutes * 60);
    setTimeTakenSeconds(0);
    sessionActiveRef.current = false;
  };

  // Submit and finalize quiz
  const handleFinishQuiz = useCallback((disqualified = false, disqualifiedReason = "") => {
    sessionActiveRef.current = false;
    let correctCount = 0;
    const questions = quiz.questions;
    
    questions.forEach((q) => {
      if (userAnswers[q.id] === q.correctAnswerIndex) {
        correctCount += 1;
      }
    });

    const totalQuestions = questions.length;
    const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    const score = Number(((correctCount / (totalQuestions || 1)) * 10).toFixed(1));
    const passed = score >= 5.0 && !disqualified;

    const result: QuizResult = {
      bookId: quiz.bookId,
      bookTitle: quiz.bookTitle,
      score,
      totalQuestions,
      correctAnswers: correctCount,
      percentage,
      passed,
      violations: [...violationsRef.current],
      completedAt: formatVietnamTimeAndDate(),
      timeTakenSeconds: quiz.timeLimitMinutes * 60 - secondsRemaining,
      disqualified,
      disqualifiedReason,
      userAnswers,
      cameraEnabled: isCameraEnabled,
      cameraCheckSummary: cameraMetrics,
    };

    setQuizResult(result);
    setSessionState("completed");
    onQuizCompleted?.(result);

    // Đồng bộ kết quả bài thi Quiz lên Database (Firestore + Backend + localStorage)
    try {
      const savedRegId = (safeGetItem("readplus_my_khkt_reg_id_v1") || "").trim();
      const savedCccd = (safeGetItem("readplus_my_khkt_cccd_v1") || "").trim();
      const allRegs = safeParseJson<any[]>(
        safeGetItem("readplus_khkt_registrations") || safeGetItem("readplus_khkt_registrations_v1"),
        [],
        Array.isArray
      );
      const savedMyReg = safeParseJson<any>(
        safeGetItem("readplus_khkt_my_registration_v1") || safeGetItem("readplus_my_registration"),
        null,
        (v) => typeof v === "object" && v !== null
      );
      const matchedReg =
        allRegs.find(
          (r) =>
            (savedRegId && (r.id === savedRegId || r.uid === savedRegId)) ||
            (savedCccd && r.cccdNumber && String(r.cccdNumber).trim() === savedCccd) ||
            (user?.uid && user.role !== "guest" && (r.uid === user.uid || r.id === user.uid)) ||
            (user?.email &&
              r.email &&
              String(r.email).toLowerCase().trim() === user.email.toLowerCase().trim())
        ) || savedMyReg;

      const activeUid =
        (user?.uid && user.role !== "guest" ? user.uid : "") ||
        matchedReg?.uid ||
        matchedReg?.id ||
        savedRegId ||
        "";
      const activeEmail = user?.email || matchedReg?.email || "";
      const activeName = matchedReg?.studentName || user?.name || "";
      const activeCccd = matchedReg?.cccdNumber || savedCccd || "";
      const activeClass = matchedReg?.className || "";
      const localDateIso = getVietnamDateKey();

      if (activeUid) {
        const quizKey = `readplus_quiz_results_${activeUid}`;
        const prevQuizzes = safeParseJson<any[]>(safeGetItem(quizKey), [], Array.isArray);
        const updatedQuizzes = [
          {
            id: `quiz-${Date.now()}`,
            bookId: book.id,
            bookTitle: book.title || quiz.bookTitle,
            author: book.author || "Tác giả",
            score: correctCount,
            total: totalQuestions,
            verificationScore: percentage,
            passed,
            dateIso: localDateIso,
            completedAt: new Date().toISOString(),
          },
          ...prevQuizzes,
        ].slice(0, 100);
        safeSetItem(quizKey, JSON.stringify(updatedQuizzes));
      }

      const spentMinutes = Math.max(
        1,
        Math.round((quiz.timeLimitMinutes * 60 - secondsRemaining) / 60)
      );

      recordGlobalReadingSession({
        uid: activeUid || "guest",
        userEmail: activeEmail,
        userName: activeName,
        cccdNumber: activeCccd,
        studentClass: activeClass,
        dateIso: localDateIso,
        minutes: spentMinutes,
        pagesRead: 0,
        bookId: book.id,
        bookTitle: book.title || quiz.bookTitle,
        author: book.author || "Tác giả",
        source: "quiz",
        verificationScore: percentage,
        quizScore: correctCount,
        quizTotal: totalQuestions,
      });
    } catch {
      // Ignore sync errors
    }

    if (passed && !disqualified && percentage >= 70) {
      confetti({
        particleCount: 100,
        spread: 80,
        origin: { y: 0.5 },
      });
    }
  }, [quiz, userAnswers, secondsRemaining, isCameraEnabled, cameraMetrics, onQuizCompleted, user, book]);

  // Unified violation recorder for Out-App and Camera Proctoring
  const handleRecordViolation = useCallback((
    type: QuizViolation["type"],
    message: string,
    snapshotUrl?: string
  ) => {
    if (!sessionActiveRef.current) return;

    playAlertSound();
    const newV: QuizViolation = {
      id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString("vi-VN"),
      type,
      message,
      snapshotUrl,
    };

    setViolations((prev) => {
      const next = [...prev, newV];
      const count = next.length;

      setLatestViolationMessage(
        `Cảnh báo vi phạm lần ${count}/${quiz.maxViolationsAllowed}: ${message}`
      );
      setLatestViolationSnapshot(snapshotUrl || "");
      setIsViolationOverlayOpen(true);

      if (count >= quiz.maxViolationsAllowed) {
        // Automatic disqualification due to excessive violations
        setTimeout(() => {
          handleFinishQuiz(
            true,
            `Đình chỉ bài thi: Bạn đã vi phạm quy chế (${message}) quá ${quiz.maxViolationsAllowed} lần theo chuẩn an toàn học tập.`
          );
        }, 1200);
      }
      return next;
    });
  }, [playAlertSound, quiz.maxViolationsAllowed, handleFinishQuiz]);

  // Anti-Cheat Out-App Detection Hook
  useEffect(() => {
    if (!isOpen || sessionState !== "in_progress") {
      sessionActiveRef.current = false;
      return;
    }

    sessionActiveRef.current = true;

    // 1. Detection via Page Visibility API (switching tabs or minimizing window)
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        handleRecordViolation(
          "visibility_hidden",
          "Phát hiện chuyển sang tab khác hoặc thu nhỏ trình duyệt!"
        );
      }
    };

    // 2. Detection via Window Blur (clicking outside browser window or opening another desktop app)
    const handleBlur = () => {
      setTimeout(() => {
        if (!document.hasFocus() && sessionActiveRef.current) {
          handleRecordViolation(
            "blur",
            "Mất tiêu điểm cửa sổ: Bạn vừa nhấp chuột hoặc mở ứng dụng bên ngoài!"
          );
        }
      }, 150);
    };

    // 3. Prevent and catch prohibited hotkeys (Alt+Tab, Ctrl+Tab, DevTools F12)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!sessionActiveRef.current) return;
      if (
        (e.ctrlKey && e.key.toLowerCase() === "t") ||
        (e.ctrlKey && e.key.toLowerCase() === "w") ||
        (e.altKey && e.key === "Tab") ||
        e.key === "F12"
      ) {
        handleRecordViolation("key_shortcut", `Phát hiện phím tắt điều hướng (${e.key})!`);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, sessionState, handleRecordViolation]);

  // Countdown timer effect
  useEffect(() => {
    if (sessionState !== "in_progress") return;

    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleFinishQuiz(false, "Hết thời gian làm bài thi.");
          return 0;
        }
        return prev - 1;
      });
      setTimeTakenSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [sessionState, handleFinishQuiz]);

  if (!isOpen) return null;

  const currentQ = quiz.questions[currentQuestionIndex];
  const totalQuestions = quiz.questions.length;
  const answeredCount = Object.keys(userAnswers).length;
  const progressPercentage = Math.round((answeredCount / Math.max(totalQuestions, 1)) * 100);

  // Format seconds to MM:SS
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const handleSelectOption = (optionIndex: number) => {
    if (!currentQ) return;
    setUserAnswers((prev) => ({
      ...prev,
      [currentQ.id]: optionIndex,
    }));
  };

  return (
    <div
      id="book-quiz-modal-container"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        
        {/* Anti-cheat out-app and camera warning alert overlay */}
        {isViolationOverlayOpen && sessionState === "in_progress" && (
          <div className="absolute inset-0 z-50 bg-rose-950/92 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center text-white animate-in fade-in duration-200">
            <div className="w-14 h-14 rounded-2xl bg-rose-600 text-white flex items-center justify-center shadow-lg mb-3">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <h3 className="text-lg sm:text-2xl font-black uppercase tracking-wide text-rose-200">
              Cảnh Báo Vi Phạm Quy Chế Thi!
            </h3>
            <p className="text-xs sm:text-sm text-rose-100 max-w-lg mt-1.5 font-medium leading-relaxed">
              {latestViolationMessage}
            </p>

            {/* Photo evidence snapshot if available */}
            {latestViolationSnapshot && (
              <div className="mt-3 p-2 rounded-xl bg-black/60 border border-rose-500/50 max-w-xs mx-auto shadow-md">
                <span className="text-[10px] text-rose-300 font-mono mb-1.5 flex items-center justify-center gap-1">
                  <Camera className="w-3.5 h-3.5 text-rose-400" />
                  Bằng chứng Camera ghi nhận:
                </span>
                <img
                  src={latestViolationSnapshot}
                  alt="Ảnh chụp vi phạm"
                  className="w-full h-32 object-cover rounded-lg border border-rose-500/40"
                />
              </div>
            )}

            <div className="mt-3 px-4 py-1.5 rounded-xl bg-black/40 border border-rose-500/50 text-xs font-semibold text-rose-300">
              Số lần vi phạm: <strong className="text-white text-sm">{violations.length}</strong> / {quiz.maxViolationsAllowed} (Nếu đạt {quiz.maxViolationsAllowed} lần, bài thi sẽ tự động đình chỉ & thu bài)
            </div>
            <button
              type="button"
              id="confirm-return-to-quiz-btn"
              onClick={() => setIsViolationOverlayOpen(false)}
              className="mt-5 px-6 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer"
            >
              Tôi Đã Hiểu, Tiếp Tục Làm Bài
            </button>
          </div>
        )}

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                  Kiểm Tra Kiến Thức Tác Phẩm
                </h2>
                <span className="text-[10px] font-sans font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 flex items-center gap-1">
                  <ShieldAlert className="w-3 h-3" />
                  {isCameraEnabled ? "Giám sát Out App & Camera AI" : "Giám sát Out App"}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Sách: <strong className="text-stone-700 dark:text-stone-300">"{quiz.bookTitle}"</strong> — {quiz.author}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (sessionState === "in_progress") {
                if (confirm("Bạn đang làm bài kiểm tra. Nếu thoát bây giờ, bài thi sẽ bị hủy. Bạn có chắc chắn muốn thoát?")) {
                  resetQuizSession();
                  onClose();
                }
              } else {
                onClose();
              }
            }}
            className="p-2 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/50 dark:hover:bg-stone-700/50 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 1. INTRO SCREEN */}
          {sessionState === "intro" && (
            <div className="space-y-5 text-center max-w-2xl mx-auto py-2">
              <div className="w-14 h-14 rounded-3xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto border border-amber-500/20 shadow-xs">
                <BookOpen className="w-7 h-7" />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 dark:text-stone-100">
                  Thử Thách Thấu Hiểu: "{quiz.bookTitle}"
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed max-w-lg mx-auto">
                  Bài kiểm tra gồm <strong>{quiz.questions.length} câu hỏi trắc nghiệm</strong> đánh giá khả năng nắm bắt chi tiết, ý nghĩa tư tưởng và nghệ thuật tác phẩm dành cho học sinh.
                </p>
              </div>

              {/* Camera Proctoring Enable Toggle */}
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                    <Camera className="w-5 h-5" />
                  </div>
                  <div>
                    <h5 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                      <span>Bật Camera Giám Sát AI (Chống tra cứu bên ngoài)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-600/10 text-amber-700 dark:text-amber-400 font-bold uppercase">
                        Khuyên dùng
                      </span>
                    </h5>
                    <p className="text-[11px] text-stone-600 dark:text-stone-400">
                      Tự động phát hiện hành vi cúi nhìn điện thoại dưới bàn, tài liệu ngoài hoặc quay đầu đi chỗ khác.
                    </p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer ml-3">
                  <input
                    type="checkbox"
                    checked={isCameraEnabled}
                    onChange={(e) => setIsCameraEnabled(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-6 bg-stone-300 peer-focus:outline-none rounded-full peer dark:bg-stone-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                </label>
              </div>

              {/* Live Camera Preview Card in Intro */}
              {isCameraEnabled && (
                <QuizCameraProctor
                  isActive={false}
                  isIntroMode={true}
                  onViolation={handleRecordViolation}
                />
              )}

              {/* Anti-cheat rules card */}
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 text-left space-y-2.5">
                <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-bold text-xs sm:text-sm">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <span>Quy Chế Thi & Chống Gian Lận Đa Tầng:</span>
                </div>
                <ul className="text-xs text-rose-900/80 dark:text-rose-200/80 space-y-1.5 list-disc list-inside">
                  {isCameraEnabled && (
                    <>
                      <li><strong>Giám sát Camera AI:</strong> Không cúi gục đầu nhìn điện thoại/sách dưới bàn, không quay mặt sang bên cạnh để hỏi bài.</li>
                      <li><strong>Lưu ảnh bằng chứng:</strong> Hệ thống tự động chụp ảnh frame camera khi có nghi vấn và đưa vào báo cáo kết quả thi.</li>
                    </>
                  )}
                  <li><strong>Chống Out App:</strong> Chuyển tab, thu nhỏ trình duyệt hoặc nhấp chuột ra ngoài sẽ bị cảnh báo ngay.</li>
                  <li><strong>Giới hạn vi phạm:</strong> Vi phạm quá <strong>{quiz.maxViolationsAllowed} lần</strong> sẽ bị tự động thu bài và đình chỉ thi.</li>
                  <li><strong>Thời gian:</strong> Giới hạn <strong>{quiz.timeLimitMinutes} phút</strong>.</li>
                </ul>
              </div>

              {/* Start Button */}
              <button
                type="button"
                id="start-book-quiz-btn"
                onClick={() => {
                  setSessionState("in_progress");
                  setSecondsRemaining(quiz.timeLimitMinutes * 60);
                }}
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 mx-auto"
              >
                <Sparkles className="w-4 h-4" />
                <span>Bắt Đầu Làm Bài Thi ({quiz.questions.length} câu)</span>
              </button>
            </div>
          )}

          {/* 2. IN PROGRESS SCREEN */}
          {sessionState === "in_progress" && currentQ && (
            <div className="space-y-5">
              {/* Progress & Status Header */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5 text-amber-600" />
                    <span>Câu {currentQuestionIndex + 1} / {totalQuestions}</span>
                    <span className="text-stone-400">({answeredCount}/{totalQuestions} đã trả lời)</span>
                  </span>

                  {/* Timer & Violation indicator */}
                  <div className="flex items-center gap-2.5">
                    <div className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono font-bold text-xs ${
                      secondsRemaining <= 60
                        ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 animate-pulse"
                        : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300"
                    }`}>
                      <Clock className="w-3 h-3" />
                      <span>{formatTime(secondsRemaining)}</span>
                    </div>

                    <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-semibold border border-rose-200/60 dark:border-rose-900/40">
                      <ShieldAlert className="w-3 h-3 text-rose-600" />
                      <span>Vi phạm: {violations.length}/{quiz.maxViolationsAllowed}</span>
                    </div>
                  </div>
                </div>

                {/* Question Progress Bar */}
                <div 
                  id="quiz-question-progress-bar-track"
                  className="w-full h-2.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden border border-stone-200/60 dark:border-stone-700/60"
                >
                  <div
                    id="quiz-question-progress-bar-fill"
                    className="h-full bg-gradient-to-r from-amber-500 to-amber-600 rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(4, progressPercentage)}%` }}
                  />
                </div>

                {/* Question Navigator Pills & Camera Dock */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {quiz.questions.map((q, idx) => {
                      const isAnswered = typeof userAnswers[q.id] === "number";
                      const isCurrent = idx === currentQuestionIndex;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setCurrentQuestionIndex(idx)}
                          className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            isCurrent
                              ? "bg-amber-600 text-white ring-2 ring-amber-500/40"
                              : isAnswered
                              ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800"
                              : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200"
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Camera Proctor Widget in Progress */}
                  {isCameraEnabled && (
                    <div className="ml-auto">
                      <QuizCameraProctor
                        isActive={sessionState === "in_progress"}
                        onViolation={handleRecordViolation}
                        onMetricsUpdate={(m) => setCameraMetrics(m)}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Question Content Box */}
              <div className="p-5 sm:p-6 rounded-2xl bg-stone-50/70 dark:bg-stone-800/40 border border-stone-200/80 dark:border-stone-800 space-y-4">
                {currentQ.sourceChapter && (
                  <span className="inline-block text-[11px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 rounded-full border border-amber-200/60 dark:border-amber-800/50">
                    Trọng tâm: {currentQ.sourceChapter}
                  </span>
                )}
                
                <h4 className="text-base sm:text-lg font-serif font-bold text-stone-900 dark:text-stone-100 leading-snug">
                  {currentQ.question}
                </h4>

                {/* Multiple Choice Options */}
                <div className="space-y-2.5 pt-2">
                  {currentQ.options.map((opt, optIndex) => {
                    const isSelected = userAnswers[currentQ.id] === optIndex;
                    const optionLabels = ["A", "B", "C", "D"];
                    return (
                      <button
                        key={optIndex}
                        type="button"
                        onClick={() => handleSelectOption(optIndex)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                          isSelected
                            ? "bg-amber-50 dark:bg-amber-950/40 border-amber-500 text-amber-950 dark:text-amber-100 shadow-2xs"
                            : "bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-amber-50/20"
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected
                              ? "bg-amber-600 text-white"
                              : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400"
                          }`}
                        >
                          {optionLabels[optIndex]}
                        </span>
                        <span className="text-xs sm:text-sm font-medium leading-relaxed">
                          {opt}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Nav Controls */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={currentQuestionIndex === 0}
                  onClick={() => setCurrentQuestionIndex((prev) => Math.max(0, prev - 1))}
                  className="px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Câu trước</span>
                </button>

                {currentQuestionIndex < totalQuestions - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentQuestionIndex((prev) => Math.min(totalQuestions - 1, prev + 1))}
                    className="px-5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 hover:bg-stone-800 dark:hover:bg-white text-stone-100 dark:text-stone-900 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Câu tiếp theo</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    id="submit-book-quiz-btn"
                    onClick={() => {
                      if (answeredCount < totalQuestions) {
                        if (confirm(`Bạn mới trả lời ${answeredCount}/${totalQuestions} câu hỏi. Bạn có chắc chắn muốn nộp bài sớm?`)) {
                          handleFinishQuiz(false);
                        }
                      } else {
                        handleFinishQuiz(false);
                      }
                    }}
                    className="px-6 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Nộp Bài Thi</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 3. COMPLETED / RESULTS SCREEN */}
          {sessionState === "completed" && quizResult && (
            <div className="space-y-6">
              {/* Score Banner */}
              <div className={`p-6 rounded-2xl border text-center space-y-3 ${
                quizResult.disqualified
                  ? "bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-900 text-rose-950 dark:text-rose-100"
                  : quizResult.passed
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-900 text-emerald-950 dark:text-emerald-100"
                  : "bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-900 text-amber-950 dark:text-amber-100"
              }`}>
                <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto shadow-xs bg-white dark:bg-stone-900">
                  {quizResult.disqualified ? (
                    <XCircle className="w-10 h-10 text-rose-600" />
                  ) : quizResult.passed ? (
                    <Award className="w-10 h-10 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-10 h-10 text-amber-600" />
                  )}
                </div>

                <div className="space-y-1">
                  <h3 className="text-2xl sm:text-3xl font-serif font-black">
                    {quizResult.disqualified ? "BÀI THI BỊ ĐÌNH CHỈ" : `Điểm số: ${quizResult.score} / 10`}
                  </h3>
                  <p className="text-sm font-semibold">
                    {quizResult.disqualified
                      ? quizResult.disqualifiedReason
                      : quizResult.passed
                      ? `Chúc mừng! Bạn đã trả lời đúng ${quizResult.correctAnswers}/${quizResult.totalQuestions} câu (${quizResult.percentage}%)`
                      : `Bạn đạt ${quizResult.correctAnswers}/${quizResult.totalQuestions} câu. Hãy đọc kỹ lại tác phẩm để ôn thi tốt hơn!`}
                  </p>
                </div>

                {/* Anti-cheat Integrity Report Tag */}
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold bg-white/80 dark:bg-stone-900/80 border border-stone-200 dark:border-stone-800 shadow-2xs">
                  {quizResult.violations.length === 0 ? (
                    <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      Hồ sơ trung thực tuyệt đối: 0 vi phạm (Đạt chuẩn xác thực 100%)
                    </span>
                  ) : (
                    <span className="text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-rose-600" />
                      Phát hiện {quizResult.violations.length} sự kiện vi phạm
                    </span>
                  )}
                </div>
              </div>

              {/* Camera Proctoring Summary Card */}
              {isCameraEnabled && (
                <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-850 border border-stone-200 dark:border-stone-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Camera className="w-4 h-4 text-amber-600" />
                      <h4 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100">
                        Báo Cáo Giám Sát Camera AI (Chống Tra Cứu Bên Ngoài)
                      </h4>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold">
                      Đã xác thực Camera
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200/60 dark:border-stone-800">
                      <span className="text-[10px] text-stone-500 block">Chu kỳ kiểm tra</span>
                      <strong className="text-stone-900 dark:text-stone-100 text-base font-mono">
                        {cameraMetrics.totalChecks || 1}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200/60 dark:border-stone-800">
                      <span className="text-[10px] text-stone-500 block">Nhìn thẳng màn hình</span>
                      <strong className="text-emerald-600 dark:text-emerald-400 text-base font-mono">
                        {cameraMetrics.totalChecks > 0
                          ? Math.round((cameraMetrics.validChecks / cameraMetrics.totalChecks) * 100)
                          : 100}%
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200/60 dark:border-stone-800">
                      <span className="text-[10px] text-stone-500 block">Cúi nhìn / Nhìn lệch</span>
                      <strong className={`text-base font-mono ${cameraMetrics.lookAwayChecks > 0 ? "text-amber-600" : "text-stone-700 dark:text-stone-300"}`}>
                        {cameraMetrics.lookAwayChecks}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200/60 dark:border-stone-800">
                      <span className="text-[10px] text-stone-500 block">Vắng mặt / Che ống kính</span>
                      <strong className={`text-base font-mono ${cameraMetrics.absenceChecks > 0 ? "text-rose-600" : "text-stone-700 dark:text-stone-300"}`}>
                        {cameraMetrics.absenceChecks}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {/* Photo Evidence Gallery if camera violations occurred */}
              {quizResult.violations.filter((v) => v.snapshotUrl).length > 0 && (
                <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs sm:text-sm text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-rose-600" />
                      <span>Bằng Chứng Hình Ảnh Camera Vi Phạm ({quizResult.violations.filter((v) => v.snapshotUrl).length} ảnh):</span>
                    </span>
                    <span className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                      Nhấp vào ảnh để phóng to
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {quizResult.violations
                      .filter((v) => v.snapshotUrl)
                      .map((v, i) => (
                        <div
                          key={v.id || i}
                          onClick={() => setSelectedPhotoPreview(v.snapshotUrl || null)}
                          className="group relative rounded-xl overflow-hidden border border-rose-300 dark:border-rose-800 bg-black cursor-pointer shadow-xs hover:shadow-md transition-all"
                        >
                          <img
                            src={v.snapshotUrl}
                            alt={`Vi phạm ${i + 1}`}
                            className="w-full h-28 object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 p-2 flex flex-col justify-between text-white text-[10px]">
                            <div className="flex items-center justify-between">
                              <span className="font-mono bg-rose-600/90 px-1 rounded text-[9px] font-bold">
                                {v.timestamp}
                              </span>
                              <ZoomIn className="w-3.5 h-3.5 text-white/80 group-hover:text-white" />
                            </div>
                            <span className="line-clamp-2 text-[9px] font-medium leading-tight text-rose-100">
                              {v.message}
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Complete Violation logs if any */}
              {quizResult.violations.length > 0 && (
                <div className="p-4 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 text-xs space-y-1.5">
                  <span className="font-bold text-rose-900 dark:text-rose-300 block">
                    Nhật ký chi tiết các lần vi phạm quy chế:
                  </span>
                  {quizResult.violations.map((v, i) => (
                    <div key={v.id || i} className="flex items-center gap-2 text-rose-800 dark:text-rose-200">
                      <span className="font-mono text-[11px] bg-rose-200/60 dark:bg-rose-900/60 px-1.5 py-0.5 rounded shrink-0">
                        {v.timestamp}
                      </span>
                      <span>{v.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Enlarged Photo Preview Modal */}
              {selectedPhotoPreview && (
                <div
                  className="fixed inset-0 z-60 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
                  onClick={() => setSelectedPhotoPreview(null)}
                >
                  <div
                    className="relative max-w-lg w-full bg-stone-900 rounded-2xl overflow-hidden p-3 border border-stone-700 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between pb-2 text-white text-xs">
                      <span className="font-bold flex items-center gap-1.5">
                        <Camera className="w-4 h-4 text-amber-500" />
                        Bằng chứng Camera chụp lại lúc vi phạm
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedPhotoPreview(null)}
                        className="p-1 rounded-lg hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <img
                      src={selectedPhotoPreview}
                      alt="Phóng to ảnh vi phạm"
                      className="w-full max-h-[70vh] object-contain rounded-xl bg-black"
                    />
                  </div>
                </div>
              )}

              {/* In-depth Question Review */}
              <div className="space-y-4">
                <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-amber-600" />
                  <span>Giải Thích Đáp Án & Dẫn Chứng Chi Tiết Từng Câu Hỏi:</span>
                </h4>

                <div className="space-y-3">
                  {quiz.questions.map((q, idx) => {
                    const userSelected = quizResult.userAnswers[q.id];
                    const isCorrect = userSelected === q.correctAnswerIndex;
                    return (
                      <div
                        key={q.id}
                        className={`p-4 rounded-xl border space-y-2 text-xs ${
                          isCorrect
                            ? "bg-emerald-50/50 dark:bg-emerald-950/15 border-emerald-200 dark:border-emerald-900/40"
                            : "bg-rose-50/50 dark:bg-rose-950/15 border-rose-200 dark:border-rose-900/40"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-stone-900 dark:text-stone-100 text-xs sm:text-sm">
                            Câu {idx + 1}: {q.question}
                          </span>
                          {isCorrect ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-600 text-white shrink-0">
                              Đúng
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-600 text-white shrink-0">
                              Sai
                            </span>
                          )}
                        </div>

                        <div className="space-y-1 text-stone-700 dark:text-stone-300">
                          <div>
                            <strong>Bạn chọn: </strong>
                            <span className={isCorrect ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-rose-700 dark:text-rose-400 font-semibold"}>
                              {typeof userSelected === "number" ? q.options[userSelected] : "Chưa chọn"}
                            </span>
                          </div>
                          {!isCorrect && (
                            <div>
                              <strong>Đáp án đúng: </strong>
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                {q.options[q.correctAnswerIndex]}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="p-2.5 rounded-lg bg-white/70 dark:bg-stone-900/70 border border-stone-200/60 dark:border-stone-800 text-stone-600 dark:text-stone-400 italic">
                          💡 <strong>Phân tích văn học:</strong> {q.explanation}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Action */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  id="retake-quiz-btn"
                  onClick={resetQuizSession}
                  className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Làm Lại Bài Test</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
                >
                  Đóng & Tiếp Tục Đọc
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BookQuizModal;
