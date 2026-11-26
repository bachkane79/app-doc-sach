import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ReadingStats } from '../types';
import {
  commitStudentDeviceRescue,
  MAX_SAFE_MINUTES_PER_DAY,
  scanStudentDeviceForRescue,
  StudentDeviceRescuePreview,
  StudentRescueIdentity,
} from '../utils/studentDeviceRescue';

interface StudentDeviceRescueCardProps {
  uid: string;
  userName?: string;
  userEmail?: string;
  userCccd?: string;
  onRescueApplied?: (updatedStats: ReadingStats) => void;
}

function formatIsoDateVn(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || '—';
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

export const StudentDeviceRescueCard: React.FC<StudentDeviceRescueCardProps> = ({
  uid,
  userName,
  userEmail,
  userCccd,
  onRescueApplied,
}) => {
  const [status, setStatus] = useState<'idle' | 'scanning' | 'preview' | 'committing' | 'done' | 'error'>('idle');
  const [preview, setPreview] = useState<StudentDeviceRescuePreview | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);
  const [showDayDetails, setShowDayDetails] = useState<boolean>(false);

  const cleanUid = String(uid || '').trim();
  const isGuest =
    !cleanUid ||
    cleanUid === 'guest' ||
    cleanUid === 'current-active-user' ||
    cleanUid === 'fallback';

  if (isGuest) {
    return null;
  }

  const identity: StudentRescueIdentity = {
    canonicalUid: cleanUid,
    uid: cleanUid,
    name: userName,
    email: userEmail,
    cccdNumber: userCccd,
  };

  const handleScanDevice = async () => {
    setStatus('scanning');
    setErrorMessage(null);
    setSuccessNote(null);
    setShowDayDetails(false);
    try {
      const result = await scanStudentDeviceForRescue(identity);
      setPreview(result);
      setStatus('preview');
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Không thể kiểm tra bộ nhớ trên thiết bị này. Vui lòng thử lại.'
      );
      setStatus('error');
    }
  };

  const handleCommitRescue = async () => {
    if (!preview || !preview.hasRecoverableData) return;
    setStatus('committing');
    setErrorMessage(null);
    const res = await commitStudentDeviceRescue(identity, preview);
    if (!res.ok) {
      setErrorMessage(res.errorMessage || 'Đồng bộ thất bại. Vui lòng thử lại sau ít giây.');
      setStatus('error');
      return;
    }

    if (res.updatedStats && onRescueApplied) {
      onRescueApplied(res.updatedStats);
    }

    setSuccessNote(
      `Đã đồng bộ bổ sung +${res.addedMinutes} phút (${res.addedDaysCount} ngày đọc) lên tài khoản Cloud. Chuỗi hiện tại: ${res.newStreak} ngày.`
    );
    setStatus('done');
  };

  const handleReset = () => {
    setStatus('idle');
    setPreview(null);
    setErrorMessage(null);
    setSuccessNote(null);
    setShowDayDetails(false);
  };

  return (
    <section
      aria-label="Tự khôi phục dữ liệu từ thiết bị này"
      className="rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
    >
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-[#1B4332] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
              Tự khôi phục dữ liệu từ máy này
            </h2>
            <p className="text-xs text-stone-600 dark:text-slate-400 leading-relaxed">
              Nếu bạn bị thiếu phút đọc hoặc đứt chuỗi do lỗi mạng trước đây, bấm kiểm tra để tìm lịch sử còn lưu trên thiết bị này và đẩy bù an toàn lên Cloud.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status === 'idle' || status === 'done' || status === 'error' ? (
            <button
              type="button"
              onClick={handleScanDevice}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {status === 'done' ? 'Kiểm tra lại thiết bị' : 'Kiểm tra dữ liệu trên máy này'}
              </span>
            </button>
          ) : status === 'scanning' ? (
            <button
              type="button"
              disabled
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-not-allowed"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Đang đối chiếu...</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleReset}
              disabled={status === 'committing'}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              <span>Đóng</span>
            </button>
          )}
        </div>
      </div>

      {/* Success Banner */}
      {status === 'done' && successNote && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-xs text-emerald-900 dark:text-emerald-200 font-medium leading-relaxed">
            {successNote}
          </div>
        </div>
      )}

      {/* Error Banner */}
      {status === 'error' && errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs text-rose-900 dark:text-rose-200 font-medium leading-relaxed">
            {errorMessage}
          </div>
        </div>
      )}

      {/* Preview Panel */}
      {(status === 'preview' || status === 'committing') && preview && (
        <div className="pt-3 border-t border-stone-200/80 dark:border-slate-800 space-y-3.5">
          {/* Two-column comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Cloud current */}
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-900/70 border border-stone-200/80 dark:border-slate-800 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                Hiện có trên Cloud
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400">Tổng phút</div>
                  <div className="text-lg font-extrabold text-stone-900 dark:text-white tabular-nums">
                    {preview.cloud.totalMinutes}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400">Số ngày đọc</div>
                  <div className="text-lg font-extrabold text-stone-900 dark:text-white tabular-nums">
                    {preview.cloud.activeDaysCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400">Chuỗi ngày</div>
                  <div className="text-lg font-extrabold text-stone-900 dark:text-white tabular-nums">
                    {preview.cloud.currentStreak}
                  </div>
                </div>
              </div>
            </div>

            {/* After merge */}
            <div
              className={`p-3.5 rounded-xl border space-y-2.5 ${
                preview.hasRecoverableData
                  ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
                  : 'bg-stone-50 dark:bg-slate-900/70 border-stone-200/80 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332] dark:text-emerald-400">
                  Sau khi gộp từ máy này
                </span>
                {preview.hasRecoverableData && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    +{preview.deltaMinutes} phút
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400">Tổng phút</div>
                  <div className="text-lg font-extrabold text-[#1B4332] dark:text-emerald-400 tabular-nums">
                    {preview.merged.totalMinutes}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400">Số ngày đọc</div>
                  <div className="text-lg font-extrabold text-[#1B4332] dark:text-emerald-400 tabular-nums">
                    {preview.merged.activeDaysCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400">Chuỗi dự kiến</div>
                  <div className="text-lg font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
                    {preview.merged.currentStreak}
                    {preview.deltaStreak > 0 && (
                      <span className="ml-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        (+{preview.deltaStreak})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Safety Notices */}
          {(preview.isSharedDevice || preview.cappedDays.length > 0 || preview.ignoredFutureOrInvalidDaysCount > 0) && (
            <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-800/60 space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
              {preview.isSharedDevice && (
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Phát hiện thiết bị từng đăng nhập {preview.distinctLocalAccountsCount} tài khoản khác nhau — chỉ lấy dữ liệu khớp đúng tài khoản của bạn
                    {preview.skippedAnonymousKeysCount > 0
                      ? ` và đã bỏ qua ${preview.skippedAnonymousKeysCount} khóa vô danh để tránh nhận nhầm dữ liệu của bạn khác.`
                      : '.'}
                  </span>
                </div>
              )}
              {preview.cappedDays.length > 0 && (
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Đã tự động giới hạn tối đa {MAX_SAFE_MINUTES_PER_DAY} phút/ngày cho{' '}
                    <strong className="tabular-nums">{preview.cappedDays.length}</strong> ngày có số liệu cục bộ vượt ngưỡng hợp lý.
                  </span>
                </div>
              )}
              {preview.ignoredFutureOrInvalidDaysCount > 0 && (
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Đã bỏ qua <strong className="tabular-nums">{preview.ignoredFutureOrInvalidDaysCount}</strong> mốc ngày không hợp lệ hoặc nằm ở tương lai.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Expandable list of rescued days */}
          {preview.addedOrIncreasedDays.length > 0 && (
            <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDayDetails((v) => !v)}
                className="w-full px-3.5 py-2.5 bg-stone-50/80 dark:bg-slate-900/60 flex items-center justify-between text-xs font-semibold text-stone-700 dark:text-slate-300 cursor-pointer"
              >
                <span>
                  Chi tiết {preview.addedOrIncreasedDays.length} ngày có thêm dữ liệu trên máy này
                </span>
                {showDayDetails ? (
                  <ChevronUp className="w-4 h-4 text-stone-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-stone-500" />
                )}
              </button>
              {showDayDetails && (
                <div className="divide-y divide-stone-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                  {preview.addedOrIncreasedDays.map((item) => (
                    <div
                      key={item.dateKey}
                      className="px-3.5 py-2 flex items-center justify-between text-xs bg-white dark:bg-[#0F172A]"
                    >
                      <span className="font-semibold text-stone-800 dark:text-slate-200 tabular-nums">
                        {formatIsoDateVn(item.dateKey)}
                      </span>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-stone-500 dark:text-slate-400">
                          Cloud: {item.cloudMinutes}p
                        </span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          Sau gộp: {item.mergedMinutes}p (+{item.deltaMinutes}p)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Action bar */}
          {preview.hasRecoverableData ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Chỉ gộp phần tăng thêm — tuyệt đối không ghi đè làm giảm số liệu Cloud.</span>
              </div>
              <button
                type="button"
                onClick={handleCommitRescue}
                disabled={status === 'committing'}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {status === 'committing' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang đồng bộ lên Cloud...</span>
                  </>
                ) : (
                  <>
                    <CloudUpload className="w-4 h-4" />
                    <span>Đồng bộ bổ sung lên Cloud</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-2 text-xs font-medium text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>
                Dữ liệu trên Cloud đã đầy đủ bằng hoặc cao hơn bộ nhớ trên máy này — không cần đồng bộ thêm.
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default StudentDeviceRescueCard;
