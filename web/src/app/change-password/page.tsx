"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Where someone who signed in with a temporary password picks their own. */
export default function ChangePasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = Boolean(confirm) && password !== confirm;

  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/auth/me", { method: "PATCH", body: JSON.stringify({ newPassword: password }) }),
    onSuccess: () => window.location.assign("/"),
    onError: () => {},
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" />
            Set your password
          </CardTitle>
          <CardDescription>
            You signed in with a temporary password. Choose your own to continue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!mismatch) save.mutate();
            }}
          >
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="New password (min 8 characters)"
              aria-label="New password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="Type it again"
              aria-label="Confirm new password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            {mismatch && <p className="text-xs text-red-600">The two passwords do not match.</p>}
            {save.error && <p className="text-xs text-red-600">{save.error.message}</p>}
            <Button type="submit" className="w-full" disabled={save.isPending || mismatch}>
              {save.isPending ? "Saving..." : "Save password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
