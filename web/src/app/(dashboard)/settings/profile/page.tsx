"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { KeyRound, ShieldCheck } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { ROLE_LABELS, type UserRole } from "@/lib/rbac";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface MeResponse {
  user: {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    permissions: string[];
  };
}

export default function ProfileSettingsPage() {
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => apiFetch<MeResponse>("/api/auth/me"),
  });

  const updateProfile = useMutation({
    mutationFn: () =>
      apiFetch("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          ...(name.trim() ? { name: name.trim() } : {}),
          ...(newPassword ? { currentPassword, newPassword } : {}),
        }),
      }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setError(null);
      setMessage("Profile updated successfully.");
    },
    onError: (err) => {
      setMessage(null);
      setError(err instanceof ApiClientError ? err.message : "Failed to update profile");
    },
  });

  return (
    <div className="space-y-6">
      <div className="border-b pb-4">
        <h1 className="text-lg font-semibold text-slate-900">Account & Security</h1>
        <p className="text-xs text-slate-500">
          View your assigned permissions and update your password.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Profile & Password
            </CardTitle>
            <CardDescription>
              Signed in as {data?.user.email ?? "..."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                updateProfile.mutate();
              }}
            >
              <Input
                placeholder={data?.user.name ?? "Display name"}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                type="password"
                placeholder="Current password (required for password change)"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <Input
                type="password"
                placeholder="New password (min 8 characters)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
              />
              <Button type="submit" disabled={updateProfile.isPending}>
                {updateProfile.isPending ? "Saving..." : "Save Changes"}
              </Button>
              {message && <p className="text-xs text-emerald-700">{message}</p>}
              {error && <p className="text-xs text-red-600">{error}</p>}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Role & Effective Permissions
            </CardTitle>
            <CardDescription>
              Role: {data?.user.role ? ROLE_LABELS[data.user.role] : "..."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {data?.user.permissions.map((perm) => (
              <Badge key={perm} variant="outline" className="font-mono text-[11px]">
                {perm}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
