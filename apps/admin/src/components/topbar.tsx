import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Bell, BellRing, CircleCheck, CircleHelp, Info, LogOut, Menu, Plus, Search, TriangleAlert } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@workspace/ui/components/sheet";
import { cn } from "@workspace/ui/lib/utils";
import { ROLE_LABEL, type SessionUser } from "@workspace/shared";
import { useSession } from "../lib/session";
import { ago, useNow, useRealtime } from "../lib/hooks";
import { navFor, QUICK_ACTIONS, PALETTE_KEYS } from "../lib/nav";
import { clearNotifications, markAllRead, markRead, useNotifications, type Note } from "../lib/notifications";
import { LiveDot } from "./bits";

export function Topbar({ restaurant, onSearch, onMenu, onHelp }: { restaurant: boolean; onSearch: () => void; onMenu: () => void; onHelp: () => void }) {
  const { user } = useSession();
  const { pathname } = useLocation();
  if (!user) return null;
  const page = navFor(user.role)
    .flatMap((g) => g.items)
    .find((i) => i.to === pathname);

  return (
    <header className="glass sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-border/70 px-3 sm:px-6 lg:px-8">
      <Button variant="ghost" size="icon-lg" className="lg:hidden" onClick={onMenu} aria-label="Open menu">
        <Menu className="size-5" />
      </Button>
      <div className="min-w-0 max-lg:flex-1">
        <p className="truncate text-xs text-muted-foreground">{user.restaurant?.name ?? "Platform console"}</p>
        <p className="truncate text-sm font-semibold">{page?.label ?? "RMS"}</p>
      </div>

      <button
        onClick={onSearch}
        className="mx-auto hidden h-10 w-full max-w-md items-center gap-2.5 rounded-xl border bg-card/70 px-3 text-sm text-muted-foreground transition-colors hover:border-royal/40 hover:bg-card lg:flex"
      >
        <Search className="size-4" /> Search
        <kbd className="ml-auto rounded-md border bg-muted px-1.5 py-0.5 font-sans text-[11px]">{PALETTE_KEYS}</kbd>
      </button>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <Button variant="ghost" size="icon-lg" className="lg:hidden" onClick={onSearch} aria-label="Search">
          <Search className="size-5" />
        </Button>
        {restaurant && <Connection />}
        <QuickActions user={user} />
        {restaurant && <NotificationCentre />}
        <Button variant="ghost" size="icon-lg" className="max-sm:hidden" onClick={onHelp} aria-label="Help" title="Help and shortcuts (?)">
          <CircleHelp className="size-5" />
        </Button>
        <UserMenu user={user} onHelp={onHelp} />
      </div>
    </header>
  );
}

function Connection() {
  const live = useRealtime();
  return (
    <span className="mr-2 max-md:hidden">
      <LiveDot live={live} />
    </span>
  );
}

