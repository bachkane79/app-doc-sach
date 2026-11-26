import React, { useState, useEffect, useMemo } from "react";
import {
  Book,
  CommunityPost,
  CommunityComment,
  BookNomination,
  StudentExperimentRegistration,
} from "../types";
import { useAuth, ADMIN_EMAIL } from "../contexts/AuthContext";
import { BookQrSvg } from "./QrBookScannerModal";
import {
  MessageSquare,
  QrCode,
  Heart,
  Send,
  BookOpen,
  ShieldCheck,
  Lock,
  Star,
  LogOut,
  CheckCircle2,
  Trophy,
  ThumbsUp,
  Plus,
  GraduationCap,
  Trash2,
  AlertCircle,
  Clock,
  XCircle,
} from "lucide-react";

interface BookCommunityViewProps {
  books: Book[];
  selectedBookId: string | null;
  onSelectBookId: (bookId: string | null) => void;
  onOpenQrScanner: () => void;
  onReadBook: (book: Book) => void;
  registrations?: StudentExperimentRegistration[];
  myRegistration?: StudentExperimentRegistration | null;
  onOpenKhktPortal?: (subTab?: "student" | "admin") => void;
  posts: CommunityPost[];
  nominations: BookNomination[];
  onCreatePost: (post: Omit<CommunityPost, "id" | "createdAt">) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onToggleLike: (postId: string, voterId: string) => Promise<void>;
  onAddComment: (
    postId: string,
    comment: Omit<CommunityComment, "id" | "createdAt" | "postId">
  ) => Promise<void>;
  onDeleteComment: (postId: string, commentId: string) => Promise<void>;
  onAddOrVoteNomination: (nomination: Partial<BookNomination> & { bookId: string; voterId: string }) => Promise<void>;
}

