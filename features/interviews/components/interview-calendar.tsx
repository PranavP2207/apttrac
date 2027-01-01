"use client";

import * as React from "react";
import { useMemo, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { InterviewItem } from "../queries";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";

const WEEKDAYS = [
  { full: "Mon", short: "M" },
  { full: "Tue", short: "T" },
  { full: "Wed", short: "W" },
  { full: "Thu", short: "T" },
  { full: "Fri", short: "F" },
  { full: "Sat", short: "S" },
  { full: "Sun", short: "S" },
] as const;

export type InterviewCalendarProps = {
  interviews: InterviewItem[];
  timezone: string;
  initialMonth?: string;
  initialToday?: string;
  renderInterviewCard?: (
    interview: InterviewItem,
    highlighted: boolean,
  ) => React.ReactNode;
};

type YearMonth = { year: number; month: number };

function parseYearMonth(ym: string): YearMonth {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) {
    return { year: 2027, month: 1 };
  }
  return { year: y, month: m };
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function formatDateKey(year: number, month: number, day: number) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function shiftMonth(current: YearMonth, delta: -1 | 1): YearMonth {
  const nextMonth = current.month + delta;
  if (nextMonth < 1) return { year: current.year - 1, month: 12 };
  if (nextMonth > 12) return { year: current.year + 1, month: 1 };
  return { year: current.year, month: nextMonth };
}

function formatMonthLabel({ year, month }: YearMonth) {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 15)));
}

