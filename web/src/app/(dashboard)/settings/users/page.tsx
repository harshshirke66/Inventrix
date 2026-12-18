"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, UserPlus } from "lucide-react";
import { useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { ROLE_LABELS, type UserRole } from "@/lib/rbac";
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
  createdAt: string;
}

/** The two roles this build hands out; the others still work for accounts that have them. */
const OFFERED_ROLES: UserRole[] = ["ADMIN", "WAREHOUSE_MANAGER"];

export default function UsersSettingsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("WAREHOUSE_MANAGER");
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: () => apiFetch<{ users: UserRecord[] }>("/api/users"),
  });

  const createUser = useMutation({
    mutationFn: () =>
      apiFetch<{ user: UserRecord }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password, role }),
      }),
    onSuccess: () => {
      setName("");
      setEmail("");
      setPassword("");
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Failed to create user");
    },
  });

  const updateUser = useMutation({
    mutationFn: (payload: { userId: string; isActive?: boolean; role?: UserRole }) =>
      apiFetch("/api/users", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["users"] }),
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
            className="grid gap-3 sm:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault();
              createUser.mutate();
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
            <Input
              type="password"
              name="new-user-password"
              autoComplete="new-password"
              placeholder="Min 8 chars"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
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
            <Button type="submit" disabled={createUser.isPending}>
              {createUser.isPending ? "Creating..." : "Add User"}
            </Button>
          </form>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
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
