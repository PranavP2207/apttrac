"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  FunnelStepRow,
  HiresByMonthRow,
  SourceEffectivenessRow,
  TimeInStageRow,
} from "@/features/reports/types";

function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
}

const tooltipStyle = {
  backgroundColor: "hsl(var(--popover))",
  borderColor: "hsl(var(--border))",
  borderRadius: "0.5rem",
  color: "hsl(var(--popover-foreground))",
  fontSize: "12px",
};

function ChartPlaceholder() {
  return (
    <div className="flex h-full items-center justify-center rounded-lg bg-muted/40 text-xs text-muted-foreground">
      Loading chart…
    </div>
  );
}

export function FunnelConversionChart({ data }: { data: FunnelStepRow[] }) {
  const mounted = useMounted();
  const chartData = data.map((row) => ({
    ...row,
    rate: row.conversionRate ?? 0,
  }));

  if (!data.some((d) => d.denominator > 0)) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No stage transitions match these filters yet.
      </p>
    );
  }

  return (
    <div className="h-[240px] w-full min-w-0">
      {mounted ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 12, left: -12, bottom: 12 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="hsl(var(--border))"
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              interval={0}
              angle={-15}
              textAnchor="end"
              height={46}
            />
            <YAxis
              domain={[0, 100]}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => `${v}%`}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
              contentStyle={tooltipStyle}
              formatter={(value: number) => [`${value}%`, "Conversion"]}
            />
            <Bar
              dataKey="rate"
              name="Conversion rate"
              fill="#6366f1"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <ChartPlaceholder />
      )}
    </div>
  );
}

export function TimeInStageChart({ data }: { data: TimeInStageRow[] }) {
  const mounted = useMounted();
  const chartData = data.map((row) => ({
    label: row.label,
    avgDays: row.avgDays ?? 0,
    medianDays: row.medianDays ?? 0,
  }));

  if (!data.some((d) => d.completedVisits > 0 || d.activeCount > 0)) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No stage duration data matches these filters yet.
      </p>
    );
  }

  return (
    <div className="h-[260px] w-full min-w-0">
      {mounted ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 8, right: 16, left: 16, bottom: 4 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              horizontal={false}
              stroke="hsl(var(--border))"
            />
            <XAxis
              type="number"
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => `${v}d`}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={86}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
              contentStyle={tooltipStyle}
              formatter={(value: number, name: string) => [
                `${value} days`,
                name,
              ]}
            />
            <Bar
              dataKey="avgDays"
              name="Avg completed"
              fill="#0ea5e9"
              radius={[0, 4, 4, 0]}
            />
            <Bar
              dataKey="medianDays"
              name="Median completed"
              fill="#6366f1"
              radius={[0, 4, 4, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <ChartPlaceholder />
      )}
    </div>
  );
}

export function SourceEffectivenessChart({
  data,
}: {
  data: SourceEffectivenessRow[];
}) {
  const mounted = useMounted();

  if (!data.length) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No source data matches these filters yet.
      </p>
    );
  }

  return (
    <div className="h-[240px] w-full min-w-0">
      {mounted ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="hsl(var(--border))"
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
              contentStyle={tooltipStyle}
            />
            <Bar
              dataKey="applications"
              name="Applications"
              fill="#818cf8"
              radius={[6, 6, 0, 0]}
            />
            <Bar
              dataKey="hires"
              name="Hires"
              fill="#10b981"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <ChartPlaceholder />
      )}
    </div>
  );
}

export function HiresByMonthChart({ data }: { data: HiresByMonthRow[] }) {
  const mounted = useMounted();

  if (!data.length) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No hires recorded for these filters yet.
      </p>
    );
  }

  return (
    <div className="h-[240px] w-full min-w-0">
      {mounted ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="hsl(var(--border))"
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
              contentStyle={tooltipStyle}
            />
            <Bar
              dataKey="hires"
              name="Hires"
              fill="#10b981"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <ChartPlaceholder />
      )}
    </div>
  );
}
