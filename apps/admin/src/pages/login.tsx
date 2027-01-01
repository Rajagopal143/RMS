import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ArrowRight, BarChart3, ChefHat, Eye, EyeOff, LayoutGrid } from "lucide-react";
import { Logo } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { getServerHost, setServerHost } from "@workspace/shared";
import { useSession } from "../lib/session";
import { ErrorNote, FormField } from "../components/bits";

const POINTS = [
  { icon: LayoutGrid, title: "Every table, live", text: "Orders, rounds and open bills as they happen." },
  { icon: ChefHat, title: "Straight to the right cook", text: "Each food goes to the kitchen screen that makes it." },
  { icon: BarChart3, title: "Know today's numbers today", text: "Sales, spending and best sellers, updated with every order." },
];

export function LoginPage() {
  const { login } = useSession();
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
      await login(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-svh bg-card lg:grid-cols-[1.1fr_1fr]">
      <section className="navy-ground relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex xl:p-16">
        <div className="flex items-center gap-3">
          <Logo className="size-10" />
          <span className="text-xl font-bold">RMS</span>
        </div>
        <Stagger step={0.09} className="max-w-lg">
          <StaggerItem>
            <h2 className="text-4xl leading-[1.1] font-bold text-balance xl:text-5xl">Your counter, kitchen and tables on one page.</h2>
          </StaggerItem>
          <ul className="mt-10 space-y-6">
            {POINTS.map((p) => (
              <li key={p.title}>
                <StaggerItem className="flex gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/8 text-teal-bright">
                    <p.icon className="size-5" />
                  </span>
                  <span>
                    <span className="block font-semibold">{p.title}</span>
                    <span className="text-sm text-white/70">{p.text}</span>
                  </span>
                </StaggerItem>
              </li>
            ))}
          </ul>
        </Stagger>
        <p className="text-sm text-white/60">Restaurant Management System</p>
      </section>

      <section className="app-ground relative isolate before:absolute! grid place-items-center px-5 py-10">
        <Stagger className="w-full max-w-sm">
          <StaggerItem>
            <Logo className="mb-6 size-12 lg:hidden" />
            <h1 className="text-3xl font-bold">Sign in</h1>
            <p className="mt-1.5 text-sm text-pretty text-muted-foreground">For owners, managers and cashiers. Kitchen, packing and waiter logins use the kitchen screen.</p>
          </StaggerItem>
          <StaggerItem>
            <form onSubmit={submit} className="mt-8 space-y-5">
              <FormField label="Email" htmlFor="email">
                <Input id="email" type="email" autoFocus autoComplete="username" required className="h-11 sm:h-11" value={email} onChange={(e) => setEmail(e.target.value)} />
              </FormField>
              <FormField label="Password" htmlFor="password">
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    className="h-11 pr-11 sm:h-11"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </FormField>
              {showServer ? (
                <FormField label="Server address" htmlFor="server" hint="IP or hostname of the computer running RMS.">
                  <Input id="server" value={server} onChange={(e) => setServer(e.target.value)} placeholder="192.168.1.20" />
                </FormField>
              ) : (
                <button type="button" className="text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setShowServer(true)}>
                  Server: {server} · Change
                </button>
              )}
              {error && <ErrorNote>{error}</ErrorNote>}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? "Signing in…" : "Sign in"} {!busy && <ArrowRight />}
              </Button>
            </form>
            <p className="mt-6 text-center text-sm text-muted-foreground">
              New to RMS?{" "}
              <Link to="/welcome" className="font-semibold text-royal underline-offset-4 hover:underline">
                See what it does
              </Link>
            </p>
          </StaggerItem>
        </Stagger>
      </section>
    </div>
  );
}
