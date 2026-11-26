import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Database,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  FolderSearch,
  HardDrive,
  Layers,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Unlink2,
  Upload,
  X,
} from 'lucide-react';
import {
  type AdminManualStudentEdit,
  type BackupImportRecord,
  type ForensicCommitResult,
  type ForensicRecoveryReport,
  type ForensicStudentCandidate,
  type OrphanCloudCollection,
  type OrphanCloudRecord,
  type OutageDateRange,
  type RecoverySourceSummary,
  buildForensicReportFromEvidence,
  commitSelectedForensicRecovery,
  expandVietnamDateRange,
  exportForensicDiffCsv,
  exportUsersSnapshotBackupJson,
  importJsonBackupDirectlyToSql,
  migrateLegacyFirestoreToSql,
  parseBackupFilesForForensicRecovery,
  runMultiSourceForensicScan,
} from '../../utils/forensicRecovery';
import {
  type ReaderAnalyticsProfile,
  formatIsoToVnDate,
  getVietnamDateKey,
} from '../../utils/readingAnalytics';

interface ForensicRecoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  readers: ReaderAnalyticsProfile[];
  onCommitComplete: (result: ForensicCommitResult) => Promise<void> | void;
}

type WorkbenchTab = 'recoverable' | 'orphans' | 'all' | 'overview';

const ORPHAN_COLLECTION_LABELS: Record<OrphanCloudCollection, string> = {
  users: 'Hồ sơ phụ',
  reading_sessions: 'Phiên đọc',
  paper_reading_sessions: 'Sách giấy',
  reading_journals: 'Nhật ký đọc',
  reading_progress: 'Tiến độ sách',
};

