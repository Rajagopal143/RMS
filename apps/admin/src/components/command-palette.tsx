import { useNavigate } from "react-router";
import { Armchair, ClipboardList, LogOut, UtensilsCrossed } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@workspace/ui/components/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@workspace/ui/components/dialog";
import { money, ORDER_TYPE_LABEL, type Order } from "@workspace/shared";
import { useOptionalBootstrap, useSession } from "../lib/session";
import { useApi } from "../lib/hooks";
import { navFor, QUICK_ACTIONS } from "../lib/nav";
import { StatusPill } from "./bits";

/**
 * Every word typed must appear, and matches at the start of a word rank first. The library's default
 * accepts scattered letters, which put Printers above Paneer Tikka for "paneer".
 */
function rank(value: string, search: string) {
  const text = ` ${value.toLowerCase()}`;
  let score = 1;
  for (const word of search.toLowerCase().split(/\s+/).filter(Boolean)) {
    if (!text.includes(word)) return 0;
    if (!text.includes(` ${word}`) && !text.includes(`#${word}`)) score /= 2;
  }
  return score;
}

/** Search across pages, actions, tables, the menu and recent orders. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl sm:p-0">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">Find a page, action, table, food or order</DialogDescription>
        <Results onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Results({ onDone }: { onDone: () => void }) {
  const { user, logout } = useSession();
  const setup = useOptionalBootstrap()?.data;
  const navigate = useNavigate();
  const { data: orders } = useApi<Order[]>(setup ? "/orders?limit=50" : null);
  if (!user) return null;
  const isManager = user.role === "owner" || user.role === "manager";

  const go = (to: string) => () => {
    onDone();
    navigate(to);
  };

  return (
    <Command filter={rank} className="**:data-[slot=command-input-wrapper]:h-14 **:data-[slot=command-input-wrapper]:px-4 [&_[cmdk-group]]:px-2 [&_[cmdk-item]]:min-h-11 [&_[cmdk-item]]:px-3">
      <CommandInput placeholder={setup ? "Search pages, foods, tables and orders" : "Search pages and actions"} className="text-base" />
      <CommandList className="scroll-thin py-1">
        <CommandEmpty>Nothing matches. Try a food, a table name or an order number.</CommandEmpty>
        <CommandGroup heading="Actions">
          {QUICK_ACTIONS.filter((a) => a.roles.includes(user.role)).map((a) => (
            <CommandItem key={a.to} value={`action ${a.label}`} onSelect={go(a.to)}>
              <a.icon /> {a.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Pages">
          {navFor(user.role)
            .flatMap((g) => g.items)
            .map((i) => (
              <CommandItem key={i.to} value={`page ${i.label}`} onSelect={go(i.to)}>
                <i.icon /> {i.label}
                <CommandShortcut className="max-sm:hidden">G {i.key.toUpperCase()}</CommandShortcut>
              </CommandItem>
            ))}
        </CommandGroup>
        {setup && setup.tables.length > 0 && (
          <CommandGroup heading="Tables">
            {setup.tables
              .filter((t) => t.isActive)
              .map((t) => (
                <CommandItem key={t.id} value={`table ${t.name} ${t.id}`} onSelect={go(`/tables?table=${t.id}`)}>
                  <Armchair /> Table {t.name}
                  <span className="ml-auto text-xs text-muted-foreground">{t.seats} seats</span>
                </CommandItem>
              ))}
          </CommandGroup>
        )}
        {orders && orders.length > 0 && (
          <CommandGroup heading="Recent orders">
            {orders.map((o) => (
              <CommandItem
                key={o.id}
                value={`order #${o.orderNo} ${o.customerName ?? ""} ${o.customerPhone ?? ""} ${o.tableNo ? `table ${o.tableNo}` : ORDER_TYPE_LABEL[o.type]} ${o.id}`}
                onSelect={go(`/orders?order=${o.id}`)}
              >
                <ClipboardList />
                <span className="font-medium">#{o.orderNo}</span>
                <span className="truncate text-muted-foreground">{o.customerName || (o.tableNo ? `Table ${o.tableNo}` : ORDER_TYPE_LABEL[o.type])}</span>
                <span className="ml-auto flex items-center gap-3">
                  <StatusPill status={o.status} />
                  <span className="tabular max-sm:hidden">{money(o.total)}</span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {setup && isManager && setup.menuItems.length > 0 && (
          <CommandGroup heading="Menu">
            {setup.menuItems.map((m) => (
              <CommandItem key={m.id} value={`food ${m.name} ${m.id}`} onSelect={go(`/menu?q=${encodeURIComponent(m.name)}`)}>
                <UtensilsCrossed /> {m.name}
                <span className="ml-auto text-muted-foreground tabular">{money(m.price)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Account">
          <CommandItem
            value="sign out log out"
            onSelect={() => {
              onDone();
              logout();
            }}
          >
            <LogOut /> Sign out
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
