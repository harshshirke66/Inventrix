"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Upload, UserPlus } from "lucide-react";
import { useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { ROLE_LABELS, type UserRole } from "@/lib/rbac";
import { csvCell, parseUserCsv } from "@/lib/user-csv";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

/** The two roles this build hands out; the others still work for accounts that have them. */
const OFFERED_ROLES: UserRole[] = ["ADMIN", "WAREHOUSE_MANAGER"];

interface Invited {
  name: string;
  email: string;
  password: string;
  emailed: boolean;
}

interface InviteResult {
  created: Invited[];
  skipped: Array<{ email: string; reason: string }>;
  mailConfigured: boolean;
}

function download(filename: string, rows: string[][]) {
  const text = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function UsersSettingsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("WAREHOUSE_MANAGER");
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: () => apiFetch<{ users: UserRecord[] }>("/api/users"),
  });

  const [result, setResult] = useState<InviteResult | null>(null);

  const invite = useMutation({
    mutationFn: (users: Array<{ name: string; email: string; role: UserRole }>) =>
      apiFetch<InviteResult>("/api/users", { method: "POST", body: JSON.stringify({ users }) }),
    onSuccess: (res) => {
      setResult(res);
      if (res.created.length) {
        setName("");
        setEmail("");
      }
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Failed to create user");
    },
  });

  async function importCsv(file: File) {
    const { users, errors } = parseUserCsv(await file.text());
    setResult(null);
    if (errors.length || !users.length || users.length > 100) {
      setError(
        errors.slice(0, 5).join(" ") ||
          (users.length ? "Upload at most 100 users at a time." : "The file has no users in it.")
      );
      return;
    }
    invite.mutate(users);
  }

  const updateUser = useMutation({
    mutationFn: (payload: {
      userId: string;
      isActive?: boolean;
      role?: UserRole;
      resetPassword?: boolean;
    }) =>
      apiFetch<{
        user: UserRecord;
        temporaryPassword: string | null;
        emailed: boolean;
        mailConfigured: boolean;
      }>("/api/users", { method: "PATCH", body: JSON.stringify(payload) }),
    onSuccess: ({ user, temporaryPassword, emailed, mailConfigured }) => {
      if (temporaryPassword) {
        setResult({
          created: [
            { name: user.name, email: user.email, password: temporaryPassword, emailed },
          ],
          skipped: [],
          mailConfigured,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="border-b pb-4">
        <h1 className="text-lg font-semibold text-slate-900">User Access & Roles</h1>
        <p className="text-xs text-slate-500">
          Manage platform users and enforce role-based access control.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" />
            Create User
          </CardTitle>
          <CardDescription>Assign a role matching the user&apos;s operational scope.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              invite.mutate([{ name, email, role }]);
            }}
          >
            <Input
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              type="email"
              name="new-user-email"
              autoComplete="off"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <select
              className="h-9 rounded-md border border-input bg-card px-3 text-sm"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
            >
              {OFFERED_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <Button type="submit" disabled={invite.isPending}>
              {invite.isPending ? "Adding..." : "Add User"}
            </Button>
          </form>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3 text-xs">
            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-3 font-medium hover:bg-accent">
              <Upload className="h-3.5 w-3.5" />
              Add many from CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                disabled={invite.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void importCsv(file);
                }}
              />
            </label>
            <button
              type="button"
              className="text-primary underline"
              onClick={() =>
                download("users-sample.csv", [
                  ["name", "email", "role"],
                  ["Asha Roy", "asha@example.com", "Warehouse Manager"],
                ])
              }
            >
              Download sample file
            </button>
            <span className="text-slate-500">
              Each person gets a temporary password and sets their own at first sign-in.
            </span>
          </div>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

          {result && (
            <div className="mt-3 space-y-2 rounded-md border bg-slate-50 p-3 text-xs">
              {result.created.length > 0 && (
                <>
                  <p className="font-semibold text-slate-900">
                    Temporary passwords are shown only now. Download or copy them.
                  </p>
                  {!result.mailConfigured && (
                    <p className="text-amber-700">
                      Email is not set up, so share these passwords yourself.
                    </p>
                  )}
                  <ul className="max-h-48 divide-y overflow-y-auto">
                    {result.created.map((u) => (
                      <li key={u.email} className="flex flex-wrap justify-between gap-2 py-1">
                        <span>
                          {u.name} • {u.email}
                        </span>
                        <span className="flex gap-2">
                          {result.mailConfigured && (
                            <span className={u.emailed ? "text-green-700" : "text-red-600"}>
                              {u.emailed ? "Emailed" : "Email not sent"}
                            </span>
                          )}
                          <span className="select-all font-mono">{u.password}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      download("temporary-passwords.csv", [
                        ["name", "email", "temporary password"],
                        ...result.created.map((u) => [u.name, u.email, u.password]),
                      ])
                    }
                  >
                    Download passwords
                  </Button>
                </>
              )}
              {result.skipped.map((s) => (
                <p key={s.email} className="text-amber-700">
                  Skipped {s.email}: {s.reason}
                </p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Registered Accounts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-xs text-slate-500">Loading users...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Email</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data?.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{u.name}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{u.email}</td>
                      <td className="py-2.5 pr-4">
                        <select
                          aria-label={`Role of ${u.name}`}
                          className="h-8 rounded-md border border-input bg-card px-2 text-xs"
                          value={u.role}
                          onChange={(e) =>
                            updateUser.mutate({ userId: u.id, role: e.target.value as UserRole })
                          }
                        >
                          {/* An account may already hold a role that is no longer offered. */}
                          {[...new Set([...OFFERED_ROLES, u.role])].map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={u.isActive ? "success" : "secondary"}>
                          {u.isActive ? "Active" : "Inactive"}
                        </Badge>
                        {u.mustChangePassword && (
                          <span className="ml-1.5 text-[11px] text-amber-700">
                            Temporary password
                          </span>
                        )}
                      </td>
                      <td className="py-2.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateUser.mutate({ userId: u.id, isActive: !u.isActive })
                          }
                        >
                          {u.isActive ? "Deactivate" : "Activate"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (window.confirm(`Give ${u.name} a new temporary password?`)) {
                              updateUser.mutate({ userId: u.id, resetPassword: true });
                            }
                          }}
                        >
                          Reset password
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
