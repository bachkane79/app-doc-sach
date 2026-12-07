import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  MessageSquare,
  Quote,
  RefreshCw,
  Search,
  Sparkles,
  User,
  Users,
  Layers,
  X,
  Send,
} from 'lucide-react';
import { ReadingJournalDoc } from '../../types';
import {
  READING_JOURNAL_MOODS,
  fetchAllReadingJournalsOnce,
  getCachedReadingJournals,
  getMoodConfig,
  markReadingJournalReadByAdmin,
} from '../../services/readingJournalService';
import { groupJournalsByReader } from '../../utils/journalSync';

export const AdminReadingJournals: React.FC = () => {
  const [journals, setJournals] = useState<ReadingJournalDoc[]>(() =>
    getCachedReadingJournals()
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [viewMode, setViewMode] = useState<'by_reader' | 'by_entry'>('by_reader');
  const [selectedReaderKey, setSelectedReaderKey] = useState<string | null>(null);
  const [readerBookFilter, setReaderBookFilter] = useState<string>('');
  const [inlineNoteDrafts, setInlineNoteDrafts] = useState<Record<string, string>>({});
  const [savingInlineId, setSavingInlineId] = useState<string | null>(null);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);
  const [selectedJournal, setSelectedJournal] = useState<ReadingJournalDoc | null>(
    null
  );
  const [adminNoteDraft, setAdminNoteDraft] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setJournals(getCachedReadingJournals());
    void (async () => {
      setIsRefreshing(true);
      try {
        const latest = await fetchAllReadingJournalsOnce({ throwOnError: true });
        if (active) {
          setJournals(latest);
          setLoadError(null);
        }
      } catch (err) {
        if (active) {
          const msg =
            err instanceof Error && err.message
              ? err.message
              : 'Không thể tải danh sách nhật ký từ máy chủ.';
          setLoadError(msg);
        }
      } finally {
        if (active) setIsRefreshing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const latest = await fetchAllReadingJournalsOnce({ throwOnError: true });
      setJournals(latest);
      setLoadError(null);
      setActionError(null);
      setFeedbackToast('Đã đồng bộ danh sách nhật ký đọc sách mới nhất.');
      setTimeout(() => setFeedbackToast(null), 3000);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể tải danh sách nhật ký từ máy chủ.';
      setFeedbackToast(null);
      setLoadError(msg);
    } finally {
      setIsRefreshing(false);
    }
  };

  const filteredJournals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return journals.filter((item) => {
      if (statusFilter === 'unread' && item.adminRead) return false;
      if (statusFilter === 'read' && !item.adminRead) return false;
      if (dateFilter && item.dateKey !== dateFilter) return false;

      if (q) {
        const haystack = [
          item.userName,
          item.userEmail,
          item.userClass,
          item.bookTitle,
          item.title,
          item.content,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [journals, searchQuery, dateFilter, statusFilter]);

  const totalCount = journals.length;
  const unreadCount = useMemo(
    () => journals.filter((j) => !j.adminRead).length,
    [journals]
  );
  const readCount = totalCount - unreadCount;

  const allReaderGroups = useMemo(() => groupJournalsByReader(journals), [journals]);
  const readerGroups = useMemo(
    () => groupJournalsByReader(filteredJournals),
    [filteredJournals]
  );
  const selectedReaderGroup = useMemo(
    () =>
      selectedReaderKey
        ? allReaderGroups.find((g) => g.readerKey === selectedReaderKey) || null
        : null,
    [allReaderGroups, selectedReaderKey]
  );
  const visibleReaderJournals = useMemo(() => {
    if (!selectedReaderGroup) return [];
    if (!readerBookFilter) return selectedReaderGroup.journals;
    const targetBook = readerBookFilter.trim().toLowerCase();
    return selectedReaderGroup.journals.filter(
      (j) => (j.bookTitle || '').trim().toLowerCase() === targetBook
    );
  }, [selectedReaderGroup, readerBookFilter]);

  const handleOpenReaderGroup = (readerKey: string) => {
    setSelectedReaderKey(readerKey);
    setReaderBookFilter('');
    setActionError(null);
  };

  const handleInlineMarkRead = async (journal: ReadingJournalDoc) => {
    setSavingInlineId(journal.id);
    setActionError(null);
    try {
      const updated = await markReadingJournalReadByAdmin(journal.id, undefined, {
        throwOnError: true,
      });
      const nextDoc = updated || { ...journal, adminRead: true };
      setJournals((prev) => prev.map((j) => (j.id === nextDoc.id ? nextDoc : j)));
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể đánh dấu đã đọc trên máy chủ.';
      setActionError(msg);
    } finally {
      setSavingInlineId(null);
    }
  };

  const handleInlineSaveNote = async (journal: ReadingJournalDoc) => {
    const draft =
      inlineNoteDrafts[journal.id] !== undefined
        ? inlineNoteDrafts[journal.id]
        : journal.adminNote || '';
    setSavingInlineId(journal.id);
    setActionError(null);
    try {
      const updated = await markReadingJournalReadByAdmin(journal.id, draft, {
        throwOnError: true,
      });
      const nextDoc: ReadingJournalDoc = updated || {
        ...journal,
        adminRead: true,
        adminNote: draft.trim(),
        updatedAt: Date.now(),
      };
      setJournals((prev) => prev.map((j) => (j.id === nextDoc.id ? nextDoc : j)));
      setFeedbackToast(`Đã lưu nhận xét cho bài "${journal.bookTitle}" của ${journal.userName}!`);
      setTimeout(() => setFeedbackToast(null), 3500);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'lỗi kết nối hoặc phiên đăng nhập hết hạn.';
      setFeedbackToast(null);
      setActionError(`Không thể lưu nhận xét lên máy chủ: ${msg}`);
    } finally {
      setSavingInlineId(null);
    }
  };

  const handleMarkAllReaderJournalsRead = async () => {
    if (!selectedReaderGroup) return;
    const unreadItems = selectedReaderGroup.journals.filter((j) => !j.adminRead);
    if (unreadItems.length === 0) return;
    setIsMarkingAllRead(true);
    setActionError(null);
    try {
      const updatedById = new Map<string, ReadingJournalDoc>();
      for (const item of unreadItems) {
        const updated = await markReadingJournalReadByAdmin(item.id, undefined, {
          throwOnError: true,
        });
        updatedById.set(item.id, updated || { ...item, adminRead: true });
      }
      setJournals((prev) => prev.map((j) => updatedById.get(j.id) || j));
      setFeedbackToast(
        `Đã đánh dấu đã đọc toàn bộ ${unreadItems.length} bài của ${selectedReaderGroup.userName}.`
      );
      setTimeout(() => setFeedbackToast(null), 3500);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể cập nhật trạng thái tất cả bài viết.';
      setActionError(msg);
    } finally {
      setIsMarkingAllRead(false);
    }
  };

  const handleOpenJournalModal = async (journal: ReadingJournalDoc) => {
    setSelectedJournal(journal);
    setAdminNoteDraft(journal.adminNote || '');
    setActionError(null);

    if (!journal.adminRead) {
      try {
        const updated = await markReadingJournalReadByAdmin(journal.id, undefined, {
          throwOnError: true,
        });
        const nextDoc = updated || { ...journal, adminRead: true };
        setSelectedJournal(nextDoc);
        setJournals((prev) =>
          prev.map((j) => (j.id === nextDoc.id ? nextDoc : j))
        );
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Không thể đánh dấu đã đọc trên máy chủ.';
        setActionError(msg);
      }
    }
  };

  const handleSaveAdminNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJournal) return;
    setIsSavingNote(true);
    setActionError(null);
    try {
      const updated = await markReadingJournalReadByAdmin(
        selectedJournal.id,
        adminNoteDraft,
        { throwOnError: true }
      );
      const nextDoc: ReadingJournalDoc = updated || {
        ...selectedJournal,
        adminRead: true,
        adminNote: adminNoteDraft.trim(),
        updatedAt: Date.now(),
      };
      setSelectedJournal(nextDoc);
      setJournals((prev) =>
        prev.map((j) => (j.id === nextDoc.id ? nextDoc : j))
      );
      setFeedbackToast(
        `Đã lưu nhận xét cho nhật ký của ${selectedJournal.userName}!`
      );
      setTimeout(() => setFeedbackToast(null), 3500);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'lỗi kết nối hoặc phiên đăng nhập hết hạn.';
      setFeedbackToast(null);
      setActionError(`Không thể lưu nhận xét lên máy chủ: ${msg}`);
    } finally {
      setIsSavingNote(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Toast */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200/80 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-bold mb-2">
            <BookOpen className="w-3.5 h-3.5" />
            NHẬT KÝ ĐỘC GIẢ (REAL-TIME CLOUD)
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900">
            Quản lý & Phản hồi Nhật ký Đọc sách
          </h2>
          <p className="text-sm text-stone-500 mt-1">
            Theo dõi cảm nhận, trích dẫn tâm đắc của học sinh sau mỗi cuốn sách và gửi lời nhận xét khích lệ.
          </p>
        </div>

        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-sm font-semibold transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw
            className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-emerald-600' : ''}`}
          />
          Làm mới dữ liệu
        </button>
      </div>

      {(loadError || actionError) && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium shadow-sm"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{loadError || actionError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {loadError && (
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={isRefreshing}
                className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                Thử tải lại
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                setActionError(null);
              }}
              aria-label="Đóng thông báo lỗi"
              className="text-rose-600 hover:text-rose-800 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {feedbackToast && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedbackToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackToast(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-stone-400">
              TỔNG SỐ NHẬT KÝ
            </p>
            <p className="text-2xl font-extrabold text-stone-900 mt-1">
              {totalCount}
            </p>
            <p className="text-xs text-stone-500 mt-1">
              Bài viết từ {allReaderGroups.length} độc giả
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-600">
              NHẬT KÝ MỚI (CHƯA ĐỌC)
            </p>
            <p className="text-2xl font-extrabold text-amber-600 mt-1">
              {unreadCount}
            </p>
            <p className="text-xs text-stone-500 mt-1">
              Cần xem và phản hồi học sinh
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-emerald-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">
              ĐÃ ĐỌC & DUYỆT
            </p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">
              {readCount}
            </p>
            <p className="text-xs text-stone-500 mt-1">
              Đã ghi nhận trên hệ thống
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/80 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider mb-1.5">
              Tìm kiếm học sinh / tên sách / nội dung
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nhập tên học sinh, lớp, email hoặc tên sách..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider mb-1.5">
              Lọc theo ngày viết
            </label>
            <div className="relative">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="md:col-span-4 flex flex-wrap items-center gap-2">
            <div className="w-full">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider mb-1.5">
                Trạng thái duyệt
              </label>
              <div className="grid grid-cols-3 gap-1.5 bg-stone-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all ${
                    statusFilter === 'all'
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Tất cả ({totalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('unread')}
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all ${
                    statusFilter === 'unread'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Chưa đọc ({unreadCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('read')}
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all ${
                    statusFilter === 'read'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Đã đọc ({readCount})
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <div className="inline-flex items-center gap-1.5 bg-stone-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('by_reader')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'by_reader'
                  ? 'bg-[#1B4332] text-white shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Gộp theo độc giả ({readerGroups.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by_entry')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'by_entry'
                  ? 'bg-[#1B4332] text-white shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Từng bài viết ({filteredJournals.length})
            </button>
          </div>

          {(searchQuery || dateFilter || statusFilter !== 'all') && (
            <div className="flex items-center gap-3 text-xs text-stone-500">
              <span className="flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-emerald-600" />
                Đang hiển thị <strong>{filteredJournals.length}</strong> nhật ký ({readerGroups.length} độc giả)
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDateFilter('');
                  setStatusFilter('all');
                }}
                className="text-emerald-700 hover:underline font-semibold"
              >
                Xóa bộ lọc
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Journals List Table */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
        {filteredJournals.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mx-auto mb-3">
              <BookOpen className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-stone-800">
              Chưa có bài nhật ký đọc sách nào
            </h3>
            <p className="text-sm text-stone-500 mt-1 max-w-md mx-auto">
              Khi học sinh gửi nhật ký đọc sách ở mục &ldquo;Nhật ký & Suy ngẫm&rdquo;, bài viết sẽ hiển thị tức thì tại đây.
            </p>
          </div>
        ) : viewMode === 'by_reader' ? (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <th className="py-3.5 px-4">Độc giả / Học sinh</th>
                  <th className="py-3.5 px-3">Số nhật ký</th>
                  <th className="py-3.5 px-3">Các tác phẩm đã ghi</th>
                  <th className="py-3.5 px-3">Gần nhất</th>
                  <th className="py-3.5 px-3">Trạng thái duyệt</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-sm">
                {readerGroups.map((group) => (
                  <tr
                    key={group.readerKey}
                    onClick={() => handleOpenReaderGroup(group.readerKey)}
                    className={`cursor-pointer transition-colors hover:bg-emerald-50/40 ${
                      group.unreadCount > 0 ? 'bg-amber-50/20' : ''
                    }`}
                  >
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                          {(group.userName || 'Đ')[0].toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-stone-900 truncate">
                            {group.userName}
                          </p>
                          <p className="text-xs text-stone-500 truncate">
                            {[
                              group.userClass ? `Lớp: ${group.userClass}` : '',
                              group.userEmail,
                            ]
                              .filter(Boolean)
                              .join(' • ') || 'Học sinh READ+'}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-extrabold">
                        {group.totalCount} bài
                      </span>
                      <p className="text-[11px] text-stone-500 mt-1">
                        {group.bookTitles.length} tác phẩm
                      </p>
                    </td>

                    <td className="py-3.5 px-3 align-top max-w-md">
                      <div className="flex flex-wrap gap-1.5">
                        {group.bookTitles.slice(0, 3).map((title) => (
                          <span
                            key={title}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 text-stone-800 border border-stone-200 text-xs font-medium max-w-[200px] truncate"
                            title={title}
                          >
                            <BookOpen className="w-3 h-3 text-emerald-700 shrink-0" />
                            <span className="truncate">{title}</span>
                          </span>
                        ))}
                        {group.bookTitles.length > 3 && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                            +{group.bookTitles.length - 3} tác phẩm khác
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 bg-stone-100 px-2.5 py-1 rounded-md">
                        <Calendar className="w-3.5 h-3.5 text-stone-500" />
                        {group.latestDateKey || '—'}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        {group.unreadCount > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold">
                            <Clock className="w-3.5 h-3.5" />
                            Chưa đọc: {group.unreadCount}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Đã đọc hết
                          </span>
                        )}
                        {group.repliedCount > 0 && (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            Đã phản hồi: {group.repliedCount}/{group.totalCount}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenReaderGroup(group.readerKey);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Xem tất cả ({group.totalCount})
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <th className="py-3.5 px-4">Độc giả / Học sinh</th>
                  <th className="py-3.5 px-3">Ngày viết</th>
                  <th className="py-3.5 px-3">Tác phẩm / Sách</th>
                  <th className="py-3.5 px-3">Tiêu đề & Cảm nhận</th>
                  <th className="py-3.5 px-3">Trạng thái</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-sm">
                {filteredJournals.map((journal) => {
                  const moodCfg = getMoodConfig(journal.mood);
                  return (
                    <tr
                      key={journal.id}
                      onClick={() => handleOpenJournalModal(journal)}
                      className={`cursor-pointer transition-colors hover:bg-emerald-50/40 ${
                        !journal.adminRead ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-start gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                            {(journal.userName || 'Đ')[0].toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-stone-900 truncate">
                              {journal.userName}
                            </p>
                            <p className="text-xs text-stone-500 truncate">
                              {journal.userClass
                                ? `Lớp: ${journal.userClass}`
                                : journal.userEmail || 'Học sinh READ+'}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 bg-stone-100 px-2.5 py-1 rounded-md">
                          <Calendar className="w-3.5 h-3.5 text-stone-500" />
                          {journal.dateKey}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-top max-w-[200px]">
                        <p className="font-semibold text-stone-800 line-clamp-2">
                          {journal.bookTitle}
                        </p>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold mt-1 ${moodCfg.badgeClass}`}
                        >
                          <Sparkles className="w-3 h-3" />
                          {moodCfg.shortLabel}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 align-top max-w-md">
                        <p className="font-bold text-stone-900 line-clamp-1">
                          {journal.title || 'Nhật ký đọc sách'}
                        </p>
                        <p className="text-xs text-stone-600 line-clamp-2 mt-0.5 leading-relaxed">
                          {journal.content}
                        </p>
                        {journal.adminNote && (
                          <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            <MessageSquare className="w-3 h-3" />
                            Đã phản hồi: &ldquo;{journal.adminNote}&rdquo;
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        {journal.adminRead ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Đã đọc
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold">
                            <Clock className="w-3.5 h-3.5" />
                            Chưa đọc
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenJournalModal(journal);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Đọc & Nhận xét
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail & Teacher Feedback Modal */}
      {selectedJournal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedJournal(null)}
        >
          <div
            className="bg-white rounded-2xl border border-stone-200 shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-stone-900 truncate">
                      {selectedJournal.title || 'Nhật ký đọc sách'}
                    </h3>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      Đã đánh dấu Đã đọc
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 truncate mt-0.5">
                    Học sinh: <strong>{selectedJournal.userName}</strong>
                    {selectedJournal.userClass
                      ? ` (${selectedJournal.userClass})`
                      : ''}{' '}
                    • Ngày viết: <strong>{selectedJournal.dateKey}</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedJournal(null)}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5">
              {/* Student & Book Info Banner */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-stone-50 border border-stone-200/80 text-xs">
                <div className="flex items-start gap-2.5">
                  <User className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-stone-400 font-bold uppercase">
                      THÔNG TIN ĐỘC GIẢ
                    </p>
                    <p className="text-stone-900 font-bold text-sm mt-0.5">
                      {selectedJournal.userName}
                    </p>
                    {selectedJournal.userEmail && (
                      <p className="text-stone-500">{selectedJournal.userEmail}</p>
                    )}
                    {selectedJournal.userClass && (
                      <p className="text-stone-600 font-medium">
                        Lớp / Đơn vị: {selectedJournal.userClass}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <BookOpen className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-stone-400 font-bold uppercase">
                      SÁCH ĐÃ ĐỌC & CẢM XÚC
                    </p>
                    <p className="text-stone-900 font-bold text-sm mt-0.5">
                      {selectedJournal.bookTitle}
                    </p>
                    <div className="mt-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          getMoodConfig(selectedJournal.mood).badgeClass
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {getMoodConfig(selectedJournal.mood).label}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Journal Content */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
                  NỘI DUNG CẢM NHẬN / BÀI HỌC TÂM ĐẮC
                </h4>
                <div className="p-4 rounded-xl bg-white border border-stone-200 text-stone-800 text-sm leading-relaxed whitespace-pre-wrap">
                  {selectedJournal.content}
                </div>
              </div>

              {/* Favorite Quote */}
              {selectedJournal.favoriteQuote && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
                    CÂU TRÍCH DẪN YÊU THÍCH
                  </h4>
                  <blockquote className="p-4 rounded-xl bg-amber-50/60 border-l-4 border-amber-500 text-stone-800 text-sm italic flex items-start gap-3">
                    <Quote className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <span>&ldquo;{selectedJournal.favoriteQuote}&rdquo;</span>
                  </blockquote>
                </div>
              )}

              {/* Teacher / Admin Feedback Form */}
              <form
                onSubmit={handleSaveAdminNote}
                className="pt-4 border-t border-stone-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4" />
                    NHẬN XÉT / PHẢN HỒI CỦA GIÁO VIÊN / ADMIN
                  </label>
                  <span className="text-[11px] text-stone-400">
                    Hiển thị trực tiếp trên trang Nhật ký của học sinh
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={adminNoteDraft}
                  onChange={(e) => setAdminNoteDraft(e.target.value)}
                  placeholder="Nhập lời khen, nhận xét hoặc gợi ý đọc sách tiếp theo cho học sinh..."
                  className="w-full p-3.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const matchGroup = allReaderGroups.find((g) =>
                        g.journals.some((j) => j.id === selectedJournal.id)
                      );
                      setSelectedJournal(null);
                      if (matchGroup) {
                        handleOpenReaderGroup(matchGroup.readerKey);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Xem tất cả bài của độc giả này
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedJournal(null)}
                      className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-100 text-xs font-bold transition-colors"
                    >
                      Đóng
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingNote}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {isSavingNote ? 'Đang lưu...' : 'Lưu nhận xét'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Reader Grouped Full Journals Modal */}
      {selectedReaderGroup && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedReaderKey(null)}
        >
          <div
            className="bg-white rounded-2xl border border-stone-200 shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between gap-3 bg-stone-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1B4332] text-white font-bold flex items-center justify-center shrink-0">
                  {(selectedReaderGroup.userName || 'Đ')[0].toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-stone-900 truncate">
                      {selectedReaderGroup.userName}
                    </h3>
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      {selectedReaderGroup.totalCount} nhật ký • {selectedReaderGroup.bookTitles.length} tác phẩm
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 truncate mt-0.5">
                    {[
                      selectedReaderGroup.userClass ? `Lớp: ${selectedReaderGroup.userClass}` : '',
                      selectedReaderGroup.userEmail,
                    ]
                      .filter(Boolean)
                      .join(' • ') || 'Học sinh READ+'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {selectedReaderGroup.unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={isMarkingAllRead}
                    onClick={handleMarkAllReaderJournalsRead}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {isMarkingAllRead
                      ? 'Đang đánh dấu...'
                      : `Đã đọc tất cả (${selectedReaderGroup.unreadCount})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedReaderKey(null)}
                  className="p-2 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Book Filter Chips */}
            {selectedReaderGroup.bookTitles.length > 1 && (
              <div className="px-6 py-3 bg-stone-50/60 border-b border-stone-200/70 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReaderBookFilter('')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    !readerBookFilter
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  Tất cả tác phẩm ({selectedReaderGroup.totalCount})
                </button>
                {selectedReaderGroup.bookTitles.map((title) => {
                  const countForBook = selectedReaderGroup.journals.filter(
                    (j) => (j.bookTitle || '').trim().toLowerCase() === title.trim().toLowerCase()
                  ).length;
                  const active = readerBookFilter.trim().toLowerCase() === title.trim().toLowerCase();
                  return (
                    <button
                      key={title}
                      type="button"
                      onClick={() => setReaderBookFilter(title)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-700 text-white'
                          : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      {title} ({countForBook})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Full Entries List */}
            <div className="p-6 overflow-y-auto space-y-4">
              {visibleReaderJournals.map((entry) => {
                const moodCfg = getMoodConfig(entry.mood);
                const draftNote =
                  inlineNoteDrafts[entry.id] !== undefined
                    ? inlineNoteDrafts[entry.id]
                    : entry.adminNote || '';
                const isSavingThis = savingInlineId === entry.id;
                return (
                  <div
                    key={entry.id}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      entry.adminRead
                        ? 'bg-stone-50/70 border-stone-200/80'
                        : 'bg-amber-50/30 border-amber-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1B4332] text-white text-[11px] font-bold">
                            <Calendar className="w-3 h-3" />
                            {entry.dateKey}
                          </span>
                          <span className="text-xs font-bold text-emerald-700">
                            Tác phẩm: {entry.bookTitle}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${moodCfg.badgeClass}`}
                          >
                            <Sparkles className="w-3 h-3" />
                            {moodCfg.shortLabel}
                          </span>
                        </div>
                        <h4 className="font-bold text-sm text-stone-900 mt-1.5">
                          {entry.title || 'Nhật ký đọc sách'}
                        </h4>
                      </div>

                      {entry.adminRead ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Đã đọc
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isSavingThis}
                          onClick={() => handleInlineMarkRead(entry)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Đánh dấu Đã đọc
                        </button>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl bg-white border border-stone-200/80 text-stone-800 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                      {entry.content}
                    </div>

                    {entry.favoriteQuote && (
                      <blockquote className="p-3 rounded-xl bg-amber-50/70 border-l-4 border-amber-500 text-xs text-stone-800 italic flex items-start gap-2">
                        <Quote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>&ldquo;{entry.favoriteQuote}&rdquo;</span>
                      </blockquote>
                    )}

                    <div className="pt-2 border-t border-stone-200/70 space-y-2">
                      <label className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Nhận xét / Phản hồi cho bài này:</span>
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) =>
                            setInlineNoteDrafts((prev) => ({
                              ...prev,
                              [entry.id]: e.target.value,
                            }))
                          }
                          placeholder="Nhập lời khen, nhận xét gửi tới học sinh..."
                          className="flex-1 px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          disabled={isSavingThis}
                          onClick={() => handleInlineSaveNote(entry)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isSavingThis ? 'Đang lưu...' : 'Lưu nhận xét'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
