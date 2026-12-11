import React from "react";

export interface WeeklyReadingChartPoint {
  day: string;
  minutes: number;
}

interface WeeklyReadingChartProps {
  data: WeeklyReadingChartPoint[];
}

export const WeeklyReadingChart: React.FC<WeeklyReadingChartProps> = React.memo(({ data }) => {
  const maximum = Math.max(1, ...data.map(({ minutes }) => minutes));

  return (
    <ul aria-label="Thời lượng đọc theo ngày" className="flex h-44 w-full gap-1">
      {data.map(({ day, minutes }) => (
        <li key={day} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <span>{minutes}<span className="sr-only"> phút</span></span>
          <div aria-hidden="true" className="flex w-full flex-1 items-end justify-center border-b border-slate-200 dark:border-slate-700">
            <div className="w-full max-w-[22px] rounded-t-md bg-[#1E5E3A] dark:bg-emerald-500"
              style={{ height: `${Math.max(0, minutes) / maximum * 100}%` }} />
          </div>
          <span>{day}</span>
        </li>
      ))}
    </ul>
  );
});

WeeklyReadingChart.displayName = "WeeklyReadingChart";

export default WeeklyReadingChart;
