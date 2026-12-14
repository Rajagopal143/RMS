import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  AudioLines,
  BarChart3,
  Building2,
  CalendarCheck,
  ClipboardList,
  CreditCard,
  LayoutGrid,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  ReceiptText,
  Settings,
  Store,
  UsersRound,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@workspace/ui/components/sheet";
import { cn } from "@workspace/ui/lib/utils";
import { api, featureInfo, ROLE_LABEL, setToken, type FeatureKey, type Role, type SessionUser } from "@workspace/shared";
import { toast } from "sonner";
import { useBootstrap, useOptionalBootstrap, useSession } from "../lib/session";
import { desktop } from "../lib/desktop";
import { EmptyState, ErrorNote } from "./bits";
import { RealtimeAlerts } from "./realtime-alerts";
import { UpdateButton } from "./update-button";
import { OfflineBar } from "./offline-bar";
import { VoiceAssistant } from "../assistant/panel";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  /** Hidden when the platform owner switches this feature off. */
  feature?: FeatureKey;
  /** Only for owners who run more than one shop. */
  multiShop?: boolean;
}

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Platform",
    items: [
      { to: "/platform/restaurants", label: "Restaurants", icon: Building2, roles: ["super_admin"] },
      { to: "/platform/plans", label: "Plans", icon: CreditCard, roles: ["super_admin"] },
      { to: "/platform/voice", label: "Voice usage", icon: AudioLines, roles: ["super_admin"] },
    ],
  },
  {
    heading: "Service",
    items: [
      { to: "/pos", label: "Billing", icon: ReceiptText, roles: ["owner", "manager", "cashier"], feature: "billing" },
      { to: "/tables", label: "Tables", icon: LayoutGrid, roles: ["owner", "manager", "cashier"], feature: "tables" },
      { to: "/orders", label: "Live orders", icon: ClipboardList, roles: ["owner", "manager", "cashier"], feature: "billing" },
      { to: "/expenses", label: "Expenses", icon: Wallet, roles: ["owner", "manager", "cashier"], feature: "expenses" },
      { to: "/payroll", label: "Attendance & salaries", icon: CalendarCheck, roles: ["owner", "manager", "cashier"], feature: "payroll" },
      { to: "/dashboard", label: "Sales report", icon: BarChart3, roles: ["owner", "manager"], feature: "reports" },
      { to: "/shops", label: "All shops", icon: Store, roles: ["owner"], multiShop: true },
    ],
  },
  {
    heading: "Setup",
    items: [
      { to: "/menu", label: "Menu", icon: UtensilsCrossed, roles: ["owner", "manager"], feature: "menu" },
      { to: "/printers", label: "Printers", icon: Printer, roles: ["owner", "manager"], feature: "printers" },
      { to: "/staff", label: "Staff logins", icon: UsersRound, roles: ["owner", "manager"], feature: "staff" },
      { to: "/settings", label: "Restaurant", icon: Settings, roles: ["owner"] },
    ],
  },
];

