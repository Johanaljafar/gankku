import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { api, markSessionReady, setApiToken, setUnauthorizedHandler } from "@/src/api";
import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";

const TOKEN_KEY = "auth_token";
const USER_KEY = "auth_user_id";

type AuthState = {
  ready: boolean;
  token: string | null;
  userId: string | null;
  signIn: (token: string, userId: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  const clear = useCallback(async () => {
    await storage.secureRemove(TOKEN_KEY);
    await storage.secureRemove(USER_KEY);
    setApiToken(null);
    setToken(null);
    setUserId(null);
    queryClient.clear();
  }, []);

  useEffect(() => {
    (async () => {
      const t = await storage.secureGet(TOKEN_KEY, null);
      const u = await storage.secureGet(USER_KEY, null);
      if (typeof t === "string" && typeof u === "string") {
        setApiToken(t, u);
        setToken(t);
        setUserId(u);
      }
      markSessionReady();
      setReady(true);
    })();
    setUnauthorizedHandler(() => {
      clear();
    });
  }, [clear]);

  const signIn = useCallback(async (t: string, u: string) => {
    await storage.secureSet(TOKEN_KEY, t);
    await storage.secureSet(USER_KEY, u);
    setApiToken(t, u);
    setToken(t);
    setUserId(u);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // token may already be invalid
    }
    await clear();
  }, [clear]);

  const value = useMemo(() => ({ ready, token, userId, signIn, signOut }), [ready, token, userId, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
