"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, ShieldAlert, UserPlus } from "lucide-react";
import type { Role } from "@prisma/client";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import { formatDate } from "@/lib/dates";
import { humanize, initials } from "@/lib/utils";

const ROLE_OPTIONS: Role[] = ["ADMIN", "RECRUITER", "HIRING_MANAGER"];

export type AdminUserView = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

function extractApiError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string" && error.trim()) return error;
  }
  return fallback;
}

function normalizeUser(raw: unknown): AdminUserView | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.id !== "string" ||
    typeof r.name !== "string" ||
    typeof r.email !== "string" ||
    typeof r.role !== "string" ||
    typeof r.isActive !== "boolean" ||
    typeof r.updatedAt !== "string"
  ) {
    return null;
  }
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role as Role,
    isActive: r.isActive,
    lastLoginAt: typeof r.lastLoginAt === "string" ? r.lastLoginAt : null,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : r.updatedAt,
    updatedAt: r.updatedAt,
  };
}

export function UsersManager({
  initialUsers,
  currentUserId,
  timezone,
}: {
  initialUsers: AdminUserView[];
  currentUserId: string;
  timezone: string;
}) {
  const router = useRouter();
  const [users, setUsers] = useState<AdminUserView[]>(initialUsers);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createRole, setCreateRole] = useState<Role>("RECRUITER");
  const [createPassword, setCreatePassword] = useState("");
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  const [editing, setEditing] = useState<AdminUserView | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<Role>("RECRUITER");
  const [editActive, setEditActive] = useState(true);
  const [editPassword, setEditPassword] = useState("");
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  const counts = useMemo(() => {
    let active = 0;
    let admins = 0;
    for (const user of users) {
      if (user.isActive) {
        active += 1;
        if (user.role === "ADMIN") admins += 1;
      }
    }
    return { total: users.length, active, admins };
  }, [users]);

  function openCreate() {
    setCreateName("");
    setCreateEmail("");
    setCreateRole("RECRUITER");
    setCreatePassword("");
    setCreateError("");
    setCreateOpen(true);
  }

  function openEdit(member: AdminUserView) {
    setEditing(member);
    setEditName(member.name);
    setEditRole(member.role);
    setEditActive(member.isActive);
    setEditPassword("");
    setEditError("");
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError("");

    const trimmedName = createName.trim();
    const trimmedEmail = createEmail.trim().toLowerCase();
    if (trimmedName.length < 2) {
      setCreateError("Full name must be at least 2 characters.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setCreateError("Enter a valid email address.");
      return;
    }
    if (createPassword.length < 12) {
      setCreateError("Password must be at least 12 characters.");
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          role: createRole,
          password: createPassword,
        }),
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setCreateError(extractApiError(payload, "Couldn’t create user."));
        return;
      }

      const rawUser =
        payload && typeof payload === "object" && "user" in payload
          ? (payload as { user?: unknown }).user
          : null;
      const created = normalizeUser(rawUser);
      if (created) {
        setUsers((current) =>
          [...current, created].sort((a, b) => a.name.localeCompare(b.name)),
        );
      }

      setCreateOpen(false);
      setCreatePassword("");
      toast.success("User added.");
      router.refresh();
    } catch {
      setCreateError("Network error while creating user. Please retry.");
    } finally {
      setCreating(false);
    }
  }

  async function handleEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setEditError("");

    const trimmedName = editName.trim();
    if (trimmedName.length < 2) {
      setEditError("Full name must be at least 2 characters.");
      return;
    }
    if (editPassword.length > 0 && editPassword.length < 12) {
      setEditError("New password must be at least 12 characters.");
      return;
    }

    const body: Record<string, unknown> = {
      expectedUpdatedAt: editing.updatedAt,
      name: trimmedName,
      role: editRole,
      isActive: editActive,
    };
    if (editPassword.length > 0) {
      body.newPassword = editPassword;
    }

    setSavingEdit(true);
    try {
      const response = await fetch(`/api/admin/users/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setEditError(extractApiError(payload, "Couldn’t update user."));
        return;
      }

      const rawUser =
        payload && typeof payload === "object" && "user" in payload
          ? (payload as { user?: unknown }).user
          : null;
      const updated = normalizeUser(rawUser);
      if (updated) {
        setUsers((current) =>
          current
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      }

      setEditing(null);
      setEditPassword("");
      toast.success("User updated.");
      router.refresh();
    } catch {
      setEditError("Network error while updating user. Please retry.");
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Team members</CardTitle>
              <CardDescription>
                {counts.active} active of {counts.total} users · {counts.admins}{" "}
                active admin{counts.admins === 1 ? "" : "s"}.
              </CardDescription>
            </div>
            <Button type="button" onClick={openCreate}>
              <UserPlus className="size-4" aria-hidden="true" />
              Add user
            </Button>
          </div>
        </CardHeader>
        <CardContent className="divide-y">
          {users.map((member) => {
            const isSelf = member.id === currentUserId;
            return (
              <div
                key={member.id}
                className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar className="shrink-0">
                    <AvatarFallback>{initials(member.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold">
                        {member.name}
                      </p>
                      {isSelf && <Badge variant="outline">You</Badge>}
                    </div>
                    <p className="mt-0.5 break-all text-xs text-muted-foreground">
                      {member.email}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Last login:{" "}
                      {member.lastLoginAt
                        ? formatDate(
                            member.lastLoginAt,
                            timezone,
                            "MMM d, yyyy HH:mm",
                          )
                        : "Never signed in"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <Badge variant="secondary">{humanize(member.role)}</Badge>
                  <Badge variant={member.isActive ? "success" : "destructive"}>
                    {member.isActive ? "Active" : "Disabled"}
                  </Badge>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Edit ${member.name}`}
                    onClick={() => openEdit(member)}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>
              Create a new workspace account with an initial password.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4" noValidate>
            {createError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {createError}
              </div>
            )}

            <FormField id="create-user-name" label="Full name">
              <Input
                id="create-user-name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                maxLength={120}
                placeholder="e.g., Jordan Patel"
                required
              />
            </FormField>

            <FormField id="create-user-email" label="Email address">
              <Input
                id="create-user-email"
                type="email"
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                maxLength={254}
                placeholder="jordan@company.com"
                required
              />
            </FormField>

            <FormField id="create-user-role" label="Role">
              <Select
                id="create-user-role"
                value={createRole}
                onChange={(e) => setCreateRole(e.target.value as Role)}
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {humanize(role)}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              id="create-user-password"
              label="Password"
              hint="Minimum 12 characters (up to 72 UTF-8 bytes)."
            >
              <Input
                id="create-user-password"
                type="password"
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </FormField>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Creating…" : "Create user"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit user</DialogTitle>
            <DialogDescription>{editing?.email}</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEdit} className="space-y-4" noValidate>
            <div className="flex items-start gap-2.5 rounded-lg border bg-accent/40 p-3 text-xs leading-relaxed text-foreground">
              <ShieldAlert
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <p>
                Changing a user’s role, active status, or password immediately
                signs them out of all active sessions.
              </p>
            </div>

            {editError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {editError}
              </div>
            )}

            <FormField id="edit-user-name" label="Full name">
              <Input
                id="edit-user-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={120}
                required
              />
            </FormField>

            <FormField id="edit-user-role" label="Role">
              <Select
                id="edit-user-role"
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as Role)}
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {humanize(role)}
                  </option>
                ))}
              </Select>
            </FormField>

            <div className="flex items-center gap-3 rounded-md border bg-background px-3 py-3">
              <input
                id="edit-user-active"
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="size-4 accent-primary"
              />
              <Label htmlFor="edit-user-active" className="cursor-pointer">
                Active account
              </Label>
            </div>

            <FormField
              id="edit-user-password"
              label="New password (optional)"
              hint="Leave blank to keep the current password. Minimum 12 characters."
            >
              <Input
                id="edit-user-password"
                type="password"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                autoComplete="new-password"
              />
            </FormField>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
                disabled={savingEdit}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
