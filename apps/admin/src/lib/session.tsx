import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  api,
  ApiError,
  getToken,
  login as apiLogin,
  setToken,
  setUnauthorizedHandler,
  type Category,
  type DiningTable,
  type FeatureKey,
  type MenuItem,
  type Printer,
  type Restaurant,
  type SessionUser,
} from "@workspace/shared";
import { useDataChanged } from "./hooks";
import { cache, offlineCapable, setOnline } from "./offline";

interface SessionState {
  user: SessionUser | null;
  checking: boolean;
  login(email: string, password: string): Promise<SessionUser>;
  logout(): void;
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(!!getToken());

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    cache.clear();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    api<SessionUser>("/auth/me")
      .then((u) => {
        cache.user.set(u);
        setUser(u);
      })
      .catch((e: unknown) => {
        // The desktop app opened without the internet: carry on as whoever was signed in.
        const saved = offlineCapable && e instanceof ApiError && e.status === 0 ? cache.user.get() : null;
        if (saved) {
          setOnline(false);
          setUser(saved);
        } else logout();
      })
      .finally(() => setChecking(false));
  }, [logout]);

  const login = useCallback(async (email: string, password: string) => {
    const u = await apiLogin(email, password);
    if (u.role === "cook" || u.role === "packer") {
      setToken(null);
      throw new Error("Cooks and packing staff sign in on the kitchen screen, not the admin app.");
    }
    cache.user.set(u);
    setUser(u);
    return u;
  }, []);

  return <SessionContext.Provider value={{ user, checking, login, logout }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}

export interface Bootstrap {
  restaurant: Restaurant;
  /** False when nobody can cook or pack: bills are then just bills, with no live orders. */
  hasKitchen: boolean;
  /** Which features the platform owner has switched on. */
  features: Record<FeatureKey, boolean>;
  subscription: { endsAt: string; planName: string | null; maxStaff: number | null } | null;
  categories: Category[];
  menuItems: MenuItem[];
  printers: Printer[];
  tables: DiningTable[];
}

interface BootstrapState {
  data: Bootstrap | null;
  error: string | null;
  reload(): Promise<void>;
}

const BootstrapContext = createContext<BootstrapState | null>(null);

/** Restaurant setup data (menu, categories, printers) shared by every restaurant page. */
export function BootstrapProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const fresh = await api<Bootstrap>("/bootstrap");
      cache.bootstrap.set(fresh);
      setOnline(true);
      setData(fresh);
      setError(null);
    } catch (e) {
      // Without the internet the desktop app uses the copy it saved last time.
      const saved = offlineCapable && e instanceof ApiError && e.status === 0 ? cache.bootstrap.get<Bootstrap>() : null;
      if (saved) {
        setOnline(false);
        setData(saved);
        setError(null);
      } else setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  useDataChanged(reload);
  return <BootstrapContext.Provider value={{ data, error, reload }}>{children}</BootstrapContext.Provider>;
}

/** Null outside the restaurant pages (the platform console has no restaurant). */
export const useOptionalBootstrap = () => useContext(BootstrapContext);

export function useBootstrap() {
  const ctx = useContext(BootstrapContext);
  if (!ctx) throw new Error("useBootstrap outside BootstrapProvider");
  return ctx;
}
