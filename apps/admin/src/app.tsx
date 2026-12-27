import { lazy, Suspense } from "react";
import { HashRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { Toaster } from "@workspace/ui/components/sonner";
import { BootstrapProvider, SessionProvider, useSession } from "./lib/session";
import { MotionRoot } from "@workspace/ui/components/motion";
import { Logo } from "@workspace/ui/components/brand";
import { AppShell } from "./components/app-shell";
import { ConfirmHost } from "./components/confirm-host";
import { LoginPage } from "./pages/login";
import { PosPage } from "./pages/pos";
import { OrdersPage } from "./pages/orders";
import { TablesPage } from "./pages/tables";
import type { Role } from "@workspace/shared";

// Service pages load with the app so the counter never waits; the rest load when first opened.
const WelcomePage = lazy(() => import("./pages/welcome").then((m) => ({ default: m.WelcomePage })));
const DashboardPage = lazy(() => import("./pages/dashboard").then((m) => ({ default: m.DashboardPage })));
const MenuPage = lazy(() => import("./pages/menu").then((m) => ({ default: m.MenuPage })));
const PrintersPage = lazy(() => import("./pages/printers").then((m) => ({ default: m.PrintersPage })));
const StaffPage = lazy(() => import("./pages/staff").then((m) => ({ default: m.StaffPage })));
const SettingsPage = lazy(() => import("./pages/settings").then((m) => ({ default: m.SettingsPage })));
const ExpensesPage = lazy(() => import("./pages/expenses").then((m) => ({ default: m.ExpensesPage })));
const RestaurantsPage = lazy(() => import("./pages/platform/restaurants").then((m) => ({ default: m.RestaurantsPage })));
const PlansPage = lazy(() => import("./pages/platform/plans").then((m) => ({ default: m.PlansPage })));

function Guard({ roles }: { roles: Role[] }) {
  const { user } = useSession();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

function Home() {
  const { user } = useSession();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "super_admin") return <Navigate to="/platform/restaurants" replace />;
  // Owners and managers start with the numbers; cashiers start billing.
  return <Navigate to={user.role === "cashier" ? "/pos" : "/dashboard"} replace />;
}

function Routed() {
  const { user, checking } = useSession();
  const { pathname } = useLocation();
  const loading = (
    <div className="navy-ground grid min-h-svh place-items-center" role="status" aria-label="Loading">
      <Logo className="size-14 animate-pulse rounded-2xl" />
    </div>
  );
  // Public: shown without waiting for the server or a session.
  if (pathname === "/welcome") {
    return (
      <Suspense fallback={loading}>
        <WelcomePage />
      </Suspense>
    );
  }
  if (checking) return loading;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/" element={<Home />} />
      <Route element={<Guard roles={["super_admin"]} />}>
        <Route element={<AppShell />}>
          <Route path="/platform/restaurants" element={<RestaurantsPage />} />
          <Route path="/platform/plans" element={<PlansPage />} />
        </Route>
      </Route>
      <Route element={<Guard roles={["owner", "manager", "cashier"]} />}>
        <Route
          element={
            <BootstrapProvider>
              <AppShell restaurant />
            </BootstrapProvider>
          }
        >
          <Route path="/pos" element={<PosPage />} />
          <Route path="/tables" element={<TablesPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route element={<Guard roles={["owner", "manager"]} />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/menu" element={<MenuPage />} />
            <Route path="/printers" element={<PrintersPage />} />
            <Route path="/staff" element={<StaffPage />} />
          </Route>
          <Route element={<Guard roles={["owner"]} />}>
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <MotionRoot>
      <SessionProvider>
        <HashRouter>
          <Routed />
        </HashRouter>
        <ConfirmHost />
        <Toaster theme="light" position="top-right" offset={{ top: 76, right: 20 }} mobileOffset={{ top: 72 }} richColors closeButton />
      </SessionProvider>
    </MotionRoot>
  );
}
