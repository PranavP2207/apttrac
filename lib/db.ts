import "server-only";
import { PrismaClient, type Prisma } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const runtimeDatabaseUrl =
  process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;

export const isPostgres = /^postgres(ql)?:\/\//i.test(runtimeDatabaseUrl ?? "");

// SQLite lacks Prisma's `mode: "insensitive"` option; Postgres requires it for
// case-insensitive substring search.
export function textContains(value: string): Prisma.StringFilter {
  return (
    isPostgres ? { contains: value, mode: "insensitive" } : { contains: value }
  ) as Prisma.StringFilter;
}

// Next's development reloads must reuse the connection instead of multiplying it.
export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(runtimeDatabaseUrl ? { datasourceUrl: runtimeDatabaseUrl } : {}),
    log: ["error"],
  });
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
