import "server-only";
import type { NotificationType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export type NotificationItem = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  href: string | null;
  deliverAt: string;
  readAt: string | null;
  createdAt: string;
};

export type UserNotificationsResult = {
  notifications: NotificationItem[];
  unreadCount: number;
};

// Show only due notifications and hide interview reminders for cancelled/completed/unlinked interviews.
export function dueNotificationWhere(
  userId: string,
  now: Date,
): Prisma.NotificationWhereInput {
  return {
    userId,
    deliverAt: { lte: now },
    OR: [
      {
        type: { not: "INTERVIEW_REMINDER" },
        OR: [{ interviewId: null }, { interview: { status: "SCHEDULED" } }],
      },
      {
        type: "INTERVIEW_REMINDER",
        interview: { status: "SCHEDULED" },
      },
    ],
  };
}

export async function getUserNotifications(
  userId: string,
  limit = 15,
): Promise<UserNotificationsResult> {
  const now = new Date();
  const where = dueNotificationWhere(userId, now);
  const take = Math.max(1, Math.min(limit, 50));
  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        href: true,
        deliverAt: true,
        readAt: true,
        createdAt: true,
      },
      orderBy: [{ deliverAt: "desc" }, { createdAt: "desc" }],
      take,
    }),
    db.notification.count({
      where: {
        ...where,
        readAt: null,
      },
    }),
  ]);
  return {
    notifications: rows.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      message: row.message,
      href: row.href,
      deliverAt: row.deliverAt.toISOString(),
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    })),
    unreadCount,
  };
}