function QuickActions({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-lg" aria-label="Quick actions" title="Quick actions">
          <Plus className={cn("size-5 transition-transform duration-200", open && "rotate-45")} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-1.5">
        {QUICK_ACTIONS.filter((a) => a.roles.includes(user.role)).map((a) => (
          <button
            key={a.to}
            onClick={() => {
              setOpen(false);
              navigate(a.to);
            }}
            className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-muted"
          >
            <a.icon className="size-4 text-royal" /> {a.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

const TONE = {
  info: { icon: Info, cls: "bg-royal-soft text-royal" },
  success: { icon: CircleCheck, cls: "bg-success-soft text-success-ink" },
  warning: { icon: TriangleAlert, cls: "bg-warning-soft text-warning-ink" },
} as const;

function NotificationCentre() {
  const [open, setOpen] = useState(false);
  const notes = useNotifications();
  const now = useNow();
  const navigate = useNavigate();
  const unread = notes.filter((n) => !n.read).length;

  function openNote(note: Note) {
    markRead(note.id);
    setOpen(false);
    if (note.to) navigate(note.to);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          {unread ? <BellRing className="size-5" /> : <Bell className="size-5" />}
          {unread > 0 && (
            <span key={unread} className="absolute top-0.5 right-0.5 grid h-4.5 min-w-4.5 animate-in place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-white zoom-in-50">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-semibold">Notifications</p>
          {unread > 0 && (
            <button onClick={markAllRead} className="text-xs font-semibold text-royal hover:underline">
              Mark all read
            </button>
          )}
        </div>
        {notes.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-pretty text-muted-foreground">
            Nothing yet. You'll hear when waiters send orders, takeaway is ready to pack, or a table is ready for its bill.
          </p>
        ) : (
          <>
            <ul className="scroll-thin max-h-[min(60dvh,24rem)] overflow-y-auto p-1.5">
              {notes.map((n) => {
                const { icon: Icon, cls } = TONE[n.tone];
                return (
                  <li key={n.id}>
                    <button onClick={() => openNote(n)} className="flex w-full items-start gap-3 rounded-lg p-2.5 text-left text-sm hover:bg-muted">
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", cls)}>
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block", !n.read && "font-semibold")}>{n.title}</span>
                        <span className="block text-xs text-muted-foreground">{n.body}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
                        {ago(new Date(n.at).toISOString(), now)}
                        {!n.read && <span className="size-2 rounded-full bg-royal" role="img" aria-label="Unread" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="border-t px-4 py-2.5 text-right">
              <button onClick={clearNotifications} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
                Clear all
              </button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-royal to-teal text-xs font-bold text-white", className)}>
      {initials}
    </span>
  );
}

function UserMenu({ user, onHelp }: { user: SessionUser; onHelp: () => void }) {
  const { logout } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="ml-1 rounded-full transition-transform active:scale-95" aria-label="Your account">
          <Avatar name={user.name} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1.5">
        <div className="flex items-center gap-3 border-b px-2.5 pt-2 pb-3">
          <Avatar name={user.name} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            <p className="text-xs text-muted-foreground">{ROLE_LABEL[user.role]}</p>
          </div>
        </div>
        <button
          onClick={() => {
            setOpen(false);
            onHelp();
          }}
          className="mt-1.5 flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-sm hover:bg-muted"
        >
          <CircleHelp className="size-4" /> Help and shortcuts
        </button>
        <button onClick={logout} className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-sm hover:bg-muted">
          <LogOut className="size-4" /> Sign out
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** Help for the page that's open, plus the keyboard shortcuts. */
export function HelpSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useSession();
  const { pathname } = useLocation();
  if (!user) return null;
  const items = navFor(user.role).flatMap((g) => g.items);
  const page = items.find((i) => i.to === pathname);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[min(24rem,90vw)] gap-0 overflow-y-auto bg-card p-6">
        <SheetTitle className="text-xl">{page ? `About ${page.label}` : "Help"}</SheetTitle>
        <SheetDescription className="sr-only">How this page works, and keyboard shortcuts</SheetDescription>
        {page && (
          <ul className="mt-4 space-y-3 text-sm text-pretty">
            {page.help.map((line) => (
              <li key={line} className="flex gap-3">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal" />
                {line}
              </li>
            ))}
          </ul>
        )}
        <h3 className="mt-8 mb-2 font-semibold max-sm:hidden">Keyboard shortcuts</h3>
        <dl className="divide-y text-sm max-sm:hidden">
          <Shortcut keys={[PALETTE_KEYS]} label="Search everything" />
          <Shortcut keys={["/"]} label="Search this page" />
          <Shortcut keys={["?"]} label="Open help" />
          {items.map((i) => (
            <Shortcut key={i.to} keys={["G", i.key.toUpperCase()]} label={i.label} />
          ))}
        </dl>
      </SheetContent>
    </Sheet>
  );
}

function Shortcut({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between py-2">
      <dt>{label}</dt>
      <dd className="flex items-center gap-1 text-xs text-muted-foreground">
        {keys.map((k, i) => (
          <span key={k} className="flex items-center gap-1">
            {i > 0 && "then"}
            <kbd className="rounded-md border bg-muted px-1.5 py-0.5 font-sans">{k}</kbd>
          </span>
        ))}
      </dd>
    </div>
  );
}