const COLLAPSE_KEY = "rms.sidebarCollapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Sidebar contents, shared by the desktop rail and the phone drawer. */
function Nav({ user, collapsed, onLogout }: { user: SessionUser; collapsed: boolean; onLogout: () => void }) {
  const features = useOptionalBootstrap()?.data?.features;
  return (
    <>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {NAV.map((group) => {
          const items = group.items.filter(
            (i) => i.roles.includes(user.role) && !(i.feature && features?.[i.feature] === false) && !(i.multiShop && (user.shops?.length ?? 0) < 2),
          );
          if (items.length === 0) return null;
          return (
            <div key={group.heading}>
              {collapsed ? (
                <div className="mx-2 mb-2 border-t border-white/10" />
              ) : (
                <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/40">{group.heading}</p>
              )}
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors hover:bg-white/5 hover:text-white",
                      collapsed && "justify-center",
                      isActive && "bg-white/10 font-medium text-white shadow-[inset_3px_0_0_var(--color-turmeric)]",
                    )
                  }
                >
                  <item.icon className="size-4 shrink-0" />
                  {!collapsed && item.label}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
      <div className={cn("border-t border-white/10 py-4 text-xs", collapsed ? "px-2 text-center" : "px-5")}>
        {!collapsed && (
          <>
            <p className="truncate font-medium text-white">{user.name}</p>
            <p className="text-white/50">
              {ROLE_LABEL[user.role]} · {desktop ? "Desktop" : "Browser"}
            </p>
          </>
        )}
        <UpdateButton collapsed={collapsed} />
        <button
          onClick={() => confirm("Sign out of RMS?") && onLogout()}
          title="Sign out"
          className={cn("inline-flex items-center gap-1.5 text-white/70 hover:text-white", !collapsed && "mt-3")}
        >
          <LogOut className="size-3.5" /> {!collapsed && "Sign out"}
        </button>
      </div>
    </>
  );
}

/** An owner with several shops moves to another one. The page reloads so everything shows the new shop. */
export async function switchShop(restaurantId: number) {
  try {
    const res = await api<{ token: string }>("/auth/switch", { method: "POST", body: { restaurantId } });
    setToken(res.token);
    window.location.hash = "#/";
    window.location.reload();
  } catch (e) {
    toast.error((e as Error).message);
  }
}

function Brand({ user, collapsed }: { user: SessionUser; collapsed?: boolean }) {
  const shops = user.shops ?? [];
  return (
    <div className="min-w-0">
      <p className="font-display text-xl font-bold text-white">
        {collapsed ? "R" : "RMS"}
        <span className="text-turmeric">.</span>
      </p>
      {!collapsed &&
        (shops.length > 1 ? (
          // The owner's shops: picking one switches everything to it.
          <select
            aria-label="Shop"
            value={user.restaurantId ?? ""}
            onChange={(e) => void switchShop(Number(e.target.value))}
            className="mt-1 w-full max-w-full truncate rounded-md border border-white/15 bg-white/5 px-1.5 py-1 text-xs text-white outline-none focus:border-turmeric"
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id} className="text-ink">
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="mt-0.5 truncate text-xs text-sidebar-foreground">{user.restaurant?.name ?? "Platform console"}</p>
        ))}
    </div>
  );
}

/** `restaurant` pages wait for the restaurant's setup data before rendering. */
export function AppShell({ restaurant = false }: { restaurant?: boolean }) {
  const { user, logout } = useSession();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  // Close the phone drawer after picking a page.
  useEffect(() => setDrawerOpen(false), [location.pathname]);

  if (!user) return null;

  function toggleCollapsed() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {
        // per-session only
      }
      return !c;
    });
  }

  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      {/* Phone and tablet: top bar with a menu button. */}
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-sidebar px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-sidebar-foreground lg:hidden">
        <button onClick={() => setDrawerOpen(true)} className="-ml-1 rounded-md p-1.5 text-white hover:bg-white/10" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
        <Brand user={user} />
      </header>
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="flex w-72 flex-col gap-0 border-0 bg-sidebar p-0 text-sidebar-foreground">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Pages you can open</SheetDescription>
          <div className="px-5 pb-4 pt-6">
            <Brand user={user} />
          </div>
          <Nav user={user} collapsed={false} onLogout={logout} />
        </SheetContent>
      </Sheet>

      {/* Laptop and desktop: sidebar that collapses to icons. */}
      <aside
        className={cn(
          "sticky top-0 hidden h-svh shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <div className={cn("flex items-start justify-between pb-4 pt-6", collapsed ? "flex-col items-center gap-3 px-2" : "px-5")}>
          <Brand user={user} collapsed={collapsed} />
          <button
            onClick={toggleCollapsed}
            className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>
        <Nav user={user} collapsed={collapsed} onLogout={logout} />
      </aside>

      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{restaurant ? <BootstrapGate /> : <Outlet />}</main>
    </div>
  );
}

function BootstrapGate() {
  const { data, error } = useBootstrap();
  const { user } = useSession();
  const { pathname } = useLocation();
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <p className="text-muted-foreground">Loading restaurant…</p>;
  const off = NAV.flatMap((g) => g.items).find((i) => i.to === pathname)?.feature;
  return (
    <>
      <RealtimeAlerts />
      <OfflineBar />
      {off && !data.features[off] ? (
        <EmptyState title={`${featureInfo(off).label} is switched off`}>This part of the app isn't enabled for your restaurant. Contact support to turn it on.</EmptyState>
      ) : (
        <Outlet />
      )}
      {/* The voice assistant is for whoever runs the restaurant, not for cashiers or floor staff. */}
      {/* The voice assistant is for the restaurant's owner only: not managers, cashiers or floor staff. */}
      {data.features.assistant && user?.role === "owner" && <VoiceAssistant />}
    </>
  );
}