function formatDayHeading(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

function buildCalendarCells({ year, month }: YearMonth) {
  const firstOfMonthUtc = new Date(Date.UTC(year, month - 1, 1));
  const mondayOffset = (firstOfMonthUtc.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prevMonth = shiftMonth({ year, month }, -1);
  const daysInPrevMonth = new Date(
    Date.UTC(prevMonth.year, prevMonth.month, 0),
  ).getUTCDate();
  const nextMonth = shiftMonth({ year, month }, 1);

  const cells: Array<{
    dateKey: string;
    day: number;
    inCurrentMonth: boolean;
  }> = [];

  for (let i = mondayOffset - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    cells.push({
      dateKey: formatDateKey(prevMonth.year, prevMonth.month, day),
      day,
      inCurrentMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateKey: formatDateKey(year, month, day),
      day,
      inCurrentMonth: true,
    });
  }

  const totalCells = cells.length <= 35 ? 35 : 42;
  let nextDay = 1;
  while (cells.length < totalCells) {
    cells.push({
      dateKey: formatDateKey(nextMonth.year, nextMonth.month, nextDay),
      day: nextDay,
      inCurrentMonth: false,
    });
    nextDay += 1;
  }

  return cells;
}

function pillClass(status: string) {
  if (status === "COMPLETED") {
    return "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300";
  }
  if (status === "CANCELLED") {
    return "bg-rose-500/10 text-rose-700/85 line-through hover:bg-rose-500/20 dark:text-rose-300";
  }
  return "bg-primary/10 text-primary hover:bg-primary/20";
}

function dotClass(status: string) {
  if (status === "COMPLETED") return "bg-emerald-500";
  if (status === "CANCELLED") return "bg-rose-500/70";
  return "bg-primary";
}

export function InterviewCalendar({
  interviews,
  timezone,
  initialMonth,
  initialToday,
  renderInterviewCard,
}: InterviewCalendarProps) {
  const todayKey = useMemo(
    () => initialToday ?? formatInTimeZone(new Date(), timezone, "yyyy-MM-dd"),
    [initialToday, timezone],
  );

  const [visibleMonth, setVisibleMonth] = useState<YearMonth>(() =>
    parseYearMonth(initialMonth ?? todayKey.slice(0, 7)),
  );
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const interviewsByDay = useMemo(() => {
    const map = new Map<string, InterviewItem[]>();
    for (const interview of interviews) {
      const key = formatInTimeZone(
        new Date(interview.startsAt),
        timezone,
        "yyyy-MM-dd",
      );
      const list = map.get(key) ?? [];
      list.push(interview);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
      );
    }
    return map;
  }, [interviews, timezone]);

  const cells = useMemo(() => buildCalendarCells(visibleMonth), [visibleMonth]);
  const selectedDayInterviews = interviewsByDay.get(selectedDateKey) ?? [];

  function handleSelectDay(dateKey: string, inCurrentMonth: boolean) {
    setSelectedDateKey(dateKey);
    setHighlightedId(null);
    if (!inCurrentMonth) {
      setVisibleMonth(parseYearMonth(dateKey.slice(0, 7)));
    }
  }

  function handleToday() {
    setVisibleMonth(parseYearMonth(todayKey.slice(0, 7)));
    setSelectedDateKey(todayKey);
    setHighlightedId(null);
  }

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight sm:text-lg">
              {formatMonthLabel(visibleMonth)}
            </h2>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              · {timezone}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Previous month"
              onClick={() => setVisibleMonth((curr) => shiftMonth(curr, -1))}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Prev</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleToday}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Next month"
              onClick={() => setVisibleMonth((curr) => shiftMonth(curr, 1))}
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div
          role="grid"
          aria-label={`${formatMonthLabel(visibleMonth)} interview calendar`}
        >
          <div role="row" className="grid grid-cols-7 border-b bg-muted/40">
            {WEEKDAYS.map((day) => (
              <div
                key={day.full}
                role="columnheader"
                aria-label={day.full}
                className="px-1 py-2 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:px-2 sm:text-xs"
              >
                <span className="sm:hidden">{day.short}</span>
                <span className="hidden sm:inline">{day.full}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {Array.from(
              { length: Math.ceil(cells.length / 7) },
              (_, weekIdx) => (
                <div key={weekIdx} role="row" className="contents">
                  {cells
                    .slice(weekIdx * 7, weekIdx * 7 + 7)
                    .map((cell, dayIdx) => {
                      const idx = weekIdx * 7 + dayIdx;
                      const dayItems = interviewsByDay.get(cell.dateKey) ?? [];
                      const isToday = cell.dateKey === todayKey;
                      const isSelected = cell.dateKey === selectedDateKey;
                      const isRightEdge = (idx + 1) % 7 === 0;
                      const isBottomRow = idx >= cells.length - 7;

                      return (
                        <div
                          key={cell.dateKey}
                          role="gridcell"
                          aria-selected={isSelected}
                          className={cn(
                            "min-h-16 min-w-0 p-1 transition-colors sm:min-h-28 sm:p-2",
                            !isRightEdge && "border-r",
                            !isBottomRow && "border-b",
                            cell.inCurrentMonth
                              ? "bg-card hover:bg-muted/40"
                              : "bg-muted/20 text-muted-foreground hover:bg-muted/35",
                            isSelected &&
                              "bg-accent/50 ring-2 ring-inset ring-primary/40",
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              aria-label={`${formatDayHeading(cell.dateKey)}${
                                dayItems.length
                                  ? `, ${dayItems.length} interview${dayItems.length === 1 ? "" : "s"}`
                                  : ""
                              }`}
                              onClick={() =>
                                handleSelectDay(
                                  cell.dateKey,
                                  cell.inCurrentMonth,
                                )
                              }
                              className={cn(
                                "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-7 sm:text-sm",
                                isToday
                                  ? "bg-primary text-primary-foreground"
                                  : isSelected
                                    ? "text-primary"
                                    : cell.inCurrentMonth
                                      ? "text-foreground"
                                      : "text-muted-foreground",
                              )}
                            >
                              {cell.day}
                            </button>
                            {dayItems.length > 0 && (
                              <span className="hidden text-[10px] font-medium tabular-nums text-muted-foreground sm:inline">
                                {dayItems.length}
                              </span>
                            )}
                          </div>

                          {dayItems.length > 0 && (
                            <>
                              {/* Compact dots on narrow mobile so zero horizontal overflow */}
                              <button
                                type="button"
                                aria-label={`View ${dayItems.length} interview${dayItems.length === 1 ? "" : "s"} on ${formatDayHeading(cell.dateKey)}`}
                                onClick={() =>
                                  handleSelectDay(
                                    cell.dateKey,
                                    cell.inCurrentMonth,
                                  )
                                }
                                className="mt-1.5 flex w-full flex-wrap justify-center gap-1 rounded py-0.5 sm:hidden"
                              >
                                {dayItems.slice(0, 4).map((item) => (
                                  <span
                                    key={item.id}
                                    className={cn(
                                      "size-1.5 rounded-full",
                                      dotClass(item.status),
                                    )}
                                    aria-hidden="true"
                                  />
                                ))}
                                {dayItems.length > 4 && (
                                  <span className="text-[9px] leading-none text-muted-foreground">
                                    +
                                  </span>
                                )}
                              </button>

                              {/* Readable pills on tablet and desktop */}
                              <div className="mt-1.5 hidden space-y-1 sm:block">
                                {dayItems.slice(0, 3).map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedDateKey(cell.dateKey);
                                      setHighlightedId(item.id);
                                    }}
                                    className={cn(
                                      "block w-full truncate rounded px-1.5 py-1 text-left text-[11px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                      pillClass(item.status),
                                      highlightedId === item.id &&
                                        "ring-1 ring-primary",
                                    )}
                                  >
                                    <span className="tabular-nums opacity-80">
                                      {formatDate(
                                        item.startsAt,
                                        timezone,
                                        "h:mm a",
                                      )}
                                    </span>{" "}
                                    {item.application.candidate.name}
                                  </button>
                                ))}
                                {dayItems.length > 3 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectDay(
                                        cell.dateKey,
                                        cell.inCurrentMonth,
                                      )
                                    }
                                    className="px-1 text-[10px] font-medium text-muted-foreground hover:text-foreground hover:underline"
                                  >
                                    +{dayItems.length - 3} more
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                </div>
              ),
            )}
          </div>
        </div>
      </Card>

      <section
        aria-label={`Interviews on ${formatDayHeading(selectedDateKey)}`}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold sm:text-base">
            {formatDayHeading(selectedDateKey)}
          </h3>
          <span className="text-xs text-muted-foreground">
            {selectedDayInterviews.length}{" "}
            {selectedDayInterviews.length === 1 ? "interview" : "interviews"}
          </span>
        </div>

        {selectedDayInterviews.length === 0 ? (
          <Card className="flex items-center gap-3 p-5 text-sm text-muted-foreground">
            <CalendarDays className="size-4 shrink-0 text-primary" />
            <span>No interviews scheduled for this day.</span>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {selectedDayInterviews.map((interview) =>
              renderInterviewCard ? (
                <React.Fragment key={interview.id}>
                  {renderInterviewCard(
                    interview,
                    highlightedId === interview.id,
                  )}
                </React.Fragment>
              ) : (
                <Card
                  key={interview.id}
                  className={cn(
                    "p-5",
                    highlightedId === interview.id && "ring-2 ring-primary/40",
                  )}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-primary">
                      {formatDate(interview.startsAt, timezone, "h:mm a")} –{" "}
                      {formatDate(interview.endsAt, timezone, "h:mm a")}
                    </p>
                    <StatusBadge status={interview.status} />
                  </div>
                  <p className="text-base font-semibold">
                    {interview.application.candidate.name}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {interview.title} · {interview.application.job.title}
                  </p>
                </Card>
              ),
            )}
          </div>
        )}
      </section>
    </div>
  );
}
