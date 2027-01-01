"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type FunnelDatum = {
  kind: string;
  label: string;
  count: number;
};

const STAGE_BAR_COLORS: Record<string, string> = {
  APPLIED: "#6366f1",
  SCREENING: "#818cf8",
  INTERVIEW: "#0ea5e9",
  ASSESSMENT: "#14b8a6",
  OFFER: "#f59e0b",
  HIRED: "#10b981",
  REJECTED: "#f43f5e",
  CUSTOM: "#8b5cf6",
};

export function HiringFunnelChart({ data }: { data: FunnelDatum[] }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const total = data.reduce((sum, item) => sum + item.count, 0);

  if (!total) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No active applications in your visible pipelines yet.
      </p>
    );
  }

  return (
    <div className="space-y-4">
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
                interval={0}
                angle={data.length > 6 ? -20 : 0}
                textAnchor={data.length > 6 ? "end" : "middle"}
                height={data.length > 6 ? 48 : 30}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              />
              <Tooltip
                cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
                contentStyle={{
                  backgroundColor: "hsl(var(--popover))",
                  borderColor: "hsl(var(--border))",
                  borderRadius: "0.5rem",
                  color: "hsl(var(--popover-foreground))",
                  fontSize: "12px",
                }}
              />
              <Bar dataKey="count" name="Applications" radius={[6, 6, 0, 0]}>
                {data.map((entry) => (
                  <Cell
                    key={entry.kind}
                    fill={STAGE_BAR_COLORS[entry.kind] ?? "#6366f1"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full items-center justify-center rounded-lg bg-muted/40 text-xs text-muted-foreground">
            Loading funnel chart…
          </div>
        )}
      </div>

      <ul
        aria-label="Current pipeline counts by stage"
        className="flex flex-wrap gap-2"
      >
        {data.map((item) => (
          <li
            key={item.kind}
            className="inline-flex items-center gap-1.5 rounded-full border bg-muted/30 px-2.5 py-1 text-xs"
          >
            <span
              className="size-2 shrink-0 rounded-full"
              style={{
                backgroundColor: STAGE_BAR_COLORS[item.kind] ?? "#6366f1",
              }}
              aria-hidden="true"
            />
            <span className="text-muted-foreground">{item.label}</span>
            <span className="font-semibold tabular-nums">{item.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
