import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export interface WeeklyReadingChartPoint {
  day: string;
  minutes: number;
}

interface WeeklyReadingChartProps {
  data: WeeklyReadingChartPoint[];
}

export const WeeklyReadingChart: React.FC<WeeklyReadingChartProps> = React.memo(({ data }) => {
  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.25} />
          <XAxis
            dataKey="day"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#64748B" }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#64748B" }}
          />
          <Tooltip
            cursor={{ fill: "rgba(30, 94, 58, 0.08)" }}
            contentStyle={{
              borderRadius: "12px",
              border: "1px solid #E2E8F0",
              fontSize: "12px",
            }}
            formatter={(val: any) => [`${val} phút`, "Thời lượng đọc"]}
          />
          <Bar dataKey="minutes" fill="#1E5E3A" radius={[6, 6, 0, 0]} barSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});

WeeklyReadingChart.displayName = "WeeklyReadingChart";

export default WeeklyReadingChart;
