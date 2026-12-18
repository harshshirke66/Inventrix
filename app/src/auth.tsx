import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError, onSessionExpired, setToken } from "./api";

const TOKEN_KEY = "inventrix_token";

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  mustChangePassword: boolean;
  permissions?: string[];
}

interface Auth {
  user: User | null;
  loading: boolean;
  /** Set when a saved session could not be checked, so the person can retry. */
  offline: string | null;
  retry: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState<string | null>(null);

  const signOut = useCallback(async () => {
    setToken(null);
    setUser(null);
    setOffline(null);
    queryClient.clear();
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }, [queryClient]);

  const loadUser = useCallback(async () => {
    const result = await api<{ user: User }>("/api/auth/me");
    setUser(result.user);
  }, []);

  const restore = useCallback(async () => {
    setLoading(true);
    setOffline(null);
    try {
      const saved = await SecureStore.getItemAsync(TOKEN_KEY);
      if (saved) {
        setToken(saved);
        await loadUser();
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await signOut();
      else setOffline(error instanceof Error ? error.message : "Could not reach the server");
    } finally {
      setLoading(false);
    }
  }, [loadUser, signOut]);

  useEffect(() => {
    onSessionExpired(() => void signOut());
    void restore();
  }, [restore, signOut]);

  const signIn = async (email: string, password: string) => {
    setToken(null);
    const result = await api<{ token: string }>("/api/auth/login", {
      method: "POST",
      body: { email: email.trim().toLowerCase(), password },
    });
    setToken(result.token);
    await SecureStore.setItemAsync(TOKEN_KEY, result.token);
    await loadUser();
  };

  const changePassword = async (newPassword: string) => {
    await api("/api/auth/me", { method: "PATCH", body: { newPassword } });
    await loadUser();
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, offline, retry: restore, signIn, signOut, changePassword }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth needs AuthProvider");
  return auth;
}
