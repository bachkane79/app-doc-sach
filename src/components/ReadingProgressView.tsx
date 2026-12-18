import React, { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  BarChart3,
  TrendingUp,
  Clock,
  Flame,
  BookOpen,
  Calendar,
  CheckCircle2,
  Award,
  Camera,
  Sparkles,
  FileText,
  UserCheck,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { Book, JournalEntry, PaperReadingSession, ReadingStats } from '../types';
import {
  aggregateUserReadingAnalytics,
  DailyReadingPoint,
  WeeklyReadingPoint,
  ReaderAnalyticsProfile,
} from '../utils/readingAnalytics';
import { StudentDeviceRescueCard } from './StudentDeviceRescueCard';

// ============================================================================
// ERROR BOUNDARY RIÊNG CHO BIỂU ĐỒ ĐỌC SÁCH (CHỐNG TRẮNG MÀN HÌNH / CRASH)
// ============================================================================
interface ChartBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
}

interface ChartBoundaryState {
  hasError: boolean;
}

export class ReadingChartErrorBoundary extends React.Component<
  ChartBoundaryProps,
  ChartBoundaryState
> {
  constructor(props: ChartBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ChartBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: any) {
    console.warn('[ReadingChartErrorBoundary] Đã bắt lỗi render biểu đồ an toàn:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 text-center space-y-2">
          <AlertCircle className="w-6 h-6 text-amber-600 mx-auto" />
          <p className="text-xs font-bold text-stone-800 dark:text-slate-200">
            {this.props.fallbackTitle || 'Đang đồng bộ biểu đồ tiến trình đọc'}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-slate-400">
            Dữ liệu thống kê vẫn được bảo toàn. Bấm nút bên dưới để tải lại khung biểu đồ.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Tải lại biểu đồ</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// REUSABLE INTERACTIVE READING CHART (DÙNG CHUNG CHO CẢ USER & ADMIN)
// ============================================================================
interface InteractiveReadingChartProps {
  dailySeries: DailyReadingPoint[];
  weeklySeries: WeeklyReadingPoint[];
  title?: string;
  subtitle?: string;
  defaultPeriod?: '7days' | '4weeks';
  defaultChartType?: 'bar' | 'line';
  showSessionsMetric?: boolean;
}

export const InteractiveReadingChart: React.FC<InteractiveReadingChartProps> = ({
  dailySeries = [],
  weeklySeries = [],
  title = 'Biểu đồ Thời gian đọc & Số lượt đọc',
  subtitle = 'Dữ liệu chuẩn hóa theo mốc thời gian thực (tự động điền 0 cho các ngày chưa có phiên đọc)',
  defaultPeriod = '7days',
  defaultChartType = 'bar',
  showSessionsMetric = true,
}) => {
  const [period, setPeriod] = useState<'7days' | '4weeks'>(defaultPeriod);
  const [chartType, setChartType] = useState<'bar' | 'line'>(defaultChartType);

  const safeData = useMemo(() => {
    const raw = period === '7days' ? dailySeries : weeklySeries;
    if (!Array.isArray(raw) || raw.length === 0) {
      return [];
    }
    return raw.map((item) => ({
      name: item?.label || '',
      fullDate: (item as DailyReadingPoint)?.fullDateLabel || (item as WeeklyReadingPoint)?.dateRangeLabel || '',
      minutes: Math.max(0, Number(item?.minutes) || 0),
      sessions: Math.max(0, Number(item?.sessions) || 0),
      pages: Math.max(0, Number(item?.pages) || 0),
      booksCount: Math.max(0, Number(item?.booksCount) || 0),
    }));
  }, [period, dailySeries, weeklySeries]);

  const weeklyPeriodLabel = `${Array.isArray(weeklySeries) && weeklySeries.length > 0 ? weeklySeries.length : 4} tuần`;

  const periodTotalMinutes = useMemo(
    () => safeData.reduce((acc, cur) => acc + cur.minutes, 0),
    [safeData]
  );
  const periodTotalSessions = useMemo(
    () => safeData.reduce((acc, cur) => acc + cur.sessions, 0),
    [safeData]
  );

  return (
    <ReadingChartErrorBoundary fallbackTitle={title}>
      <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-xs space-y-4 w-full overflow-hidden">
        {/* Header & Filter Controls */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <BarChart3 className="w-5 h-5 text-[#1B4332] dark:text-emerald-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                {title}
              </h3>
            </div>
            <p className="text-xs text-stone-500 dark:text-slate-400 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {/* Toggle Buttons: 7 Ngày / 4 Tuần & Cột / Đường */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex p-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setPeriod('7days')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  period === '7days'
                    ? 'bg-[#1B4332] text-white shadow-xs'
                    : 'text-stone-600 dark:text-slate-300 hover:text-stone-900'
                }`}
              >
                Theo Ngày (7 ngày)
              </button>
              <button
                type="button"
                onClick={() => setPeriod('4weeks')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  period === '4weeks'
                    ? 'bg-[#1B4332] text-white shadow-xs'
                    : 'text-stone-600 dark:text-slate-300 hover:text-stone-900'
                }`}
              >
                Theo Tuần ({weeklyPeriodLabel})
              </button>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  chartType === 'bar'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-stone-600 dark:text-slate-300'
                }`}
                title="Biểu đồ Cột (Bar Chart)"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Cột</span>
              </button>
              <button
                type="button"
                onClick={() => setChartType('line')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  chartType === 'line'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-stone-600 dark:text-slate-300'
                }`}
                title="Biểu đồ Đường (Line Chart)"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Đường</span>
              </button>
            </div>
          </div>
        </div>

        {/* Quick Period Summary Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
          <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/50 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-stone-600 dark:text-slate-300">
              Tổng phút ({period === '7days' ? '7 ngày' : weeklyPeriodLabel}):
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-[#1B4332] dark:text-emerald-300 tabular-nums">
              {periodTotalMinutes} phút
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-stone-600 dark:text-slate-300">
              Số lượt đọc ({period === '7days' ? '7 ngày' : weeklyPeriodLabel}):
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">
              {periodTotalSessions} lượt
            </span>
          </div>
          <div className="col-span-2 sm:col-span-1 p-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/70 dark:border-slate-700 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-stone-600 dark:text-slate-300">
              Trung bình mỗi {period === '7days' ? 'ngày' : 'tuần'}:
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-stone-800 dark:text-slate-200 tabular-nums">
              {safeData.length > 0 ? Math.round(periodTotalMinutes / safeData.length) : 0} phút
            </span>
          </div>
        </div>

        {/* Responsive Recharts Container (Co giãn 100% trên màn hình điện thoại) */}
        <div className="w-full h-64 sm:h-72 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'bar' ? (
              <BarChart
                data={safeData}
                margin={{ top: 10, right: 12, left: -16, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                {showSessionsMetric && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#d97706' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                )}
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #d1fae5',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '12px',
                    fontWeight: 600,
                    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                  }}
                  formatter={(value: any, name: any) => {
                    if (name === 'Thời gian đọc (phút)') return [`${value} phút`, name];
                    if (name === 'Số lượt đọc') return [`${value} lượt`, name];
                    return [value, name];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  yAxisId="left"
                  dataKey="minutes"
                  name="Thời gian đọc (phút)"
                  fill="#1B4332"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                />
                {showSessionsMetric && (
                  <Bar
                    yAxisId="right"
                    dataKey="sessions"
                    name="Số lượt đọc"
                    fill="#D97706"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                  />
                )}
              </BarChart>
            ) : (
              <LineChart
                data={safeData}
                margin={{ top: 10, right: 12, left: -16, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                {showSessionsMetric && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#d97706' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                )}
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #d1fae5',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '12px',
                    fontWeight: 600,
                    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="minutes"
                  name="Thời gian đọc (phút)"
                  stroke="#1B4332"
                  strokeWidth={3}
                  dot={{ r: 4, fill: '#1B4332' }}
                  activeDot={{ r: 6 }}
                />
                {showSessionsMetric && (
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="sessions"
                    name="Số lượt đọc"
                    stroke="#D97706"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#D97706' }}
                  />
                )}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>

        {/* Mobile-friendly Compact Table Breakdown below Chart */}
        <div className="pt-2 border-t border-stone-100 dark:border-slate-800 overflow-x-auto">
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 min-w-[280px]">
            {safeData.map((pt, idx) => (
              <div
                key={idx}
                className={`p-2 rounded-xl border text-center transition-colors ${
                  pt.minutes > 0
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
                    : 'bg-stone-50/70 dark:bg-slate-900/50 border-stone-200/60 dark:border-slate-800'
                }`}
              >
                <div className="text-[10px] font-bold text-stone-500 dark:text-slate-400 truncate">
                  {pt.name}
                </div>
                <div
                  className={`text-xs font-extrabold mt-0.5 tabular-nums ${
                    pt.minutes > 0
                      ? 'text-[#1B4332] dark:text-emerald-300'
                      : 'text-stone-400 dark:text-slate-500'
                  }`}
                >
                  {pt.minutes}p
                </div>
                <div className="text-[9px] text-stone-500 dark:text-slate-400 tabular-nums">
                  {pt.sessions} lượt
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ReadingChartErrorBoundary>
  );
};

// ============================================================================
// GIAO DIỆN "TIẾN TRÌNH CỦA TÔI" CHO ĐỘC GIẢ (USER DASHBOARD)
// ============================================================================
interface ReadingProgressViewProps {
  uid: string;
  userName: string;
  userEmail: string;
  userCccd?: string;
  journalEntries: JournalEntry[];
  paperSessions: PaperReadingSession[];
  readingStats: ReadingStats;
  books: Book[];
  onOpenCameraReading?: () => void;
  onOpenJournalTab?: () => void;
  onSelectBook?: (book: Book) => void;
  onDeviceRescueApplied?: (updatedStats: ReadingStats) => void;
}

export const ReadingProgressView: React.FC<ReadingProgressViewProps> = ({
  uid,
  userName,
  userEmail,
  userCccd,
  journalEntries = [],
  paperSessions = [],
  readingStats,
  books = [],
  onOpenCameraReading,
  onOpenJournalTab,
  onDeviceRescueApplied,
}) => {
  const analytics: ReaderAnalyticsProfile = useMemo(() => {
    try {
      return aggregateUserReadingAnalytics({
        uid: uid || 'current-active-user',
        name: userName || 'Độc giả READ+',
        email: userEmail || '',
        journalEntries,
        paperSessions,
        readingStats,
        books,
      });
    } catch (err) {
      console.warn('[ReadingProgressView] Lỗi tính toán tiến trình đọc:', err);
      return aggregateUserReadingAnalytics({
        uid: 'fallback',
        name: userName || 'Độc giả READ+',
        email: userEmail || '',
      });
    }
  }, [uid, userName, userEmail, journalEntries, paperSessions, readingStats, books]);

  return (
    <ReadingChartErrorBoundary fallbackTitle="Tiến trình đọc của tôi">
      <div className="max-w-6xl mx-auto space-y-6 pb-28 md:pb-14">
        {/* Hero Banner */}
        <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-[#143d29] via-[#1B4332] to-[#2D6A4F] text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-emerald-200 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>BẢNG THEO DÕI TIẾN TRÌNH ĐỌC CÁ NHÂN</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-serif font-bold">
              Tiến trình đọc của {analytics.name}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
              Thống kê thời gian thực từ các phiên đọc sách điện tử, Camera đọc sách giấy thư viện và Nhật ký thu hoạch sau đọc của bạn.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenCameraReading && (
              <button
                type="button"
                onClick={onOpenCameraReading}
                className="px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Bật Camera Đọc Sách Giấy</span>
              </button>
            )}
            {onOpenJournalTab && (
              <button
                type="button"
                onClick={onOpenJournalTab}
                className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs inline-flex items-center gap-1.5 border border-white/25 transition-all cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Ghi Nhật ký đọc</span>
              </button>
            )}
          </div>
        </div>

        {/* 3 Thẻ chỉ số tóm tắt bắt buộc: Tổng số phút đã đọc, Chuỗi ngày đọc liên tiếp (Streak), Sách & Phiên đọc */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Card 1: Tổng số phút đã đọc */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-xs flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                Tổng số phút đã đọc
              </span>
              <div className="text-2xl sm:text-3xl font-extrabold text-[#1B4332] dark:text-emerald-400 tabular-nums">
                {analytics.totalMinutesRead}{' '}
                <span className="text-sm font-bold text-stone-500">phút</span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Đã hoàn thành <strong>{analytics.totalSessions}</strong> lượt đọc (~{analytics.totalPagesRead} trang)
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </div>

          {/* Card 2: Chuỗi ngày đọc liên tiếp (Streak) */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-xs flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                Chuỗi ngày đọc liên tiếp (Streak)
              </span>
              <div className="text-2xl sm:text-3xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {analytics.currentStreak}{' '}
                <span className="text-sm font-bold text-stone-500">ngày</span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Hoạt động gần nhất: <strong>{analytics.lastActiveDate}</strong>
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" />
            </div>
          </div>

          {/* Card 3: Tổng số sách & Bài xác minh sau đọc */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-xs flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                Sách đã đọc & Xác minh AI
              </span>
              <div className="text-2xl sm:text-3xl font-extrabold text-sky-700 dark:text-sky-400 tabular-nums">
                {analytics.booksReadList.length}{' '}
                <span className="text-sm font-bold text-stone-500">cuốn sách</span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Đã vượt qua <strong>{analytics.quizVerificationHistory.length}</strong> bài kiểm tra/thu hoạch sau đọc
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Thẻ Tự khôi phục dữ liệu từ thiết bị hiện tại (chỉ quét khi học sinh chủ động bấm) */}
        <StudentDeviceRescueCard
          uid={uid}
          userName={userName}
          userEmail={userEmail}
          userCccd={userCccd}
          onRescueApplied={onDeviceRescueApplied}
        />

        {/* Biểu đồ cá nhân hóa (Xem theo Ngày & Tuần) */}
        <InteractiveReadingChart
          dailySeries={analytics.dailySeries}
          weeklySeries={analytics.weeklySeries}
          title="Biểu đồ Thời gian đọc & Số lượt đọc của tôi"
          subtitle="Chuyển đổi linh hoạt giữa chế độ 7 Ngày gần nhất và 4 Tuần gần nhất. Các ngày chưa đọc tự động hiển thị 0 phút để mạch biểu đồ liên tục."
        />

        {/* Hai cột dưới: Danh sách Sách đã đọc & Lịch sử đọc những ngày gần đây */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cột 1: Sách đã đọc & Tiến độ (5 cols) */}
          <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" />
                <span>Sách đã đọc ({analytics.booksReadList.length})</span>
              </h3>
            </div>

            {analytics.booksReadList.length === 0 ? (
              <div className="p-6 rounded-xl bg-stone-50 dark:bg-slate-800/50 text-center space-y-2">
                <BookOpen className="w-7 h-7 text-stone-400 mx-auto" />
                <p className="text-xs font-semibold text-stone-600 dark:text-slate-300">
                  Bạn chưa có cuốn sách nào trong lịch sử đọc.
                </p>
                <p className="text-[11px] text-stone-500 dark:text-slate-400">
                  Hãy mở một cuốn sách trong Tủ sách hoặc bật Camera đọc sách giấy để bắt đầu ghi nhận!
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {analytics.booksReadList.map((bookItem, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/70 dark:border-slate-700/70 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-stone-900 dark:text-white truncate">
                          {bookItem.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            bookItem.format === 'paper'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-emerald-100 text-[#1B4332] dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {bookItem.format === 'paper' ? 'Sách giấy' : 'Sách điện tử'}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate mt-0.5">
                        {bookItem.author} • Đọc gần nhất: {bookItem.lastReadDate}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-extrabold text-[#1B4332] dark:text-emerald-400 tabular-nums">
                        {bookItem.totalMinutes} phút
                      </div>
                      <div className="text-[10px] text-stone-500 dark:text-slate-400 tabular-nums">
                        ~{bookItem.pagesRead} trang
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cột 2: Lịch sử đọc những ngày gần đây & Câu hỏi kiểm tra sau đọc (7 cols) */}
          <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" />
                <span>Lịch sử đọc những ngày gần đây ({analytics.recentSessions.length})</span>
              </h3>
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Đồng bộ tự động theo ngày
              </span>
            </div>

            {analytics.recentSessions.length === 0 ? (
              <div className="p-6 rounded-xl bg-stone-50 dark:bg-slate-800/50 text-center space-y-2">
                <Clock className="w-7 h-7 text-stone-400 mx-auto" />
                <p className="text-xs font-semibold text-stone-600 dark:text-slate-300">
                  Chưa có phiên đọc nào được ghi nhận trong những ngày gần đây.
                </p>
                <p className="text-[11px] text-stone-500 dark:text-slate-400">
                  Mọi phiên đọc sách điện tử hoặc sách giấy của bạn sẽ hiển thị chi tiết tại đây.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {analytics.recentSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/70 dark:border-slate-700/70 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-[#1B4332] text-white text-[10px] font-bold tabular-nums">
                            {sess.displayDate}
                          </span>
                          <span className="text-xs font-bold text-stone-900 dark:text-white truncate">
                            {sess.bookTitle}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 dark:text-slate-400 mt-0.5">
                          Tác giả: {sess.author} • Nguồn:{' '}
                          {sess.source === 'paper_camera'
                            ? 'Camera đọc sách giấy'
                            : sess.source === 'journal'
                            ? 'Nhật ký đọc sách'
                            : 'Bộ đếm đọc trực tuyến'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-[#1B4332] dark:text-emerald-300 text-xs font-extrabold tabular-nums">
                          <Clock className="w-3 h-3" />
                          {sess.minutes} phút
                        </span>
                      </div>
                    </div>

                    {(sess.summaryNote || sess.reflectionNote) && (
                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-stone-200/60 dark:border-slate-800 text-[11px] text-stone-700 dark:text-slate-300 space-y-1">
                        {sess.summaryNote && (
                          <p className="line-clamp-2">
                            <strong className="text-[#1B4332] dark:text-emerald-400">
                              Nội dung vừa đọc:
                            </strong>{' '}
                            {sess.summaryNote}
                          </p>
                        )}
                        {sess.reflectionNote && (
                          <p className="line-clamp-2">
                            <strong className="text-amber-700 dark:text-amber-400">
                              Bài học / Suy ngẫm:
                            </strong>{' '}
                            {sess.reflectionNote}
                          </p>
                        )}
                      </div>
                    )}

                    {sess.verificationScore && (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          Đã hoàn thành câu hỏi xác minh sau đọc ({sess.verificationScore}/3 câu đạt chuẩn)
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </ReadingChartErrorBoundary>
  );
};

export default ReadingProgressView;