export const BookCommunityView: React.FC<BookCommunityViewProps> = ({
  books,
  selectedBookId,
  onSelectBookId,
  onOpenQrScanner,
  onReadBook,
  registrations = [],
  myRegistration,
  onOpenKhktPortal,
  posts,
  nominations,
  onCreatePost,
  onDeletePost,
  onToggleLike,
  onAddComment,
  onDeleteComment,
  onAddOrVoteNomination,
}) => {
  const { currentUser, user, isAdmin, authProvider, signInWithGoogle, signInWithFacebook, signOut } = useAuth();

  // Xóa sạch mọi dữ liệu mẫu cũ trong localStorage để đảm bảo Clean Community State ([])
  useEffect(() => {
    try {
      localStorage.removeItem("readplus_community_posts_v2");
      localStorage.removeItem("readplus_community_posts_v1");
      localStorage.removeItem("readplus_book_nominations_v1");
    } catch {}
  }, []);

  const [postType, setPostType] = useState<"review" | "nomination" | "discussion">("review");
  const [newPostTitle, setNewPostTitle] = useState("");
  const [newPostContent, setNewPostContent] = useState("");
  const [newPostQuote, setNewPostQuote] = useState("");
  const [newPostRating, setNewPostRating] = useState<number>(5);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [copiedQrToast, setCopiedQrToast] = useState<string | null>(null);
  const [securityAlert, setSecurityAlert] = useState<string | null>(null);
  const [showNominateModal, setShowNominateModal] = useState<boolean>(false);
  const [nominateBookId, setNominateBookId] = useState<string>(books[0]?.id || "");
  const [nominateReason, setNominateReason] = useState<string>("");

  const isOwnerAdmin = Boolean(
    isAdmin || user?.role === "admin" || (currentUser && currentUser.email === ADMIN_EMAIL)
  );

  // Tìm hồ sơ đăng ký thực nghiệm khớp với người dùng hiện tại
  const matchedRegistration = useMemo(() => {
    if (myRegistration) return myRegistration;
    if (!user) return null;
    const userEmail = user.email?.toLowerCase().trim();
    const userName = (user.name || user.displayName || "").toLowerCase().trim();
    return (
      registrations.find(
        (r) =>
          (r.uid && r.uid === user.uid) ||
          (userEmail && r.email?.toLowerCase().trim() === userEmail) ||
          (userName && r.studentName?.toLowerCase().trim() === userName)
      ) || null
    );
  }, [myRegistration, registrations, user]);

  // QUY TẮC BẢO MẬT TƯƠNG TÁC CỘNG ĐỒNG:
  // Mở khóa tương tác khi là Chủ nhân hệ thống HOẶC hồ sơ thực nghiệm đã được Admin phê duyệt
  const canInteractInCommunity = Boolean(
    isOwnerAdmin || matchedRegistration?.status === "approved"
  );

  const triggerSecurityWarning = (msg: string) => {
    setSecurityAlert(msg);
    window.setTimeout(() => setSecurityAlert(null), 5000);
  };

  const activeBook = useMemo(() => {
    if (!selectedBookId) return null;
    return (
      books.find(
        (b) =>
          b.id === selectedBookId ||
          b.id.includes(selectedBookId) ||
          selectedBookId.includes(b.id)
      ) || null
    );
  }, [books, selectedBookId]);

  const filteredPosts = useMemo(() => {
    if (!activeBook) return posts;
    const cleanActiveTitle = activeBook.title.toLowerCase().replace(/\s*\(.*?\)/g, "").trim();
    return posts.filter(
      (p) =>
        p.bookId === activeBook.id ||
        p.bookId.includes(activeBook.id) ||
        activeBook.id.includes(p.bookId) ||
        p.bookTitle.toLowerCase().includes(cleanActiveTitle)
    );
  }, [posts, activeBook]);

  const sortedNominations = useMemo(() => {
    return [...nominations].sort((a, b) => b.votes - a.votes);
  }, [nominations]);

  const handleVoteBook = async (nomId: string, bookId: string) => {
    if (!canInteractInCommunity) {
      triggerSecurityWarning(
        "Bạn bắt buộc phải đăng nhập và được Admin phê duyệt danh tính Học sinh Thực nghiệm (Tab 1) mới có quyền bình chọn sách."
      );
      return;
    }
    const voterId = user?.uid || matchedRegistration?.id || "verified-student";
    await onAddOrVoteNomination({ id: nomId, bookId, voterId });
  };

  const handleAddNomination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canInteractInCommunity) {
      triggerSecurityWarning(
        "Bạn bắt buộc phải đăng nhập và được Admin phê duyệt danh tính Học sinh Thực nghiệm (Tab 1) mới có quyền đề cử sách."
      );
      return;
    }
    const targetBook = books.find((b) => b.id === nominateBookId) || books[0];
    if (!targetBook || !nominateReason.trim()) return;

    const voterId = user?.uid || matchedRegistration?.id || "verified-student";
    await onAddOrVoteNomination({
      bookId: targetBook.id,
      bookTitle: targetBook.title,
      bookAuthor: targetBook.author,
      coverUrl: targetBook.coverUrl,
      category: targetBook.category,
      nominatedBy:
        matchedRegistration?.studentName || user?.displayName || "Học sinh Thực nghiệm",
      nominatorClass: matchedRegistration?.className || (isOwnerAdmin ? "Ban Quản Trị" : "9A5"),
      reason: nominateReason.trim(),
      voterId,
    });
    setShowNominateModal(false);
    setNominateReason("");
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canInteractInCommunity) {
      triggerSecurityWarning(
        "Chưa cấp quyền đăng bài: Vui lòng đăng nhập và chờ Admin phê duyệt hồ sơ Học sinh Thực nghiệm tại Tab 1."
      );
      return;
    }
    if (!newPostTitle.trim() || !newPostContent.trim()) return;

    const targetBook = activeBook || books[0];
    const authorDisplayName =
      matchedRegistration?.studentName || user?.displayName || "Học sinh Thực nghiệm";
    const authorClass =
      matchedRegistration?.className || (isOwnerAdmin ? "Quản trị viên" : "9A5");

    await onCreatePost({
      bookId: targetBook?.id || "general",
      bookTitle: targetBook?.title || "Cộng đồng Bạn đọc READ+",
      bookAuthor: targetBook?.author || "Nhiều tác giả",
      authorUid: user?.uid || matchedRegistration?.id || `student-${Date.now()}`,
      authorName: authorDisplayName,
      authorClass,
      isVerifiedStudent: true,
      authorAvatar: user?.photoURL || undefined,
      provider: authProvider || "google",
      postType,
      title: newPostTitle.trim(),
      content: newPostContent.trim(),
      favoriteQuote: newPostQuote.trim() || undefined,
      rating: newPostRating,
      likes: 1,
      likedBy: [user?.uid || matchedRegistration?.id || "self"],
      comments: [],
    });

    setNewPostTitle("");
    setNewPostContent("");
    setNewPostQuote("");
    setNewPostRating(5);
  };

  const handleLikeClick = async (postId: string) => {
    if (!canInteractInCommunity) {
      triggerSecurityWarning(
        "Chỉ học sinh đã đăng nhập và được Admin phê duyệt danh tính mới có quyền thả tim bài viết."
      );
      return;
    }
    const uid = user?.uid || matchedRegistration?.id || "verified";
    await onToggleLike(postId, uid);
  };

  const handleCommentSubmit = async (postId: string) => {
    if (!canInteractInCommunity) {
      triggerSecurityWarning(
        "Chỉ học sinh đã đăng nhập và được Admin phê duyệt danh tính mới có quyền gửi bình luận."
      );
      return;
    }
    const text = (commentInputs[postId] || "").trim();
    if (!text) return;

    await onAddComment(postId, {
      authorUid: user?.uid || matchedRegistration?.id || "student",
      authorName:
        matchedRegistration?.studentName || user?.displayName || "Học sinh Thực nghiệm",
      authorClass:
        matchedRegistration?.className || (isOwnerAdmin ? "Quản trị viên" : "9A5"),
      authorAvatar: user?.photoURL || undefined,
      provider: authProvider || "google",
      content: text,
    });
    setCommentInputs((prev) => ({ ...prev, [postId]: "" }));
  };

  const handleCopyQrCode = (book: Book) => {
    const code = `READPLUS:BOOK:${book.id}`;
    try {
      navigator.clipboard.writeText(code);
      setCopiedQrToast(`Đã sao chép mã QR: ${code}`);
      window.setTimeout(() => setCopiedQrToast(null), 2800);
    } catch {}
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 space-y-7">
      {/* =====================================================================
          1. HEADER CỘNG ĐỒNG BẠN ĐỌC & QUÉT QR SÁCH GIẤY
         ===================================================================== */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1B4332] to-[#2D6A4F] text-white p-6 sm:p-8 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-100">
              <MessageSquare className="w-4 h-4" />
              <span>CỘNG ĐỒNG BẠN ĐỌC THỰC NGHIỆM</span>
              <span>·</span>
              <span>KIỂM DUYỆT DANH TÍNH NGHIÊM NGẶT</span>
            </div>

            <h1 className="font-serif font-bold text-2xl sm:text-3xl tracking-tight">
              {activeBook
                ? `Không gian Thảo luận: ${activeBook.title}`
                : "Diễn đàn Giới thiệu Sách, Đề cử & Bình chọn Sách Yêu Thích"}
            </h1>

            <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
              Không gian thảo luận học thuật sạch 100% — chỉ hiển thị các bài cảm nhận, đề cử và bình luận thực tế từ các học sinh tham gia thực nghiệm đã được Admin phê duyệt danh tính.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenQrScanner}
              className="px-4 py-2.5 rounded-xl bg-white text-[#1B4332] text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span>Quét mã QR Sách</span>
            </button>

            {canInteractInCommunity && (
              <button
                type="button"
                onClick={() => setShowNominateModal(true)}
                className="px-4 py-2.5 rounded-xl bg-[#081C15]/40 hover:bg-[#081C15]/60 border border-white/20 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-300" />
                <span>Đề cử sách tháng</span>
              </button>
            )}

            {isOwnerAdmin && onOpenKhktPortal && (
              <button
                type="button"
                onClick={() => onOpenKhktPortal("admin")}
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Bảng Quản Trị (Admin)</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {copiedQrToast && (
        <div className="p-3 rounded-xl bg-[#1B4332] text-white text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{copiedQrToast}</span>
        </div>
      )}

      {securityAlert && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{securityAlert}</span>
          </div>
          {onOpenKhktPortal && (
            <button
              type="button"
              onClick={() => onOpenKhktPortal("student")}
              className="px-3 py-1.5 rounded-lg bg-[#1B4332] text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              Đăng ký / Xem trạng thái
            </button>
          )}
        </div>
      )}

      {/* =====================================================================
          2. BẢNG BÌNH CHỌN CUỐN SÁCH YÊU THÍCH TRONG THÁNG (KHỞI TẠO RỖNG [])
         ===================================================================== */}
      <section className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#2D6A4F]">
              <Trophy className="w-4 h-4" />
              <span>BÌNH CHỌN SÁCH YÊU THÍCH TRONG THÁNG</span>
            </div>
            <h2 className="font-serif font-bold text-lg sm:text-xl text-stone-900 dark:text-stone-100">
              Bảng Xếp Hạng Sách Do Học Sinh Thực Nghiệm Đề Cử ({sortedNominations.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!canInteractInCommunity) {
                triggerSecurityWarning(
                  "Vui lòng đăng nhập và chờ Admin phê duyệt hồ sơ Học sinh Thực nghiệm (Tab 1) để đề cử sách."
                );
                return;
              }
              setShowNominateModal(true);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 self-start sm:self-center cursor-pointer ${
              canInteractInCommunity
                ? "bg-[#F2F9F5] hover:bg-[#D8F3DC] text-[#1B4332]"
                : "bg-stone-100 text-stone-400"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Đề cử sách mới</span>
          </button>
        </div>

        {sortedNominations.length === 0 ? (
          <div className="p-8 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-700 text-center space-y-2">
            <Trophy className="w-7 h-7 text-stone-400 mx-auto" />
            <p className="text-sm font-bold text-stone-700 dark:text-stone-200">
              Chưa có đề cử sách nào trong tháng này
            </p>
            <p className="text-xs text-stone-500 max-w-md mx-auto">
              Danh sách đề cử được khởi tạo trống hoàn toàn (`[]`). Học sinh thực nghiệm sau khi được Admin phê duyệt có thể bấm "Đề cử sách mới" để mở đầu bảng xếp hạng.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {sortedNominations.map((nom, idx) => {
              const voterId = user?.uid || matchedRegistration?.id || "guest-student";
              const hasVoted = (nom.votedBy || []).includes(voterId);
              return (
                <div
                  key={nom.id}
                  className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/70 border border-stone-200/90 dark:border-stone-700 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-[#1B4332] dark:text-emerald-300">
                        Hạng #{idx + 1} · {nom.category}
                      </span>
                      <span className="text-xs font-bold text-stone-700 dark:text-stone-200 tabular-nums">
                        {nom.votes} phiếu bầu
                      </span>
                    </div>

                    <div className="flex gap-3">
                      <img
                        src={nom.coverUrl}
                        alt={nom.bookTitle}
                        referrerPolicy="no-referrer"
                        className="w-14 aspect-[2/3] rounded-lg object-cover border border-stone-200 shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <h3 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100 line-clamp-2">
                          {nom.bookTitle}
                        </h3>
                        <p className="text-xs text-stone-500">{nom.bookAuthor}</p>
                        <p className="text-[11px] text-[#2D6A4F] font-medium">
                          Đề cử bởi: {nom.nominatedBy} ({nom.nominatorClass})
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-stone-600 dark:text-stone-300 line-clamp-2 leading-relaxed">
                      “{nom.reason}”
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-stone-200/70 dark:border-stone-700">
                    <button
                      type="button"
                      onClick={() => onSelectBookId(nom.bookId)}
                      className="text-xs font-semibold text-stone-600 hover:text-[#1B4332] cursor-pointer"
                    >
                      Xem thảo luận
                    </button>

                    <button
                      type="button"
                      onClick={() => handleVoteBook(nom.id, nom.bookId)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        hasVoted
                          ? "bg-[#1B4332] text-white"
                          : "bg-white dark:bg-stone-900 border border-[#1B4332] text-[#1B4332] hover:bg-[#F2F9F5]"
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{hasVoted ? "Đã bình chọn" : "Bình chọn +1"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* =====================================================================
          3. LỌC THEO ĐẦU SÁCH & DIỄN ĐÀN THẢO LUẬN
         ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột Trái (4 Cột): Chọn Sách Thảo Luận + Thẻ Xác Thực Học Sinh Thực Nghiệm */}
        <div className="lg:col-span-4 space-y-5">
          {/* Thẻ Xác thực Danh tính Học sinh KHKT & Mạng xã hội */}
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-500">
                QUYỀN TƯƠNG TÁC CỘNG ĐỒNG
              </span>
              {canInteractInCommunity ? (
                <span className="text-xs font-bold text-[#1B4332] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã cấp quyền
                </span>
              ) : (
                <span className="text-xs font-bold text-amber-700 flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5" />
                  Đang khóa tương tác
                </span>
              )}
            </div>

            {matchedRegistration ? (
              <div
                className={`p-3.5 rounded-xl border space-y-1.5 ${
                  matchedRegistration.status === "approved"
                    ? "bg-[#F2F9F5] dark:bg-stone-800 border-[#B7E4C7]"
                    : matchedRegistration.status === "rejected"
                    ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200"
                    : "bg-amber-50 dark:bg-amber-950/30 border-amber-200"
                }`}
              >
                <div className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center justify-between">
                  <span>
                    {matchedRegistration.studentName} · Lớp {matchedRegistration.className}
                  </span>
                  {matchedRegistration.status === "approved" && (
                    <CheckCircle2 className="w-4 h-4 text-[#1B4332]" />
                  )}
                  {matchedRegistration.status === "pending" && (
                    <Clock className="w-4 h-4 text-amber-600" />
                  )}
                  {matchedRegistration.status === "rejected" && (
                    <XCircle className="w-4 h-4 text-rose-600" />
                  )}
                </div>
                <div className="text-xs text-stone-600 dark:text-stone-300">
                  CCCD: {matchedRegistration.cccdNumber.slice(0, 4)}••••
                  {matchedRegistration.cccdNumber.slice(-3)}
                </div>
                <div className="text-xs font-semibold">
                  Trạng thái:{" "}
                  {matchedRegistration.status === "approved" ? (
                    <span className="text-[#1B4332]">Đã duyệt (Approved)</span>
                  ) : matchedRegistration.status === "rejected" ? (
                    <span className="text-rose-700">Từ chối (Rejected)</span>
                  ) : (
                    <span className="text-amber-700">Chờ Admin phê duyệt (Pending)</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-stone-800 border border-stone-200 text-xs text-stone-600 space-y-2.5">
                <p className="leading-relaxed">
                  Để đăng bài giới thiệu sách, thả tim hoặc bình luận, học sinh bắt buộc phải <strong>đăng nhập</strong> và <strong>được Admin phê duyệt danh tính</strong> (Họ tên, Lớp, CCCD).
                </p>
                {onOpenKhktPortal && (
                  <button
                    type="button"
                    onClick={() => onOpenKhktPortal("student")}
                    className="w-full py-2 px-3 rounded-lg bg-[#1B4332] text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span>Điền Form Học sinh Thực nghiệm</span>
                  </button>
                )}
              </div>
            )}

            {/* Đăng nhập Google / Facebook */}
            {!user ? (
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Bước 1: Đăng nhập tài khoản định danh
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    className="py-2 px-3 rounded-xl border border-stone-200 hover:border-[#1B4332] text-xs font-semibold text-stone-700 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Google Login</span>
                  </button>
                  <button
                    type="button"
                    onClick={signInWithFacebook}
                    className="py-2 px-3 rounded-xl bg-[#1877F2] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Facebook Login</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between pt-1 text-xs text-stone-500">
                <span className="truncate">
                  Tài khoản: <strong>{user.displayName || user.email}</strong>
                </span>
                <button
                  type="button"
                  onClick={signOut}
                  className="text-rose-600 font-semibold hover:underline cursor-pointer shrink-0 flex items-center gap-1"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            )}
          </div>

          {/* Danh sách Sách & Mã QR */}
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
                Chọn Sách Thảo Luận
              </h3>
              {selectedBookId && (
                <button
                  type="button"
                  onClick={() => onSelectBookId(null)}
                  className="text-xs font-semibold text-[#1B4332] hover:underline cursor-pointer"
                >
                  Xem tất cả
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {books.map((b, idx) => {
                const isSelected = activeBook?.id === b.id;
                return (
                  <div
                    key={`${b.id}-${idx}`}
                    onClick={() => onSelectBookId(isSelected ? null : b.id)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                      isSelected
                        ? "bg-[#F2F9F5] border-[#1B4332]"
                        : "bg-[#FAFAFA] dark:bg-stone-800/60 border-stone-200/80 dark:border-stone-700 hover:border-[#2D6A4F]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-serif font-bold text-xs text-stone-900 dark:text-stone-100 truncate">
                        {b.title}
                      </div>
                      <div className="text-[11px] text-stone-500 truncate">{b.author}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyQrCode(b);
                      }}
                      className="p-1.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 text-[#1B4332] shrink-0"
                      title="Sao chép mã QR của sách"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {activeBook && (
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-5 text-center space-y-3">
              <div className="text-xs font-bold text-[#1B4332]">
                MÃ QR LIÊN KẾT SÁCH GIẤY & SỐ
              </div>
              <div className="flex justify-center">
                <BookQrSvg code={`READPLUS:BOOK:${activeBook.id}`} size={116} />
              </div>
              <div className="text-[11px] font-mono text-stone-500">
                READPLUS:BOOK:{activeBook.id}
              </div>
              <button
                type="button"
                onClick={() => onReadBook(activeBook)}
                className="w-full py-2 px-4 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
              >
                Mở đọc toàn văn "{activeBook.title}"
              </button>
            </div>
          )}
        </div>

        {/* Cột Phải (8 Cột): Form Đăng Bài (Khóa nếu chưa được Admin duyệt) & Luồng Thảo Luận */}
        <div className="lg:col-span-8 space-y-5">
          {/* Cổng kiểm soát bảo mật tương tác Cộng đồng */}
          {!canInteractInCommunity ? (
            <div className="bg-white dark:bg-stone-900 rounded-2xl border-2 border-amber-300/90 dark:border-amber-800 p-6 shadow-xs space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                    Chức năng Đăng bài, Thả tim & Bình luận đang chờ Admin phê duyệt
                  </h3>
                  <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                    Theo quy định bảo mật của hệ thống thực nghiệm <strong>READ+ AI SPACE</strong>, người dùng bắt buộc phải <strong>đăng nhập</strong> và thuộc <strong>danh sách học sinh đã được Admin bấm nút [Phê duyệt] ở Tab 1</strong> mới có quyền gõ bài viết, thả tim hoặc bình luận trên phần Cộng đồng.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {!user
                      ? "Trạng thái hiện tại: Bạn chưa đăng nhập tài khoản."
                      : !matchedRegistration
                      ? "Trạng thái hiện tại: Bạn đã đăng nhập nhưng chưa gửi Form đăng ký Học sinh Thực nghiệm."
                      : matchedRegistration.status === "pending"
                      ? `Trạng thái hiện tại: Hồ sơ của ${matchedRegistration.studentName} (Lớp ${matchedRegistration.className}) đang Chờ Admin phê duyệt (Pending).`
                      : `Trạng thái hiện tại: Hồ sơ của ${matchedRegistration.studentName} đã bị Từ chối (Rejected).`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {!user && (
                    <button
                      type="button"
                      onClick={signInWithGoogle}
                      className="px-3.5 py-2 rounded-xl bg-[#1B4332] text-white font-bold cursor-pointer"
                    >
                      Đăng nhập ngay
                    </button>
                  )}
                  {onOpenKhktPortal && (
                    <button
                      type="button"
                      onClick={() => onOpenKhktPortal("student")}
                      className="px-3.5 py-2 rounded-xl border border-[#1B4332] text-[#1B4332] font-bold hover:bg-[#F2F9F5] cursor-pointer"
                    >
                      {matchedRegistration ? "Xem hồ sơ thực nghiệm" : "Đăng ký Học sinh Thực nghiệm"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Form Đăng Bài Giới Thiệu Sách / Bình Luận Tích Cực (Chỉ hiển thị khi đã được duyệt) */
            <form
              onSubmit={handleCreatePost}
              className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-6 shadow-2xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-stone-800 pb-3">
                <div className="space-y-0.5">
                  <h3 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                    Đăng bài Giới thiệu Sách & Chia sẻ Cảm nhận Tích cực
                  </h3>
                  <p className="text-[11px] text-[#2D6A4F] font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Đăng với tư cách:{" "}
                      {matchedRegistration
                        ? `${matchedRegistration.studentName} (Lớp ${matchedRegistration.className} · Đã duyệt)`
                        : `${user?.displayName || user?.email} (Chủ nhân Hệ thống)`}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl">
                  {(
                    [
                      { id: "review", label: "Giới thiệu sách" },
                      { id: "nomination", label: "Đề cử sách hay" },
                      { id: "discussion", label: "Thảo luận" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPostType(t.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        postType === t.id
                          ? "bg-[#1B4332] text-white"
                          : "text-stone-600 dark:text-stone-300"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <input
                  type="text"
                  value={newPostTitle}
                  onChange={(e) => setNewPostTitle(e.target.value)}
                  placeholder="Tiêu đề bài giới thiệu sách hoặc chủ đề thảo luận..."
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#2D6A4F]"
                />

                <textarea
                  rows={3}
                  value={newPostContent}
                  onChange={(e) => setNewPostContent(e.target.value)}
                  placeholder="Chia sẻ nội dung giới thiệu sách, bài học tâm đắc hoặc góc nhìn văn học tích cực của bạn..."
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#2D6A4F]"
                />

                <input
                  type="text"
                  value={newPostQuote}
                  onChange={(e) => setNewPostQuote(e.target.value)}
                  placeholder="Câu trích dẫn yêu thích trong sách (tùy chọn)..."
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-xs italic text-stone-700 dark:text-stone-300 focus:outline-none focus:border-[#2D6A4F]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-1.5 text-xs text-stone-600">
                  <span>Đánh giá:</span>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setNewPostRating(star)}
                      className="cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          star <= newPostRating
                            ? "text-amber-500 fill-amber-500"
                            : "text-stone-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Đăng bài lên Cộng đồng</span>
                </button>
              </div>
            </form>
          )}

          {/* Danh sách Bài viết Cộng đồng (Khởi tạo rỗng []) */}
          {filteredPosts.length === 0 ? (
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#F2F9F5] text-[#1B4332] flex items-center justify-center mx-auto">
                <BookOpen className="w-6 h-6" />
              </div>
              <h4 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                Diễn đàn Cộng đồng đang ở trạng thái sạch (`[]`)
              </h4>
              <p className="text-xs sm:text-sm text-stone-500 max-w-lg mx-auto leading-relaxed">
                Toàn bộ dữ liệu mẫu đã được xóa bỏ hoàn toàn. Chỉ khi học sinh tham gia thực nghiệm được Admin phê duyệt đăng nhập và đăng bài thì bài viết thực tế mới xuất hiện tại đây.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPosts.map((post) => (
                <article
                  key={post.id}
                  className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-6 shadow-2xs space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                        <strong className="text-stone-900 dark:text-stone-100 font-bold">
                          {post.authorName}
                        </strong>
                        {post.authorClass && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-[#1B4332] dark:text-emerald-400">
                              Lớp {post.authorClass}
                            </span>
                          </>
                        )}
                        {post.isVerifiedStudent && (
                          <>
                            <span>·</span>
                            <span className="text-[#2D6A4F] font-medium">
                              Học sinh KHKT Đã duyệt
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span>{post.createdAt}</span>
                      </div>

                      <div className="text-xs text-[#2D6A4F] font-semibold">
                        Tác phẩm: {post.bookTitle} ({post.bookAuthor})
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {post.rating && (
                        <div className="flex items-center gap-0.5 text-amber-500">
                          {Array.from({ length: post.rating }).map((_, i) => (
                            <Star key={i} className="w-3.5 h-3.5 fill-amber-500" />
                          ))}
                        </div>
                      )}
                      {isOwnerAdmin && (
                        <button
                          type="button"
                          onClick={() => onDeletePost(post.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          title="Xóa bài viết này (Quyền Admin)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Xóa bài</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <h4 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                    {post.title}
                  </h4>

                  <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                    {post.content}
                  </p>

                  {post.favoriteQuote && (
                    <blockquote className="p-3.5 rounded-xl bg-[#F2F9F5] dark:bg-stone-800/70 border border-[#B7E4C7] font-serif italic text-xs sm:text-sm text-[#1B4332] dark:text-emerald-200">
                      “{post.favoriteQuote}”
                    </blockquote>
                  )}

                  {/* Nút Thích & Bình luận tích cực */}
                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-3">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => handleLikeClick(post.id)}
                        className={`flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                          canInteractInCommunity
                            ? "text-stone-600 hover:text-[#1B4332]"
                            : "text-stone-400"
                        }`}
                      >
                        <Heart className="w-4 h-4 text-rose-500" />
                        <span>{post.likes} yêu thích</span>
                      </button>
                      <span className="text-xs text-stone-400">
                        {(post.comments || []).length} bình luận
                      </span>
                    </div>

                    {/* Danh sách bình luận */}
                    {(post.comments || []).length > 0 && (
                      <div className="space-y-2 pl-3 border-l border-stone-200 dark:border-stone-700">
                        {(post.comments || []).map((cmt) => (
                          <div
                            key={cmt.id}
                            className="p-2.5 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/70 text-xs flex items-start justify-between gap-2"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 text-stone-500">
                                <strong className="text-stone-900 dark:text-stone-100">
                                  {cmt.authorName}
                                </strong>
                                {cmt.authorClass && (
                                  <span className="text-[#1B4332] font-semibold">
                                    Lớp {cmt.authorClass}
                                  </span>
                                )}
                                <span>·</span>
                                <span>{cmt.createdAt}</span>
                              </div>
                              <p className="text-stone-700 dark:text-stone-300">{cmt.content}</p>
                            </div>

                            {isOwnerAdmin && (
                              <button
                                type="button"
                                onClick={() => onDeleteComment(post.id, cmt.id)}
                                className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                                title="Xóa bình luận (Quyền Admin)"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Xóa</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Ô nhập bình luận (Chỉ mở khóa khi đã được duyệt) */}
                    {canInteractInCommunity ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={commentInputs[post.id] || ""}
                          onChange={(e) =>
                            setCommentInputs((prev) => ({
                              ...prev,
                              [post.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleCommentSubmit(post.id);
                            }
                          }}
                          placeholder="Viết bình luận tích cực, trao đổi cùng bạn đọc..."
                          className="flex-1 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#2D6A4F]"
                        />
                        <button
                          type="button"
                          onClick={() => handleCommentSubmit(post.id)}
                          className="px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-semibold cursor-pointer"
                        >
                          Gửi
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Chỉ học sinh đã đăng nhập và được Admin phê duyệt ở Tab 1 mới có thể bình luận.
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Đề cử sách yêu thích trong tháng */}
      {showNominateModal && canInteractInCommunity && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNominateModal(false)}
        >
          <div
            className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 max-w-lg w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                Đề cử Cuốn sách Yêu thích trong Tháng
              </h3>
              <button
                type="button"
                onClick={() => setShowNominateModal(false)}
                className="text-xs text-stone-400 hover:text-stone-700"
              >
                Đóng
              </button>
            </div>

            <form onSubmit={handleAddNomination} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Chọn cuốn sách đề cử
                </label>
                <select
                  value={nominateBookId}
                  onChange={(e) => setNominateBookId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-xs sm:text-sm text-stone-900 dark:text-stone-100"
                >
                  {books.map((b, idx) => (
                    <option key={`${b.id}-${idx}`} value={b.id}>
                      {b.title} — {b.author}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Lý do bạn đề cử cuốn sách này cho cộng đồng
                </label>
                <textarea
                  rows={3}
                  value={nominateReason}
                  onChange={(e) => setNominateReason(e.target.value)}
                  placeholder="Chia sẻ ngắn gọn giá trị nhân văn hoặc bài học hay của cuốn sách..."
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-xs sm:text-sm text-stone-900 dark:text-stone-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNominateModal(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
                >
                  Gửi đề cử & Bình chọn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookCommunityView;
