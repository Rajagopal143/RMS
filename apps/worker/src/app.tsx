import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Logo } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { MotionRoot, Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { Toaster } from "@workspace/ui/components/sonner";
import {
  api,
  getServerHost,
  getToken,
  login,
  setServerHost,
  setToken,
  setUnauthorizedHandler,
  type Category,
  type MenuItem,
  type SessionUser,
} from "@workspace/shared";
import { KitchenScreen } from "./kitchen";
import { PackingScreen } from "./packing";
import { WaiterScreen } from "./waiter";

export interface Workspace {
  user: SessionUser;
  categories: Category[];
  menu: MenuItem[];
  logout(): void;
}

export function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [checking, setChecking] = useState(!!getToken());

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const load = useCallback(async (u: SessionUser) => {
    const boot = await api<{ categories: Category[]; menuItems: MenuItem[] }>("/bootstrap");
    setCategories(boot.categories);
    setMenu(boot.menuItems);
    setUser(u);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    api<SessionUser>("/auth/me")
      .then(load)
      .catch(logout)
      .finally(() => setChecking(false));
  }, [load, logout]);

  // Keep role, categories and menu current: a manager may change them while this screen is open.
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (!getToken()) return;
      api<SessionUser>("/auth/me")
        .then(load)
        .catch(() => undefined);
    };
    const timer = setInterval(refresh, 30_000);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?.id, load]); // eslint-disable-line react-hooks/exhaustive-deps

  if (checking) {
    return (
      <div className="navy-ground grid min-h-svh place-items-center" role="status" aria-label="Loading">
        <Logo className="size-14 animate-pulse rounded-2xl" />
      </div>
    );
  }
  if (!user) {
    return (
      <MotionRoot>
        <Login onLogin={load} />
      </MotionRoot>
    );
  }
  const ws: Workspace = { user, categories, menu, logout };
  return (
    <MotionRoot>
      <Home ws={ws} />
      <Toaster position="top-center" theme="light" richColors />
    </MotionRoot>
  );
}

/** Waiters get their tables; cooks their foods; packers packing; managers can switch between categories. */
function Home({ ws }: { ws: Workspace }) {
  const { user, categories } = ws;
  const [view, setView] = useState<number | "packing">(
    user.role === "packer" || user.role === "cashier" ? "packing" : (categories[0]?.id ?? "packing"),
  );

  if (user.role === "cook") {
    const mine = categories.filter((c) => user.categoryIds.includes(c.id));
    if (mine.length === 0) {
      return (
        <Message ws={ws} title="No food categories yet">
          Your manager hasn't picked which foods you cook. Ask them to add categories to your login.
        </Message>
      );
    }
    return <KitchenScreen ws={ws} title={mine.map((c) => c.name).join(" · ")} color={mine[0]!.color} />;
  }
  if (user.role === "waiter") return <WaiterScreen ws={ws} menu={ws.menu} />;
  if (user.role === "packer" || user.role === "cashier") return <PackingScreen ws={ws} />;

  const switcher = (
    <div className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6" role="group" aria-label="Kitchen screen">
      {[...categories, { id: "packing" as const, name: "Packing", color: "#2dd4bf" }].map((c) => (
        <button
          key={c.id}
          aria-pressed={view === c.id}
          onClick={() => setView(c.id)}
          className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm whitespace-nowrap transition-colors ${view === c.id ? "bg-white font-semibold text-navy" : "bg-white/8 text-white/80 hover:bg-white/15"}`}
        >
          <span className="size-2 rounded-full" style={{ background: c.color }} />
          {c.name}
        </button>
      ))}
    </div>
  );

  const category = categories.find((c) => c.id === view);
  return category ? (
    <KitchenScreen key={category.id} ws={ws} title={category.name} color={category.color} categoryId={category.id} switcher={switcher} />
  ) : (
    <PackingScreen ws={ws} switcher={switcher} />
  );
}

function Message({ ws, title, children }: { ws: Workspace; title: string; children: ReactNode }) {
  return (
    <div className="navy-ground grid min-h-svh place-items-center px-6 text-center text-white">
      <div>
        <Logo className="mx-auto mb-6 size-14 rounded-2xl" />
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="mx-auto mt-2 max-w-sm text-white/75">{children}</p>
        <Button variant="secondary" size="lg" className="mt-6" onClick={ws.logout}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (u: SessionUser) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [server, setServer] = useState(getServerHost());
  const [showServer, setShowServer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setServerHost(server);
    try {
      const u = await login(email, password);
      if (u.role === "super_admin") {
        setToken(null);
        throw new Error("Platform accounts use the admin app.");
      }
      await onLogin(u);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="navy-ground grid min-h-svh place-items-center px-4 py-10">
      <Stagger className="w-full max-w-sm">
        <StaggerItem className="mb-7 text-center text-white">
          <Logo className="mx-auto mb-5 size-14 rounded-2xl" />
          <h1 className="text-3xl font-bold">Start your shift</h1>
          <p className="mt-1.5 text-sm text-white/75">For waiters, cooks and packers</p>
        </StaggerItem>
        <StaggerItem>
          <form onSubmit={submit} className="space-y-5 rounded-2xl bg-card p-6 shadow-float">
            <div className="grid gap-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" className="h-12 sm:h-12" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  className="h-12 pr-12 sm:h-12"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            {showServer ? (
              <div className="grid gap-1.5">
                <Label htmlFor="server">Server address</Label>
                <Input id="server" className="h-12 sm:h-12" placeholder="192.168.1.20" value={server} onChange={(e) => setServer(e.target.value)} />
              </div>
            ) : (
              <button type="button" className="min-h-8 text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setShowServer(true)}>
                Server: {server} · Change
              </button>
            )}
            {error && (
              <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger-ink">
                {error}
              </p>
            )}
            <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"} {!busy && <ArrowRight />}
            </Button>
          </form>
        </StaggerItem>
      </Stagger>
    </div>
  );
}
