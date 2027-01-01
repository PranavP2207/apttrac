import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { dueNotificationWhere } from "./queries";

const notificationReadStateSchema = z.object({
  read: z.boolean().default(true),
});

export async function setNotificationReadState(
  id: string,
  raw: unknown,
  user: CurrentUser,
): Promise<{ id: string; readAt: string | null }> {
  const input = notificationReadStateSchema.parse(raw);
  const existing = await db.notification.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });
  if (!existing || existing.userId !== user.id) {
    throw new DomainError(404, "Notification not found.");
  }
  const updated = await db.notification.update({
    where: { id: existing.id },
    data: { readAt: input.read ? new Date() : null },
    select: { id: true, readAt: true },
  });
  return {
    id: updated.id,
    readAt: updated.readAt ? updated.readAt.toISOString() : null,
  };
}

export async function markAllNotificationsRead(
  user: CurrentUser,
): Promise<{ updatedCount: number }> {
  const now = new Date();
  const result = await db.notification.updateMany({
    where: {
      ...dueNotificationWhere(user.id, now),
      readAt: null,
    },
    data: { readAt: now },
  });
  return { updatedCount: result.count };
}