export const ForensicRecoveryModal: React.FC<ForensicRecoveryModalProps> = ({
  isOpen,
  onClose,
  readers,
  onCommitComplete,
}) => {
  const [isScanning, setIsScanning] = useState(false);
  const [liveSummaries, setLiveSummaries] = useState<RecoverySourceSummary[]>([]);
  const [report, setReport] = useState<ForensicRecoveryReport | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkbenchTab>('recoverable');
  const [searchQuery, setSearchQuery] = useState('');
  const [orphanSearchQuery, setOrphanSearchQuery] = useState('');
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  // Outage date-range bridge inputs (UTC+7)
  const [outageFromInput, setOutageFromInput] = useState('');
  const [outageToInput, setOutageToInput] = useState('');

  // Backup file diff import (RAM)
  const [isImportingFile, setIsImportingFile] = useState(false);
  const [importNotice, setImportNotice] = useState<{
    type: 'success' | 'warning';
    message: string;
  } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Direct legacy Firestore / JSON backup migration
  const [isMigratingLegacy, setIsMigratingLegacy] = useState(false);
  const [legacyMigrateStatus, setLegacyMigrateStatus] = useState<string>('');
  const [legacyMigrateResult, setLegacyMigrateResult] = useState<{
    type: 'success' | 'warning';
    message: string;
  } | null>(null);
  const directJsonInputRef = useRef<HTMLInputElement | null>(null);

  // Commit state
  const [isCommitting, setIsCommitting] = useState(false);
  const [commitProgress, setCommitProgress] = useState<{
    done: number;
    total: number;
    currentName: string;
  } | null>(null);
  const [commitResult, setCommitResult] = useState<ForensicCommitResult | null>(null);

  const todayIso = getVietnamDateKey();

  // Helper to recompute the entire forensic report 100% on RAM with ZERO server reads
  const rebuildOnRam = (
    baseReport: ForensicRecoveryReport,
    overrides: Partial<{
      allBackupRows: BackupImportRecord[];
      manualBackupAssignments: Record<string, string>;
      manualOrphanAssignments: Record<string, string>;
      outageDateRange: OutageDateRange | null;
      manualStudentEdits: Record<string, AdminManualStudentEdit>;
    }>
  ): ForensicRecoveryReport => {
    const nextReport = buildForensicReportFromEvidence({
      readers,
      rawEvidenceByUid: baseReport.rawEvidenceByUid,
      sourceSummaries: baseReport.sourceSummaries,
      allBackupRows: overrides.allBackupRows ?? baseReport.allBackupRows,
      manualBackupAssignments:
        overrides.manualBackupAssignments ?? baseReport.manualBackupAssignments,
      allOrphanCloudRecords: baseReport.allOrphanCloudRecords,
      manualOrphanAssignments:
        overrides.manualOrphanAssignments ?? baseReport.manualOrphanAssignments,
      outageDateRange:
        overrides.outageDateRange !== undefined
          ? overrides.outageDateRange
          : baseReport.outageDateRange,
      manualStudentEdits: overrides.manualStudentEdits ?? baseReport.manualStudentEdits,
      rawUsersSnapshot: baseReport.rawUsersSnapshot,
      scannedAtIso: baseReport.scannedAtIso,
    });
    setReport(nextReport);
    setLiveSummaries(nextReport.sourceSummaries);
    return nextReport;
  };

  // Manual-only scan trigger (Constraint 1: NEVER auto-scan when opening modal)
  const startScan = async () => {
    setIsScanning(true);
    setScanError(null);
    setCommitResult(null);
    setImportNotice(null);
    setExpandedUid(null);
    try {
      const nextReport = await runMultiSourceForensicScan(readers, (summaries) => {
        setLiveSummaries(summaries);
      });
      setReport(nextReport);
      setLiveSummaries(nextReport.sourceSummaries);
      setOutageFromInput(nextReport.outageDateRange?.from || '');
      setOutageToInput(nextReport.outageDateRange?.to || '');

      const autoSelected = new Set(
        nextReport.candidates
          .filter((c) => c.hasRecoverableChanges || c.assignedOrphans.length > 0)
          .map((c) => c.uid)
      );
      setSelectedUids(autoSelected);

      if (nextReport.recoverableStudentsCount > 0) {
        setActiveTab('recoverable');
      } else if (nextReport.unmatchedOrphanCloudRecords.length > 0) {
        setActiveTab('orphans');
      } else {
        setActiveTab('all');
      }
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Không thể hoàn tất quá trình quét dữ liệu.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  // Apply or clear Outage Date-Range Streak Bridge (100% on RAM)
  const handleApplyOutageBridge = () => {
    if (!report) return;
    if (!outageFromInput || !outageToInput) return;
    const range: OutageDateRange =
      outageFromInput <= outageToInput
        ? { from: outageFromInput, to: outageToInput }
        : { from: outageToInput, to: outageFromInput };

    const updated = rebuildOnRam(report, { outageDateRange: range });
    setSelectedUids((prev) => {
      const next = new Set(prev);
      for (const c of updated.candidates) {
        if (c.isStreakBridged || c.hasRecoverableChanges) {
          next.add(c.uid);
        }
      }
      return next;
    });
  };

  const handleClearOutageBridge = () => {
    setOutageFromInput('');
    setOutageToInput('');
    if (!report) return;
    rebuildOnRam(report, { outageDateRange: null });
  };

  // Inline Admin edit for Minutes / Streak / Note (100% on RAM)
  const handleInlineEditChange = (
    uid: string,
    field: keyof AdminManualStudentEdit,
    rawValue: string
  ) => {
    if (!report) return;
    const existing = report.manualStudentEdits[uid] || {};
    const nextEdit: AdminManualStudentEdit = { ...existing };

    if (field === 'note') {
      nextEdit.note = rawValue;
    } else if (field === 'totalMinutes') {
      if (rawValue.trim() === '') {
        delete nextEdit.totalMinutes;
      } else {
        const parsed = Math.max(0, Math.round(Number(rawValue)));
        if (Number.isFinite(parsed)) nextEdit.totalMinutes = parsed;
      }
    } else if (field === 'currentStreak') {
      if (rawValue.trim() === '') {
        delete nextEdit.currentStreak;
      } else {
        const parsed = Math.max(0, Math.min(3650, Math.round(Number(rawValue))));
        if (Number.isFinite(parsed)) nextEdit.currentStreak = parsed;
      }
    }

    const nextMap = { ...report.manualStudentEdits };
    const hasAnyValue =
      typeof nextEdit.totalMinutes === 'number' ||
      typeof nextEdit.currentStreak === 'number' ||
      Boolean(nextEdit.note && nextEdit.note.trim());

    if (hasAnyValue) {
      nextMap[uid] = nextEdit;
    } else {
      delete nextMap[uid];
    }

    const updated = rebuildOnRam(report, { manualStudentEdits: nextMap });
    const cand = updated.candidates.find((c) => c.uid === uid);
    if (cand && (cand.hasRecoverableChanges || cand.isManuallyEdited)) {
      setSelectedUids((prev) => {
        const next = new Set(prev);
        next.add(uid);
        return next;
      });
    }
  };

  const handleResetInlineEdit = (uid: string) => {
    if (!report || !report.manualStudentEdits[uid]) return;
    const nextMap = { ...report.manualStudentEdits };
    delete nextMap[uid];
    rebuildOnRam(report, { manualStudentEdits: nextMap });
  };

  // Assign / unassign Orphan Cloud Record (100% on RAM)
  const handleAssignOrphanCloudRecord = (orphanKey: string, targetUid: string) => {
    if (!report) return;
    const nextAssignments = { ...report.manualOrphanAssignments };
    if (!targetUid) {
      delete nextAssignments[orphanKey];
    } else {
      nextAssignments[orphanKey] = targetUid;
    }
    const updated = rebuildOnRam(report, { manualOrphanAssignments: nextAssignments });
    if (targetUid) {
      const target = updated.candidates.find((c) => c.uid === targetUid);
      if (target && (target.hasRecoverableChanges || target.assignedOrphans.length > 0)) {
        setSelectedUids((prev) => {
          const next = new Set(prev);
          next.add(targetUid);
          return next;
        });
      }
    }
  };

  // Assign / unassign unmatched backup row (100% on RAM)
  const handleAssignUnmatchedBackupRow = (rowId: string, targetUid: string) => {
    if (!report || !targetUid) return;
    const nextAssignments = {
      ...report.manualBackupAssignments,
      [rowId]: targetUid,
    };
    const updated = rebuildOnRam(report, { manualBackupAssignments: nextAssignments });
    setSelectedUids((prev) => {
      const next = new Set(prev);
      const target = updated.candidates.find((c) => c.uid === targetUid);
      if (target?.hasRecoverableChanges) next.add(targetUid);
      return next;
    });
  };

  // Load CSV / Excel / JSON for RAM comparison
  const handleFilesSelected = async (fileList: FileList | File[]) => {
    if (!report || isImportingFile) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsImportingFile(true);
    setImportNotice(null);
    try {
      const { records, warnings } = await parseBackupFilesForForensicRecovery(files);
      if (records.length > 0) {
        const mergedBackupRows = [...report.allBackupRows, ...records];
        const updatedReport = rebuildOnRam(report, { allBackupRows: mergedBackupRows });

        setSelectedUids((prev) => {
          const next = new Set(prev);
          for (const c of updatedReport.candidates) {
            if (c.hasRecoverableChanges) next.add(c.uid);
          }
          return next;
        });
        setImportNotice({
          type: warnings.length > 0 ? 'warning' : 'success',
          message:
            warnings.length > 0
              ? `Đã nạp ${records.length} dòng số liệu trên RAM. Lưu ý: ${warnings.join(' ')}`
              : `Đã nạp thành công ${records.length} dòng số liệu từ ${files.length} tệp để đối chiếu trên RAM.`,
        });
        if (updatedReport.recoverableStudentsCount > 0) {
          setActiveTab('recoverable');
        } else if (updatedReport.unmatchedBackupRows.length > 0) {
          setActiveTab('orphans');
        }
      } else {
        setImportNotice({
          type: 'warning',
          message:
            warnings.join(' ') ||
            'Không tìm thấy dòng số liệu đọc sách hợp lệ nào trong tệp đã chọn.',
        });
      }
    } catch (err) {
      setImportNotice({
        type: 'warning',
        message: err instanceof Error ? err.message : 'Lỗi khi đọc tệp sao lưu.',
      });
    } finally {
      setIsImportingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // One-click pull from legacy Firestore into main storage
  const handleMigrateLegacyFirestore = async () => {
    if (isMigratingLegacy) return;
    setIsMigratingLegacy(true);
    setLegacyMigrateResult(null);
    setLegacyMigrateStatus('Đang kiểm tra kết nối nguồn dữ liệu cũ...');
    try {
      const res = await migrateLegacyFirestoreToSql((msg) => setLegacyMigrateStatus(msg));
      if (res.ok) {
        const totalImported = Object.values(res.importedCounts).reduce(
          (acc, v) => acc + (Number(v) || 0),
          0
        );
        const detailParts = [
          res.importedCounts.users ? `${res.importedCounts.users} hồ sơ` : '',
          res.importedCounts.readingSessions ? `${res.importedCounts.readingSessions} phiên đọc` : '',
          res.importedCounts.paperReadingSessions
            ? `${res.importedCounts.paperReadingSessions} sách giấy`
            : '',
          res.importedCounts.readingJournals
            ? `${res.importedCounts.readingJournals} nhật ký`
            : '',
          res.importedCounts.khktRegistrations
            ? `${res.importedCounts.khktRegistrations} đăng ký KHKT`
            : '',
          res.importedCounts.publishedBooks
            ? `${res.importedCounts.publishedBooks} đầu sách`
            : '',
          res.importedCounts.readingProgress
            ? `${res.importedCounts.readingProgress} tiến độ sách`
            : '',
          res.importedCounts.adminBookDrafts
            ? `${res.importedCounts.adminBookDrafts} bản nháp sách`
            : '',
          res.importedCounts.bookChapters
            ? `${res.importedCounts.bookChapters} chương sách`
            : '',
        ].filter(Boolean);
        setLegacyMigrateResult({
          type: 'success',
          message:
            totalImported > 0
              ? `Đã chuyển thành công ${totalImported.toLocaleString('vi-VN')} bản ghi lịch sử vào hệ thống mới (${detailParts.join(' · ')}). Hãy bấm "Quét dữ liệu ngay" để xem bảng đối soát.`
              : 'Đã kết nối thành công nhưng nguồn cũ không có bản ghi mới nào.',
        });
        await onCommitComplete({
          attemptedCount: totalImported,
          succeededCount: totalImported,
          failedItems: [],
          totalMinutesRestored: 0,
          totalDaysRestored: 0,
        });
      } else {
        setLegacyMigrateResult({
          type: 'warning',
          message: res.errorMessage || 'Không thể kéo dữ liệu từ nguồn cũ lúc này.',
        });
      }
    } finally {
      setIsMigratingLegacy(false);
      setLegacyMigrateStatus('');
    }
  };

  // Direct JSON backup import into main storage
  const handleDirectJsonImport = async (file: File | undefined) => {
    if (!file || isMigratingLegacy) return;
    setIsMigratingLegacy(true);
    setLegacyMigrateResult(null);
    setLegacyMigrateStatus(`Đang nhập tệp "${file.name}" vào hệ thống...`);
    try {
      const res = await importJsonBackupDirectlyToSql(file);
      if (res.ok) {
        const totalImported = Object.values(res.importedCounts).reduce(
          (acc, v) => acc + (Number(v) || 0),
          0
        );
        setLegacyMigrateResult({
          type: 'success',
          message: `Đã nhập thành công ${totalImported.toLocaleString('vi-VN')} bản ghi từ "${file.name}" vào hệ thống lưu trữ chính. Bấm "Quét dữ liệu ngay" để đối soát.`,
        });
        await onCommitComplete({
          attemptedCount: totalImported,
          succeededCount: totalImported,
          failedItems: [],
          totalMinutesRestored: 0,
          totalDaysRestored: 0,
        });
      } else {
        setLegacyMigrateResult({
          type: 'warning',
          message: res.errorMessage || 'Không thể nhập tệp JSON này.',
        });
      }
    } finally {
      setIsMigratingLegacy(false);
      setLegacyMigrateStatus('');
      if (directJsonInputRef.current) directJsonInputRef.current.value = '';
    }
  };

  const filteredCandidates = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();
    return report.candidates.filter((c) => {
      if (
        activeTab === 'recoverable' &&
        !c.hasRecoverableChanges &&
        c.assignedOrphans.length === 0
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.cccdNumber.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q) ||
        c.uid.toLowerCase().includes(q)
      );
    });
  }, [report, activeTab, searchQuery]);

  const filteredUnmatchedOrphans = useMemo(() => {
    if (!report) return [];
    const q = orphanSearchQuery.trim().toLowerCase();
    if (!q) return report.unmatchedOrphanCloudRecords;
    return report.unmatchedOrphanCloudRecords.filter((o) =>
      [o.rawName, o.rawEmail, o.rawCccd, o.rawUid, o.id, o.bookHint, ORPHAN_COLLECTION_LABELS[o.collection]]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [report, orphanSearchQuery]);

  const assignedOrphanPairs = useMemo(() => {
    if (!report) return [];
    const pairs: Array<{ orphan: OrphanCloudRecord; student: ForensicStudentCandidate }> = [];
    for (const c of report.candidates) {
      for (const orphan of c.assignedOrphans) {
        pairs.push({ orphan, student: c });
      }
    }
    return pairs;
  }, [report]);

  // Only count selected accounts that actually have changes or orphan reassignments (Constraint 1)
  const selectedChangedCandidates = useMemo(() => {
    if (!report) return [];
    return report.candidates.filter(
      (c) =>
        selectedUids.has(c.uid) &&
        (c.hasRecoverableChanges || c.assignedOrphans.length > 0)
    );
  }, [report, selectedUids]);

  const selectedSummary = useMemo(() => {
    let mins = 0;
    let days = 0;
    let orphans = 0;
    let bridged = 0;
    for (const c of selectedChangedCandidates) {
      mins += Math.max(0, c.deltaMinutes);
      days += c.restoredDaysCount;
      orphans += c.assignedOrphans.length;
      if (c.isStreakBridged) bridged++;
    }
    return { count: selectedChangedCandidates.length, mins, days, orphans, bridged };
  }, [selectedChangedCandidates]);

  const allVisibleSelected =
    filteredCandidates.length > 0 &&
    filteredCandidates.every((c) => selectedUids.has(c.uid));

  const toggleSelectOne = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredCandidates.forEach((c) => next.delete(c.uid));
      } else {
        filteredCandidates.forEach((c) => next.add(c.uid));
      }
      return next;
    });
  };

  const selectAllRecoverable = () => {
    if (!report) return;
    setSelectedUids(
      new Set(
        report.candidates
          .filter((c) => c.hasRecoverableChanges || c.assignedOrphans.length > 0)
          .map((c) => c.uid)
      )
    );
  };

  const handleDownloadBackupJson = () => {
    exportUsersSnapshotBackupJson(report?.rawUsersSnapshot || [], readers);
  };

  const handleConfirmCommit = async () => {
    if (isCommitting || selectedChangedCandidates.length === 0) return;
    setIsCommitting(true);
    setCommitResult(null);
    setCommitProgress({ done: 0, total: selectedChangedCandidates.length, currentName: '' });
    try {
      const result = await commitSelectedForensicRecovery(
        selectedChangedCandidates,
        (done, total, currentName) => {
          setCommitProgress({ done, total, currentName });
        }
      );
      setCommitResult(result);
      await onCommitComplete(result);
    } catch (err) {
      setCommitResult({
        attemptedCount: selectedChangedCandidates.length,
        succeededCount: 0,
        failedItems: [
          {
            uid: 'system',
            name: 'Hệ thống',
            error: err instanceof Error ? err.message : 'Lỗi không xác định khi ghi dữ liệu',
          },
        ],
        totalMinutesRestored: 0,
        totalDaysRestored: 0,
      });
    } finally {
      setIsCommitting(false);
      setCommitProgress(null);
    }
  };

  if (!isOpen) return null;

  const displayedSummaries =
    liveSummaries.length > 0 ? liveSummaries : report?.sourceSummaries || [];
  const unmatchedBackupRows: BackupImportRecord[] = report?.unmatchedBackupRows || [];
  const totalOrphansBadge =
    (report?.unmatchedOrphanCloudRecords.length ?? 0) + unmatchedBackupRows.length;
  const activeBridgeDaysCount = report?.outageDateRange
    ? expandVietnamDateRange(report.outageDateRange).length
    : 0;
  const bridgedStudentsCount = report
    ? report.candidates.filter((c) => c.isStreakBridged).length
    : 0;

  const getSourceIcon = (id: RecoverySourceSummary['id']) => {
    switch (id) {
      case 'firestore_core':
        return <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'firestore_subcollections':
        return <Layers className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />;
      case 'browser_storage':
        return <HardDrive className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />;
      case 'backup_file':
        return <FileSpreadsheet className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forensic-recovery-title"
    >
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 shrink-0">
          <div className="min-w-0">
            <h3
              id="forensic-recovery-title"
              className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              Bảng Cứu hộ &amp; Đối soát Dữ liệu Đọc sách
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Chỉ quét khi bạn bấm nút · Toàn bộ thao tác lọc, ghép mồ côi, nối cầu và chỉnh tay chạy trên RAM trước khi ghi gom 1 lần
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startScan}
              disabled={isScanning || isCommitting}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{report ? 'Quét lại dữ liệu' : 'Quét dữ liệu ngay'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isCommitting}
              aria-label="Đóng cửa sổ cứu hộ"
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Global Alerts */}
          {scanError && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <span>Lỗi khi quét dữ liệu: {scanError}</span>
            </div>
          )}

          {legacyMigrateResult && (
            <div
              className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs ${
                legacyMigrateResult.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              {legacyMigrateResult.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              )}
              <span>{legacyMigrateResult.message}</span>
            </div>
          )}

          {importNotice && (
            <div
              className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs ${
                importNotice.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              {importNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              )}
              <span>{importNotice.message}</span>
            </div>
          )}

          {commitResult && (
            <div
              className={`px-4 py-3 rounded-xl border text-xs space-y-1.5 ${
                commitResult.failedItems.length === 0
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Đã ghi khôi phục thành công {commitResult.succeededCount}/{commitResult.attemptedCount} tài khoản
                  {commitResult.totalMinutesRestored > 0
                    ? ` (+${commitResult.totalMinutesRestored.toLocaleString('vi-VN')} phút)`
                    : ''}
                  {commitResult.totalDaysRestored > 0
                    ? ` · +${commitResult.totalDaysRestored} ngày lịch sử`
                    : ''}
                  {commitResult.reassignedOrphansCount && commitResult.reassignedOrphansCount > 0
                    ? ` · gắn lại ${commitResult.reassignedOrphansCount} bản ghi mồ côi`
                    : ''}
                  .
                </span>
              </div>
              {commitResult.failedItems.length > 0 && (
                <div className="pl-6 text-[11px] text-red-700 dark:text-red-300 space-y-0.5">
                  <p className="font-semibold">
                    {commitResult.failedItems.length} mục ghi chưa thành công:
                  </p>
                  {commitResult.failedItems.slice(0, 5).map((f) => (
                    <p key={f.uid}>
                      {f.name}: {f.error}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* IDLE STATE (Before Admin explicitly clicks "Quét dữ liệu ngay") */}
          {!report && !isScanning && (
            <div className="space-y-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 bg-slate-50/50 dark:bg-slate-900/40 text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 max-w-xl mx-auto">
                  <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Sẵn sàng quét &amp; đối soát cứu hộ dữ liệu
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Hệ thống không tự động quét khi mở hộp thoại. Khi bạn bấm nút bên dưới, hệ thống sẽ tải 1 lần duy nhất toàn bộ hồ sơ, phiên đọc, nhật ký, tiến độ và bản ghi mồ côi vào RAM để bạn nối cầu chuỗi ngày lỗi app, ghép bản ghi mồ côi, hoặc chỉnh trực tiếp phút &amp; chuỗi trước khi lưu.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={startScan}
                    disabled={isMigratingLegacy}
                    className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Quét dữ liệu ngay</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBackupJson}
                    className="px-4 py-2.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FileJson className="w-4 h-4" />
                    <span>Tải Backup JSON (hiện tại)</span>
                  </button>
                </div>
              </div>

              {/* Legacy Firestore / JSON Backup Migration Card accessible right from idle state */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-white dark:bg-slate-900/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <CloudDownload className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Chuyển dữ liệu lịch sử cũ vào hệ thống lưu trữ mới</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Nếu dữ liệu cũ của học sinh vẫn nằm trên nguồn Cloud Firestore cũ (hoặc trong tệp Backup JSON), bạn có thể kéo toàn bộ sang hệ thống lưu trữ mới chỉ với 1 bấm nút.
                  </p>
                  {isMigratingLegacy && legacyMigrateStatus && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5 pt-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{legacyMigrateStatus}</span>
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleMigrateLegacyFirestore}
                    disabled={isMigratingLegacy}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isMigratingLegacy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="w-3.5 h-3.5" />
                    )}
                    <span>Kéo dữ liệu cũ từ Cloud Firestore</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => directJsonInputRef.current?.click()}
                    disabled={isMigratingLegacy}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Nhập trực tiếp Backup JSON</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SCANNING SKELETON */}
          {isScanning && (
            <div className="space-y-4">
              {displayedSummaries.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900/40">
                  {displayedSummaries.map((src) => (
                    <div key={src.id} className="p-3.5 flex flex-col justify-between gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {getSourceIcon(src.id)}
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {src.label}
                          </span>
                        </div>
                        {src.status === 'scanning' && (
                          <Loader2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-spin shrink-0" />
                        )}
                        {src.status === 'done' && (
                          <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                            {src.scannedCount.toLocaleString('vi-VN')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {src.detailNote}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                  <span>Đang tải snapshot dữ liệu vào RAM và rà soát bản ghi mồ côi...</span>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className="px-4 py-3 flex items-center justify-between gap-4 animate-pulse"
                    >
                      <div className="flex items-center gap-3 w-1/3">
                        <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="space-y-1.5 flex-1">
                          <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                          <div className="h-2.5 bg-slate-100 dark:bg-slate-800/60 rounded w-1/2" />
                        </div>
                      </div>
                      <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-20" />
                      <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-16" />
                      <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-16" />
                      <div className="h-3.5 bg-slate-100 dark:bg-slate-800/60 rounded w-36" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* MAIN WORKBENCH (After scan completes) */}
          {report && !isScanning && (
            <>
              {/* Outage Date-Range Streak Bridge Bar (UTC+7, 100% RAM) */}
              <div className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <CalendarRange className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex flex-wrap items-center gap-2">
                      <span>Nối cầu chuỗi ngày bị đứt do lỗi app (giờ VN UTC+7)</span>
                      {activeBridgeDaysCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                          Đang nối {activeBridgeDaysCount} ngày · Cứu chuỗi cho {bridgedStudentsCount} độc giả
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Chọn khoảng ngày hệ thống gặp sự cố (tối đa 31 ngày). Tính lại 100% trên RAM để bảo toàn chuỗi cho học sinh có đọc trước/sau sự cố.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    <label htmlFor="outage-from" className="text-[11px] text-slate-500">
                      Từ
                    </label>
                    <input
                      id="outage-from"
                      type="date"
                      value={outageFromInput}
                      max={todayIso}
                      onChange={(e) => setOutageFromInput(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <label htmlFor="outage-to" className="text-[11px] text-slate-500">
                      Đến
                    </label>
                    <input
                      id="outage-to"
                      type="date"
                      value={outageToInput}
                      max={todayIso}
                      onChange={(e) => setOutageToInput(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyOutageBridge}
                    disabled={!outageFromInput || !outageToInput || isCommitting}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Áp dụng nối cầu</span>
                  </button>
                  {report.outageDateRange && (
                    <button
                      type="button"
                      onClick={handleClearOutageBridge}
                      disabled={isCommitting}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Xóa nối cầu
                    </button>
                  )}
                </div>
              </div>

              {/* 4 Clean Segmented Tabs + Search Controls */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActiveTab('recoverable')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'recoverable'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Cần khôi phục ({report.recoverableStudentsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('orphans')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'orphans'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Dữ liệu mồ côi ({totalOrphansBadge})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'all'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Toàn bộ độc giả ({report.candidates.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('overview')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'overview'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Tổng quan &amp; Nhập cũ
                  </button>
                </div>

                {(activeTab === 'recoverable' || activeTab === 'all') && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 sm:flex-initial sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Tìm tên, email, CCCD, lớp..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={selectAllRecoverable}
                      disabled={report.recoverableStudentsCount === 0}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      Chọn tất cả có thay đổi
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUids(new Set())}
                      disabled={selectedUids.size === 0}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                )}

                {activeTab === 'orphans' && (
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={orphanSearchQuery}
                      onChange={(e) => setOrphanSearchQuery(e.target.value)}
                      placeholder="Lọc bản ghi mồ côi theo tên, email, sách..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                  </div>
                )}
              </div>

              {/* TAB 1 & TAB 3: RECOVERABLE / ALL READERS WITH INLINE MINUTES & STREAK EDITING */}
              {(activeTab === 'recoverable' || activeTab === 'all') && (
                <>
                  {filteredCandidates.length === 0 ? (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl py-10 px-6 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        {activeTab === 'recoverable'
                          ? 'Hiện chưa có tài khoản nào có thay đổi cần khôi phục'
                          : 'Không tìm thấy độc giả nào khớp với từ khóa tìm kiếm'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                        {activeTab === 'recoverable'
                          ? 'Bạn có thể chọn khoảng ngày lỗi app ở thanh Nối cầu phía trên, ghép bản ghi ở tab Dữ liệu mồ côi, hoặc chuyển sang tab Toàn bộ độc giả để chỉnh trực tiếp phút và chuỗi cho học sinh.'
                          : 'Thử xóa từ khóa tìm kiếm để xem đầy đủ danh sách độc giả.'}
                      </p>
                    </div>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                              <th className="py-2.5 pl-4 pr-2 w-10">
                                <input
                                  type="checkbox"
                                  checked={allVisibleSelected}
                                  onChange={toggleSelectAllVisible}
                                  aria-label="Chọn tất cả dòng đang hiển thị"
                                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                                />
                              </th>
                              <th className="py-2.5 px-3">Độc giả</th>
                              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                                Phút đọc (Cũ → Mới)
                              </th>
                              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                                Chuỗi ngày (Cũ → Mới)
                              </th>
                              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                                Ngày lịch sử
                              </th>
                              <th className="py-2.5 px-3">Nguồn &amp; Trạng thái</th>
                              <th className="py-2.5 pl-2 pr-4 w-10 text-right">Chi tiết</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {filteredCandidates.map((c: ForensicStudentCandidate) => {
                              const isChecked = selectedUids.has(c.uid);
                              const isExpanded = expandedUid === c.uid;
                              const manualEdit = report.manualStudentEdits[c.uid];
                              const minutesInputVal =
                                typeof manualEdit?.totalMinutes === 'number'
                                  ? String(manualEdit.totalMinutes)
                                  : String(c.after.totalMinutes);
                              const streakInputVal =
                                typeof manualEdit?.currentStreak === 'number'
                                  ? String(manualEdit.currentStreak)
                                  : String(c.after.currentStreak);

                              return (
                                <React.Fragment key={c.uid}>
                                  <tr
                                    className={`transition-colors ${
                                      isChecked
                                        ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-900/50'
                                    }`}
                                  >
                                    <td className="py-2.5 pl-4 pr-2 align-middle">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => toggleSelectOne(c.uid)}
                                        aria-label={`Chọn khôi phục cho ${c.name}`}
                                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                                      />
                                    </td>
                                    <td className="py-2.5 px-3 align-middle">
                                      <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                        <span>{c.name}</span>
                                        {c.isManuallyEdited && (
                                          <button
                                            type="button"
                                            onClick={() => handleResetInlineEdit(c.uid)}
                                            title="Hoàn tác chỉnh tay"
                                            className="p-0.5 rounded text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/50 cursor-pointer"
                                          >
                                            <RotateCcw className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                                        {[c.className, c.email, c.cccdNumber]
                                          .filter(Boolean)
                                          .join(' · ') || c.uid}
                                      </div>
                                    </td>

                                    {/* Inline editable Minutes */}
                                    <td className="py-2.5 px-3 text-right align-middle font-mono tabular-nums whitespace-nowrap">
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                                          {c.before.totalMinutes.toLocaleString('vi-VN')}
                                        </span>
                                        <span className="text-slate-400">→</span>
                                        <input
                                          type="number"
                                          min={0}
                                          max={500000}
                                          value={minutesInputVal}
                                          onChange={(e) =>
                                            handleInlineEditChange(
                                              c.uid,
                                              'totalMinutes',
                                              e.target.value
                                            )
                                          }
                                          aria-label={`Chỉnh tổng phút của ${c.name}`}
                                          className={`w-20 px-2 py-1 text-right text-xs font-mono tabular-nums font-semibold rounded-md border focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                            typeof manualEdit?.totalMinutes === 'number'
                                              ? 'border-amber-400 dark:border-amber-600 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                                          }`}
                                        />
                                        <span className="text-[11px] text-slate-500">p</span>
                                      </div>
                                      {c.deltaMinutes !== 0 && (
                                        <div
                                          className={`text-[11px] font-semibold mt-0.5 ${
                                            c.deltaMinutes > 0
                                              ? 'text-emerald-700 dark:text-emerald-400'
                                              : 'text-amber-700 dark:text-amber-400'
                                          }`}
                                        >
                                          {c.deltaMinutes > 0 ? '+' : ''}
                                          {c.deltaMinutes.toLocaleString('vi-VN')}p
                                        </div>
                                      )}
                                    </td>

                                    {/* Inline editable Streak */}
                                    <td className="py-2.5 px-3 text-right align-middle font-mono tabular-nums whitespace-nowrap">
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                                          {c.before.currentStreak}
                                        </span>
                                        <span className="text-slate-400">→</span>
                                        <input
                                          type="number"
                                          min={0}
                                          max={3650}
                                          value={streakInputVal}
                                          onChange={(e) =>
                                            handleInlineEditChange(
                                              c.uid,
                                              'currentStreak',
                                              e.target.value
                                            )
                                          }
                                          aria-label={`Chỉnh chuỗi ngày của ${c.name}`}
                                          className={`w-16 px-2 py-1 text-right text-xs font-mono tabular-nums font-semibold rounded-md border focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                            typeof manualEdit?.currentStreak === 'number'
                                              ? 'border-amber-400 dark:border-amber-600 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                                          }`}
                                        />
                                        <span className="text-[11px] text-slate-500">ng</span>
                                      </div>
                                      {c.deltaStreak !== 0 && (
                                        <div
                                          className={`text-[11px] font-semibold mt-0.5 ${
                                            c.deltaStreak > 0
                                              ? 'text-emerald-700 dark:text-emerald-400'
                                              : 'text-amber-700 dark:text-amber-400'
                                          }`}
                                        >
                                          {c.deltaStreak > 0 ? '+' : ''}
                                          {c.deltaStreak} ngày
                                        </div>
                                      )}
                                    </td>

                                    <td className="py-2.5 px-3 text-right align-middle font-mono tabular-nums whitespace-nowrap">
                                      <div className="text-slate-800 dark:text-slate-200">
                                        {c.after.activeDaysCount} ngày
                                      </div>
                                      {(c.restoredDaysCount > 0 || c.improvedDaysCount > 0) && (
                                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                          {c.restoredDaysCount > 0
                                            ? `+${c.restoredDaysCount} ngày thiếu`
                                            : ''}
                                          {c.restoredDaysCount > 0 && c.improvedDaysCount > 0
                                            ? ' · '
                                            : ''}
                                          {c.improvedDaysCount > 0
                                            ? `tăng ${c.improvedDaysCount} ngày`
                                            : ''}
                                        </div>
                                      )}
                                    </td>

                                    <td className="py-2.5 px-3 align-middle max-w-[230px]">
                                      <div className="flex flex-wrap gap-1 mb-1">
                                        {c.isStreakBridged && (
                                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                                            Nối cầu
                                          </span>
                                        )}
                                        {c.assignedOrphans.length > 0 && (
                                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300">
                                            Ghép {c.assignedOrphans.length} mồ côi
                                          </span>
                                        )}
                                        {c.isManuallyEdited && (
                                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                                            Chỉnh tay
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                        {c.provenanceSources.length > 0
                                          ? c.provenanceSources.slice(0, 2).join(' · ')
                                          : 'Không có chênh lệch'}
                                      </div>
                                    </td>

                                    <td className="py-2.5 pl-2 pr-4 text-right align-middle">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedUid(isExpanded ? null : c.uid)
                                        }
                                        aria-label={`Xem chi tiết của ${c.name}`}
                                        className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                      >
                                        {isExpanded ? (
                                          <ChevronUp className="w-4 h-4" />
                                        ) : (
                                          <ChevronDown className="w-4 h-4" />
                                        )}
                                      </button>
                                    </td>
                                  </tr>

                                  {isExpanded && (
                                    <tr className="bg-slate-50/80 dark:bg-slate-900/70">
                                      <td colSpan={7} className="px-6 py-3.5 text-xs space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                                            <span>
                                              Mã hồ sơ:{' '}
                                              <strong className="font-mono text-slate-800 dark:text-slate-200">
                                                {c.uid}
                                              </strong>
                                            </span>
                                            <span>
                                              Trang đọc:{' '}
                                              <strong className="font-mono">
                                                {c.before.totalPages} → {c.after.totalPages}
                                              </strong>
                                            </span>
                                            {c.after.lastReadDate && (
                                              <span>
                                                Đọc gần nhất:{' '}
                                                <strong className="font-mono">
                                                  {formatIsoToVnDate(c.after.lastReadDate)}
                                                </strong>
                                              </span>
                                            )}
                                            {c.manualStreakBase && (
                                              <span className="text-emerald-700 dark:text-emerald-400">
                                                Mốc bảo toàn chuỗi: {c.manualStreakBase.streak} ngày (từ{' '}
                                                {formatIsoToVnDate(c.manualStreakBase.baseDate)})
                                              </span>
                                            )}
                                          </div>

                                          {/* Inline Note input */}
                                          <div className="flex items-center gap-1.5 w-full sm:w-72">
                                            <Edit3 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <input
                                              type="text"
                                              value={manualEdit?.note || ''}
                                              onChange={(e) =>
                                                handleInlineEditChange(
                                                  c.uid,
                                                  'note',
                                                  e.target.value
                                                )
                                              }
                                              placeholder="Ghi chú lý do điều chỉnh..."
                                              className="w-full px-2.5 py-1 text-[11px] rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                                            />
                                          </div>
                                        </div>

                                        {/* Assigned Orphan Records for this student */}
                                        {c.assignedOrphans.length > 0 && (
                                          <div className="border border-sky-200 dark:border-sky-900 rounded-lg p-2.5 bg-sky-50/50 dark:bg-sky-950/20 space-y-1.5">
                                            <div className="text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                                              Bản ghi mồ côi đã ghép cho học sinh này ({c.assignedOrphans.length}):
                                            </div>
                                            <div className="space-y-1">
                                              {c.assignedOrphans.map((o) => (
                                                <div
                                                  key={o.key}
                                                  className="flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded border border-sky-100 dark:border-sky-900/60"
                                                >
                                                  <div className="truncate text-slate-700 dark:text-slate-300">
                                                    <span className="font-semibold text-sky-700 dark:text-sky-400">
                                                      [{ORPHAN_COLLECTION_LABELS[o.collection]}]
                                                    </span>{' '}
                                                    {o.rawName || o.rawEmail || o.id} ·{' '}
                                                    <span className="font-mono">{o.totalMinutes}p</span>
                                                    {o.bookHint ? ` · ${o.bookHint}` : ''}
                                                  </div>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleAssignOrphanCloudRecord(o.key, '')
                                                    }
                                                    className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline shrink-0 cursor-pointer"
                                                  >
                                                    <Unlink2 className="w-3 h-3" />
                                                    <span>Gỡ ghép</span>
                                                  </button>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}

                                        {/* Day-by-day diff table */}
                                        {c.restoredDaysDetail.length > 0 ? (
                                          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-slate-950">
                                            <table className="w-full text-left border-collapse text-[11px]">
                                              <thead>
                                                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                                                  <th className="py-1.5 px-3">Ngày (UTC+7)</th>
                                                  <th className="py-1.5 px-3 text-right">Phút cũ</th>
                                                  <th className="py-1.5 px-3 text-right">Phút mới</th>
                                                  <th className="py-1.5 px-3 text-right">Bổ sung</th>
                                                  <th className="py-1.5 px-3">Nguồn truy xuất</th>
                                                </tr>
                                              </thead>
                                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                                {c.restoredDaysDetail.map((d) => (
                                                  <tr key={d.dateIso}>
                                                    <td className="py-1.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                                      {formatIsoToVnDate(d.dateIso)} ({d.dateIso})
                                                    </td>
                                                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-500">
                                                      {d.beforeMinutes}p
                                                    </td>
                                                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                                      {d.afterMinutes}p
                                                    </td>
                                                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                                                      +{d.deltaMinutes}p
                                                    </td>
                                                    <td className="py-1.5 px-3 text-slate-600 dark:text-slate-400">
                                                      {d.sources.join(' · ')}
                                                    </td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        ) : (
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Không có thay đổi chi tiết theo từng ngày riêng lẻ (thay đổi đến từ nối cầu chuỗi, chỉnh tay hoặc tổng phút).
                                          </p>
                                        )}
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* TAB 2: ORPHAN CLOUD RECORDS & UNMATCHED BACKUP ROWS */}
              {activeTab === 'orphans' && (
                <div className="space-y-4">
                  {/* Already-assigned orphans strip (undoable on RAM) */}
                  {assignedOrphanPairs.length > 0 && (
                    <div className="border border-emerald-200 dark:border-emerald-900 rounded-xl p-3.5 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                      <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5" />
                        <span>
                          Đã ghép thử trên RAM ({assignedOrphanPairs.length} bản ghi — sẽ chuyển chủ sở hữu khi bạn bấm Ghi xác nhận):
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {assignedOrphanPairs.map(({ orphan, student }) => (
                          <div
                            key={orphan.key}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-emerald-200/70 dark:border-emerald-900/60 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                [{ORPHAN_COLLECTION_LABELS[orphan.collection]}]{' '}
                                {orphan.rawName || orphan.rawEmail || orphan.id} ({orphan.totalMinutes}p)
                              </div>
                              <div className="text-emerald-700 dark:text-emerald-400 truncate">
                                → Gắn vào: <strong>{student.name}</strong>
                                {student.className ? ` (${student.className})` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAssignOrphanCloudRecord(orphan.key, '')}
                              className="px-2 py-1 rounded text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 cursor-pointer"
                            >
                              Hoàn tác
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Unmatched Cloud Orphan Records */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Bản ghi Cloud mồ côi chưa tự khớp tài khoản ({filteredUnmatchedOrphans.length})
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Hồ sơ phụ không bị xóa vĩnh viễn (chỉ đánh dấu đã gộp)
                      </span>
                    </div>

                    {filteredUnmatchedOrphans.length === 0 ? (
                      <div className="py-10 px-6 text-center space-y-1.5">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          Không còn bản ghi Cloud mồ côi nào chưa khớp
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Tất cả phiên đọc, nhật ký và hồ sơ tìm thấy đều đã khớp với danh sách độc giả hiện tại.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50/60 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                              <th className="py-2.5 px-4">Loại bản ghi</th>
                              <th className="py-2.5 px-3">Thông tin nhận diện còn sót</th>
                              <th className="py-2.5 px-3 text-right">Phút</th>
                              <th className="py-2.5 px-3">Ngày hoạt động</th>
                              <th className="py-2.5 px-4">Ghép cho học sinh</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {filteredUnmatchedOrphans.map((orphan) => (
                              <tr
                                key={orphan.key}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-900/50 transition-colors"
                              >
                                <td className="py-2.5 px-4 whitespace-nowrap align-middle">
                                  <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                    {ORPHAN_COLLECTION_LABELS[orphan.collection]}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 align-middle">
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    {orphan.rawName || orphan.rawEmail || orphan.rawUid || orphan.id}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[280px]">
                                    {[
                                      orphan.rawEmail,
                                      orphan.rawCccd ? `CCCD ${orphan.rawCccd}` : '',
                                      orphan.bookHint,
                                      orphan.rawUid ? `ID: ${orphan.rawUid}` : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold align-middle">
                                  {orphan.totalMinutes.toLocaleString('vi-VN')}p
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 align-middle">
                                  {orphan.activeDates.length > 0
                                    ? `${orphan.activeDates.length} ngày (${formatIsoToVnDate(
                                        orphan.activeDates[orphan.activeDates.length - 1]
                                      )})`
                                    : orphan.lastReadDate
                                    ? formatIsoToVnDate(orphan.lastReadDate)
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-4 align-middle">
                                  <select
                                    defaultValue=""
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        handleAssignOrphanCloudRecord(orphan.key, e.target.value);
                                      }
                                    }}
                                    className="w-full max-w-xs px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                                  >
                                    <option value="">Chọn học sinh để ghép trên RAM...</option>
                                    {report.candidates.map((c) => (
                                      <option key={c.uid} value={c.uid}>
                                        {c.name}
                                        {c.className ? ` (${c.className})` : ''}
                                        {c.email ? ` — ${c.email}` : ''}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Unmatched Backup File Rows (if any uploaded) */}
                  {unmatchedBackupRows.length > 0 && (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Dòng từ tệp sao lưu CSV/Excel/JSON chưa khớp ({unmatchedBackupRows.length})
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50/60 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                              <th className="py-2.5 px-4">Thông tin trong tệp</th>
                              <th className="py-2.5 px-3 text-right">Phút</th>
                              <th className="py-2.5 px-3 text-right">Chuỗi</th>
                              <th className="py-2.5 px-4">Gán cho học sinh</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {unmatchedBackupRows.map((row) => (
                              <tr
                                key={row.id}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-900/50"
                              >
                                <td className="py-2.5 px-4">
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    {row.rawName}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {[row.rawEmail, row.rawCccd, row.rawClassName, row.fileName]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                                  {row.totalMinutes.toLocaleString('vi-VN')}p
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {row.streak} ngày
                                </td>
                                <td className="py-2.5 px-4">
                                  <select
                                    defaultValue=""
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        handleAssignUnmatchedBackupRow(row.id, e.target.value);
                                      }
                                    }}
                                    className="w-full max-w-xs px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                                  >
                                    <option value="">Chọn học sinh để gộp số liệu...</option>
                                    {report.candidates.map((c) => (
                                      <option key={c.uid} value={c.uid}>
                                        {c.name}
                                        {c.className ? ` (${c.className})` : ''}
                                        {c.email ? ` — ${c.email}` : ''}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: OVERVIEW, BACKUP DIFF UPLOAD & LEGACY FIRESTORE/JSON MIGRATION */}
              {activeTab === 'overview' && (
                <div className="space-y-4">
                  {/* 4-Source Scan Summary Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900/40">
                    {displayedSummaries.map((src) => (
                      <div key={src.id} className="p-3.5 flex flex-col justify-between gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {getSourceIcon(src.id)}
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {src.label}
                            </span>
                          </div>
                          {src.status === 'done' && (
                            <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                              {src.scannedCount.toLocaleString('vi-VN')}
                            </span>
                          )}
                          {src.status === 'error' && (
                            <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {src.detailNote}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Backup File Dropzone for RAM Diffing */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(true);
                    }}
                    onDragLeave={() => setIsDraggingFile(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(false);
                      if (e.dataTransfer.files?.length) {
                        handleFilesSelected(e.dataTransfer.files);
                      }
                    }}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4 rounded-xl border border-dashed transition-colors ${
                      isDraggingFile
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Upload className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Nạp tệp sao lưu (JSON, CSV, Excel .xlsx/.xls) để đối chiếu trên RAM
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Hệ thống tự nhận diện Họ tên, Email, CCCD, Tổng phút, Chuỗi ngày để so sánh trước khi ghi.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isImportingFile || isCommitting}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isImportingFile ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FolderSearch className="w-3.5 h-3.5" />
                      )}
                      <span>Chọn tệp đối chiếu</span>
                    </button>
                  </div>

                  {/* Legacy Data Import into Main Storage */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-white dark:bg-slate-900/50 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <CloudDownload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Chuyển dữ liệu lịch sử vào hệ thống lưu trữ mới</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Dùng khi bạn muốn kéo toàn bộ dữ liệu đọc sách cũ đang nằm trên Cloud Firestore (sau khi hạn mức miễn phí của Google đặt lại vào khoảng 14:00–15:00 giờ VN) hoặc khôi phục từ một tệp Backup JSON đã tải xuống trước đó.
                    </p>
                    {isMigratingLegacy && legacyMigrateStatus && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{legacyMigrateStatus}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={handleMigrateLegacyFirestore}
                        disabled={isMigratingLegacy || isCommitting}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isMigratingLegacy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CloudDownload className="w-3.5 h-3.5" />
                        )}
                        <span>Kéo dữ liệu cũ từ Cloud Firestore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => directJsonInputRef.current?.click()}
                        disabled={isMigratingLegacy || isCommitting}
                        className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        <span>Nhập trực tiếp tệp Backup JSON</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Hidden File Inputs */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".json,.csv,.xlsx,.xls,application/json,text/csv"
            onChange={(e) => {
              if (e.target.files?.length) handleFilesSelected(e.target.files);
            }}
            className="hidden"
          />
          <input
            ref={directJsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              handleDirectJsonImport(e.target.files?.[0]);
            }}
            className="hidden"
          />
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            {commitProgress ? (
              <span className="inline-flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  Đang ghi {commitProgress.done}/{commitProgress.total}: {commitProgress.currentName}
                </span>
              </span>
            ) : report ? (
              <>
                <span>
                  Sẽ ghi:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {selectedSummary.count}
                  </strong>{' '}
                  tài khoản có thay đổi
                </span>
                {selectedSummary.mins > 0 && (
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                    +{selectedSummary.mins.toLocaleString('vi-VN')} phút
                  </span>
                )}
                {selectedSummary.days > 0 && (
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    +{selectedSummary.days} ngày
                  </span>
                )}
                {selectedSummary.orphans > 0 && (
                  <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                    +{selectedSummary.orphans} mồ côi
                  </span>
                )}
                {selectedSummary.bridged > 0 && (
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    nối cầu {selectedSummary.bridged} chuỗi
                  </span>
                )}
              </>
            ) : (
              <span>Chưa quét dữ liệu · 0 lượt đọc hệ thống</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {report && (
              <button
                type="button"
                onClick={() => exportForensicDiffCsv(report.candidates)}
                disabled={isScanning || isCommitting}
                className="px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Xuất CSV đối chiếu</span>
              </button>
            )}

            {/* Constraint 3: Backup JSON download button right next to Confirm Commit */}
            <button
              type="button"
              onClick={handleDownloadBackupJson}
              disabled={isCommitting}
              className="px-3 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FileJson className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Tải Backup JSON (users)</span>
            </button>

            <button
              type="button"
              onClick={handleConfirmCommit}
              disabled={
                !report ||
                isScanning ||
                isCommitting ||
                selectedChangedCandidates.length === 0
              }
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {isCommitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                Ghi {selectedChangedCandidates.length} tài khoản có thay đổi
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
