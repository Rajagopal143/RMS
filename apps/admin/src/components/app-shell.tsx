import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { LogOut, MoreHorizontal, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion, PageTransition } from "@workspace/ui/components/motion";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@workspace/ui/components/sheet";
import { Logo } from "@workspace/ui/components/brand";
import { cn } from "@workspace/ui/lib/utils";
import { ROLE_LABEL, type SessionUser } from "@workspace/shared";
import { useBootstrap, useSession } from "../lib/session";
import { desktop } from "../lib/desktop";
import { navFor, type NavItem } from "../lib/nav";
import { ErrorNote, PageSkeleton } from "./bits";
import { CommandPalette } from "./command-palette";
import { ErrorBoundary } from "./error-boundary";
import { RealtimeAlerts } from "./realtime-alerts";
import { Avatar, HelpSheet, Topbar } from "./topbar";

const COLLAPSE_KEY = "rms.sidebarCollapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Sidebar contents, shared by the desktop rail and the phone drawer. */
function Nav({ id, user, collapsed, onLogout }: { id: string; user: SessionUser; collapsed: boolean; onLogout: () => void }) {
  return (
    <>
      <nav aria-label="Main" className="scrollbar-none flex-1 space-y-6 overflow-y-auto px-3 py-3">
        {navFor(user.role).map((group) => (
          <div key={group.heading}>
            {collapsed ? <div className="mx-2 mb-2 border-t border-white/10" /> : <p className="px-3 pb-2 text-xs font-medium text-white/60">{group.heading}</p>}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    cn(
                      "group relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:text-white",
                      collapsed && "justify-center px-0",
                      isActive ? "font-semibold text-white" : "hover:bg-white/5",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId={`nav-active-${id}`}
                          transition={{ type: "spring", stiffness: 420, damping: 36 }}
                          className="absolute inset-0 rounded-xl border border-white/10 bg-gradient-to-r from-royal/70 to-royal/25 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]"
                        />
                      )}
                      <item.icon className={cn("relative size-4.5 shrink-0 transition-colors", isActive ? "text-teal-bright" : "group-hover:text-white")} />
                      {!collapsed && <span className="relative">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className={cn("flex items-center gap-3 border-t border-white/10 p-4", collapsed && "flex-col px-2")}>
        <Avatar name={user.name} />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="truncate text-xs text-white/60">
              {ROLE_LABEL[user.role]} · {desktop ? "Desktop" : "Browser"}
            </p>
          </div>
        )}
        <button onClick={onLogout} title="Sign out" aria-label="Sign out" className="rounded-lg p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white">
          <LogOut className="size-4" />
        </button>
      </div>
    </>
  );
}

function Brand({ user, collapsed }: { user: SessionUser; collapsed?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Logo />
      {!collapsed && (
        <div className="min-w-0">
          <p className="font-display text-lg leading-tight font-bold text-white">RMS</p>
          <p className="truncate text-xs text-sidebar-foreground">{user.restaurant?.name ?? "Platform console"}</p>
        </div>
      )}
    </div>
  );
}

/** Phones: the pages used most during service, within thumb reach. */
function BottomNav({ items, onMore }: { items: NavItem[]; onMore: () => void }) {
  return (
    <nav aria-label="Quick pages" className="glass fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-border/70 pb-[env(safe-area-inset-bottom)] lg:hidden">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} className={({ isActive }) => cn("relative flex h-15 flex-col items-center justify-center gap-1 text-[11px]", isActive ? "font-semibold text-royal" : "text-muted-foreground")}>
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="bottom-active" transition={{ type: "spring", stiffness: 420, damping: 36 }} className="absolute top-0 h-0.5 w-9 rounded-full bg-royal" />}
              <item.icon className="size-5" />
              {item.label}
            </>
          )}
        </NavLink>
      ))}
      <button onClick={onMore} className="flex h-15 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground">
        <MoreHorizontal className="size-5" /> More
      </button>
    </nav>
  );
}

const isTyping = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

