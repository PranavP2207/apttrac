"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type BellNotificationItem = {
  id: string;
  title: string;
  message: string;
  href: string | null;
  readAt: Date | string | null;
  type?: string;
  deliverAt?: Date | string;
  createdAt?: Date | string;
};

type NotificationsApiResponse = {
  notifications: BellNotificationItem[];
  unreadCount: number;
};

const FOCUS_THROTTLE_MS = 15_000;

export function NotificationBell({
  initialNotifications,
  initialUnreadCount,
}: {
  initialNotifications: BellNotificationItem[];
  initialUnreadCount?: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] =
    useState<BellNotificationItem[]>(initialNotifications);
  const [unreadCount, setUnreadCount] = useState<number>(
    initialUnreadCount ?? initialNotifications.filter((n) => !n.readAt).length,
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const lastFetchRef = useRef<number>(0);

  // Sync SSR refreshes into client state
  useEffect(() => {
    setItems(initialNotifications);
    setUnreadCount(
      initialUnreadCount ??
        initialNotifications.filter((n) => !n.readAt).length,
    );
  }, [initialNotifications, initialUnreadCount]);

  const refresh = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastFetchRef.current < FOCUS_THROTTLE_MS) return;
    lastFetchRef.current = now;
    try {
      const response = await fetch("/api/notifications", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as NotificationsApiResponse;
      if (Array.isArray(data.notifications)) {
        setItems(data.notifications);
      }
      if (typeof data.unreadCount === "number") {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      // Quietly ignore transient network errors during background polling.
    }
  }, []);

  useEffect(() => {
    function handleFocus() {
      void refresh(false);
    }
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [refresh]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      void refresh(true);
    }
  }

  async function markOneRead(notification: BellNotificationItem) {
    if (notification.readAt || busyId === notification.id) return;
    setBusyId(notification.id);
    try {
      const response = await fetch(`/api/notifications/${notification.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ read: true }),
      });
      if (!response.ok) return;
      const updated = (await response.json()) as {
        id: string;
        readAt: string | null;
      };
      setItems((prev) =>
        prev.map((item) =>
          item.id === notification.id
            ? { ...item, readAt: updated.readAt ?? new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      router.refresh();
    } catch {
      // Leave current UI intact on transient failure.
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      const response = await fetch("/api/notifications/read-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) return;
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => (item.readAt ? item : { ...item, readAt: nowIso })),
      );
      setUnreadCount(0);
      router.refresh();
    } catch {
      // Leave current UI intact on transient failure.
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={`Notifications, ${unreadCount} unread`}
        >
          <Bell />
          {unreadCount > 0 && (
            <span className="absolute right-2 top-2 size-2 rounded-full border-2 border-card bg-indigo-500" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(360px,calc(100vw-2rem))] overflow-hidden p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold">Notifications</p>
            {unreadCount > 0 && (
              <Badge
                variant="default"
                className="px-1.5 py-0 text-[11px] tabular-nums"
              >
                {unreadCount}
              </Badge>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={unreadCount === 0 || markingAll}
            onClick={() => void markAllRead()}
            className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <CheckCheck className="size-3.5" aria-hidden="true" />
            {markingAll ? "Marking…" : "Mark all as read"}
          </Button>
        </div>

        <div className="max-h-96 overflow-y-auto">
          {items.length ? (
            <ul className="divide-y">
              {items.map((notification) => {
                const isUnread = !notification.readAt;
                return (
                  <li
                    key={notification.id}
                    className={cn(
                      "flex items-start gap-2 px-3.5 py-3 transition-colors hover:bg-muted/50",
                      isUnread && "bg-accent/30",
                    )}
                  >
                    <Link
                      href={notification.href ?? "/dashboard"}
                      onClick={() => {
                        setOpen(false);
                        if (isUnread) {
                          void markOneRead(notification);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-start gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        className={cn(
                          "mt-1.5 size-1.5 shrink-0 rounded-full",
                          isUnread ? "bg-primary" : "bg-muted-foreground/30",
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "block text-sm",
                            isUnread ? "font-semibold" : "font-medium",
                          )}
                        >
                          {notification.title}
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                          {notification.message}
                        </span>
                      </span>
                    </Link>

                    {isUnread && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busyId === notification.id}
                        aria-label={`Mark "${notification.title}" as read`}
                        onClick={() => void markOneRead(notification)}
                        className="h-7 shrink-0 gap-1 px-2 text-[11px] text-muted-foreground hover:text-primary"
                      >
                        <Check className="size-3" aria-hidden="true" />
                        Mark read
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              You’re all caught up.
            </p>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
