import { useCallback, useEffect, useState } from "react";
import type { AuthState, Captcha } from "../../../shared/types";
import { api, ApiClientError, type LoginPayload } from "../lib/api";

const EMPTY: AuthState = { authenticated: false, user: null, expiresAt: null };

export interface UseAuth {
  auth: AuthState;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => Promise<void>;
}

export function useAuth(): UseAuth {
  const [auth, setAuth] = useState<AuthState>(EMPTY);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setAuth(await api.me());
    } catch {
      setAuth(EMPTY);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (payload: LoginPayload) => {
    const result = await api.login(payload);
    setAuth({ authenticated: true, user: result.user, expiresAt: result.expiresAt });
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setAuth(EMPTY);
    }
  }, []);

  return { auth, loading, refresh, login, logout };
}

export function useCaptcha(): {
  captcha: Captcha | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
} {
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCaptcha(await api.captcha());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat captcha.");
      setCaptcha(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { captcha, loading, error, reload };
}