function useShortcuts({ items, onSearch, onHelp }: { items: NavItem[]; onSearch: () => void; onHelp: () => void }) {
  const navigate = useNavigate();
  const latest = useRef({ items, onSearch, onHelp, navigate });
  useEffect(() => {
    latest.current = { items, onSearch, onHelp, navigate };
  });
  useEffect(() => {
    let goPressedAt = 0;
    function onKey(e: KeyboardEvent) {
      const { items, onSearch, onHelp, navigate } = latest.current;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onSearch();
        return;
      }
      // Never steal keys from a form or an open dialog.
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector("[role=dialog],[role=alertdialog]")) return;
      if (e.key === "/") {
        const field = document.querySelector<HTMLInputElement>("[data-page-search]");
        e.preventDefault();
        if (field) field.focus();
        else onSearch();
      } else if (e.key === "?") {
        onHelp();
      } else if (e.key.toLowerCase() === "g") {
        goPressedAt = Date.now();
      } else if (Date.now() - goPressedAt < 1200) {
        goPressedAt = 0;
        const target = items.find((i) => i.key === e.key.toLowerCase());
        if (target) navigate(target.to);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** `restaurant` pages wait for the restaurant's setup data before rendering. */
export function AppShell({ restaurant = false }: { restaurant?: boolean }) {
  const { user, logout } = useSession();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const location = useLocation();
  // The phone drawer belongs to the page it was opened on, so picking another page closes it.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawerOpen = drawerPath === location.pathname;
  const setDrawerOpen = (open: boolean) => setDrawerPath(open ? location.pathname : null);
  const items = user ? navFor(user.role).flatMap((g) => g.items) : [];

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const label = items.find((i) => i.to === location.pathname)?.label;
  useEffect(() => {
    document.title = label ? `${label} · RMS` : "RMS";
  }, [label]);

  useShortcuts({ items, onSearch: () => setSearchOpen(true), onHelp: () => setHelpOpen(true) });

  if (!user) return null;

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      // per-session only
    }
  }

  return (
    <div className="app-ground flex min-h-svh">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }} className="sr-only z-50 rounded-lg bg-royal px-4 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="navy-ground flex w-72 flex-col gap-0 border-0 p-0 text-sidebar-foreground [&>button]:text-white">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Pages you can open</SheetDescription>
          <div className="px-5 pt-5 pb-3">
            <Brand user={user} />
          </div>
          <Nav id="drawer" user={user} collapsed={false} onLogout={logout} />
        </SheetContent>
      </Sheet>

      {/* Laptop and desktop: sidebar that collapses to icons. */}
      <aside
        className={cn(
          "navy-ground sticky top-0 hidden h-svh shrink-0 flex-col overflow-hidden text-sidebar-foreground transition-[width] duration-300 ease-out-soft lg:flex",
          collapsed ? "w-18" : "w-62",
        )}
      >
        <div className={cn("flex items-center justify-between gap-2 pt-5 pb-3", collapsed ? "flex-col px-2" : "px-5")}>
          <Brand user={user} collapsed={collapsed} />
          <button
            onClick={toggleCollapsed}
            className="rounded-lg p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>
        <Nav id="rail" user={user} collapsed={collapsed} onLogout={logout} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar restaurant={restaurant} onSearch={() => setSearchOpen(true)} onMenu={() => setDrawerOpen(true)} onHelp={() => setHelpOpen(true)} />
        <main id="main" tabIndex={-1} className={cn("mx-auto w-full flex-1 px-4 pt-5 pb-24 outline-none sm:px-6 lg:px-8 lg:pt-7 lg:pb-10", location.pathname !== "/pos" && "max-w-[1440px]")}>
          {restaurant ? <BootstrapGate /> : <Page />}
        </main>
      </div>

      <BottomNav items={items.slice(0, 4)} onMore={() => setDrawerOpen(true)} />
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <HelpSheet open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}

function Page() {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary key={pathname}>
      <Suspense fallback={<PageSkeleton />}>
        <PageTransition key={pathname}>
          <Outlet />
        </PageTransition>
      </Suspense>
    </ErrorBoundary>
  );
}

function BootstrapGate() {
  const { data, error, reload } = useBootstrap();
  if (error && !data) return <ErrorNote onRetry={() => void reload()}>{error}</ErrorNote>;
  if (!data) return <PageSkeleton />;
  return (
    <>
      <RealtimeAlerts />
      <Page />
    </>
  );
}
