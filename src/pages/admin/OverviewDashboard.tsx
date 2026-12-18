import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  Users,
  BookOpen,
  Upload,
  Bell,
  RefreshCw,
  BarChart3,
  Activity,
} from "lucide-react";
import type { Book } from "../../types";
import { fetchAndAggregateSystemReadingAnalytics } from "../../utils/readingAnalytics";

interface OverviewStats {
  totalReaders: number;
  totalAdmins: number;
  totalBooks: number;
  userUploadedBooksCount: number;
  notificationsSentCount: number;
}

interface ChartPoint {
  name: string;
  date: string;
  dateIso: string;
  uploads: number;
  reads: number;
}

interface OverviewDashboardProps {
  getAdminHeaders: () => Promise<Record<string, string>>;
  books: Book[];
  onNavigateModule?: (module: "moderation" | "users" | "notifications") => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  getAdminHeaders,
  books,
  onNavigateModule,
}) => {
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [chartType, setChartType] = useState<"bar" | "line">("bar");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const booksRef = useRef(books);
  booksRef.current = books;

  const fetchOverview = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const headers = await getAdminHeaders();
      const [res, analytics] = await Promise.all([
        fetch("/api/admin/overview", { headers, cache: "no-store" }),
        fetchAndAggregateSystemReadingAnalytics({
          currentBooks: booksRef.current,
          currentRegistrations: [],
          currentPaperSessions: [],
          adminAuthHeaders: headers,
        }),
      ]);
      if (!res.ok) throw new Error("Không thể tải thống kê tổng quan.");
      const data = await res.json();
      if (!data.stats || !Array.isArray(data.chartData)) throw new Error("Dữ liệu tổng quan chưa đầy đủ.");
      if (analytics.fetchErrors?.length) throw new Error("Dữ liệu độc giả chưa đầy đủ.");
      const totalAdmins = analytics.readerProfiles.filter(reader => reader.role === "admin").length;
      setStats({
        totalReaders: analytics.readerProfiles.length - totalAdmins,
        totalAdmins,
        totalBooks: data.stats.totalBooks,
        userUploadedBooksCount: data.stats.userUploadedBooksCount,
        notificationsSentCount: data.stats.notificationsSentCount,
      });
      const readsByDate = new Map(analytics.dailySeries7Days.map(day => [day.dateIso, day.sessions]));
      setChartData(data.chartData.map((point: ChartPoint) => ({
        ...point,
        reads: readsByDate.get(point.dateIso) ?? 0,
      })));
    } catch (err) {
      console.warn("Không thể tải dữ liệu thống kê tổng quan:", err);
      setError("Không thể đồng bộ số liệu mới nhất từ cơ sở dữ liệu. Vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  }, [getAdminHeaders]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const statCards = [
    {
      id: "readers",
      label: "Tổng học sinh & độc giả",
      value: stats?.totalReaders ?? "—",
      unit: "tài khoản",
      trend: stats ? `${stats.totalAdmins} quản trị viên tính riêng` : "Đang tải",
      icon: Users,
      iconBg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      borderAccent: "hover:border-emerald-500/50",
      onClick: () => onNavigateModule?.("users"),
    },
    {
      id: "books",
      label: "Tổng số Sách hệ thống",
      value: stats?.totalBooks ?? "—",
      unit: "tác phẩm",
      trend: "Kho sách chuẩn hóa",
      icon: BookOpen,
      iconBg: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
      borderAccent: "hover:border-blue-500/50",
      onClick: undefined,
    },
    {
      id: "uploaded",
      label: "Sách PDF Admin tải lên",
      value: stats?.userUploadedBooksCount ?? "—",
      unit: "bản công khai",
      trend: "Hiển thị trực tiếp",
      icon: Upload,
      iconBg: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
      borderAccent: "hover:border-amber-500/50",
      onClick: () => onNavigateModule?.("moderation"),
    },
    {
      id: "notifications",
      label: "Số thông báo đã gửi",
      value: stats?.notificationsSentCount ?? "—",
      unit: "thông báo",
      trend: "Hệ thống AI Global",
      icon: Bell,
      iconBg: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
      borderAccent: "hover:border-purple-500/50",
      onClick: () => onNavigateModule?.("notifications"),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-white tracking-tight">
            Dashboard Thống kê Tổng quan
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400 mt-1">
            Theo dõi thời gian thực hoạt động đọc sách, tải sách PDF và tương tác trên toàn hệ thống READ+ Không Gian Đọc.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchOverview}
          disabled={isLoading}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold text-stone-700 dark:text-slate-200 flex items-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>Làm mới số liệu</span>
        </button>
      </div>

      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}

      {/* 4 Stats Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const IconComponent = card.icon;
          return (
            <div
              key={card.id}
              onClick={card.onClick}
              className={`p-5 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm transition-all ${
                card.borderAccent
              } ${card.onClick ? "cursor-pointer hover:-translate-y-0.5" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-stone-500 dark:text-slate-400">
                    {card.label}
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white tabular-nums">
                      {card.value}
                    </span>
                    <span className="text-xs font-medium text-stone-400 dark:text-slate-500">
                      {card.unit}
                    </span>
                  </div>
                </div>
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                  <IconComponent className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-stone-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  {card.trend}
                </span>
                {card.onClick && (
                  <span className="text-stone-400 dark:text-slate-500 font-medium">
                    Chi tiết →
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Recharts 7-Day Activity Chart */}
      <div className="p-6 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-stone-900 dark:text-white">
              Lượt sách tải lên & Lượt đọc trong 7 ngày qua
            </h3>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
              Biểu đồ trực quan hóa tần suất đọc sách và đóng góp tài liệu mới của cộng đồng độc giả.
            </p>
          </div>

          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200/60 dark:border-slate-700 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setChartType("bar")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                chartType === "bar"
                  ? "bg-[#1B4332] text-white shadow-xs"
                  : "text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Biểu đồ Cột (Bar)</span>
            </button>
            <button
              type="button"
              onClick={() => setChartType("line")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                chartType === "line"
                  ? "bg-[#1B4332] text-white shadow-xs"
                  : "text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white"
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Biểu đồ Đường (Line)</span>
            </button>
          </div>
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === "bar" ? (
              <BarChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={{ stroke: "#cbd5e1", opacity: 0.4 }}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={{ stroke: "#cbd5e1", opacity: 0.4 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0F172A",
                    borderColor: "#1E293B",
                    borderRadius: "12px",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }} />
                <Bar
                  dataKey="reads"
                  name="Lượt đọc sách"
                  fill="#10B981"
                  radius={[6, 6, 0, 0]}
                  barSize={28}
                />
                <Bar
                  dataKey="uploads"
                  name="Lượt sách tải lên"
                  fill="#F59E0B"
                  radius={[6, 6, 0, 0]}
                  barSize={28}
                />
              </BarChart>
            ) : (
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={{ stroke: "#cbd5e1", opacity: 0.4 }}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={{ stroke: "#cbd5e1", opacity: 0.4 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0F172A",
                    borderColor: "#1E293B",
                    borderRadius: "12px",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }} />
                <Line
                  type="monotone"
                  dataKey="reads"
                  name="Lượt đọc sách"
                  stroke="#10B981"
                  strokeWidth={3}
                  dot={{ r: 4, fill: "#10B981" }}
                  activeDot={{ r: 6 }}
                />
                <Line
                  type="monotone"
                  dataKey="uploads"
                  name="Lượt sách tải lên"
                  stroke="#F59E0B"
                  strokeWidth={3}
                  dot={{ r: 4, fill: "#F59E0B" }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default OverviewDashboard;
