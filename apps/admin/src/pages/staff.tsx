import { useState } from "react";
import { Check, Pencil, Plus, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Switch } from "@workspace/ui/components/switch";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import { api, getServerHost, ROLE_LABEL, STAFF_ROLES, type Role, type StaffMember, type StaffRole } from "@workspace/shared";
import { useBootstrap, useSession } from "../lib/session";
import { useApi, useUrlAction } from "../lib/hooks";
import { Chip, ColorDot, EmptyState, ErrorNote, FormField, PageHeader, Pill, SearchInput, TableSkeleton } from "../components/bits";
import { Avatar } from "../components/topbar";

interface Draft {
  id?: number;
  name: string;
  email: string;
  password: string;
  role: StaffRole;
  categoryIds: number[];
  isActive: boolean;
}

const ROLE_HELP: Record<StaffRole, string> = {
  manager: "Runs billing and edits the menu, categories, printers and staff.",
  cashier: "Takes orders, settles table bills and prints bills and KOTs.",
  waiter: "Picks a table on their phone, adds foods and sends them to the kitchen, then serves the food when it's ready.",
  cook: "Sees only the foods in their categories on the kitchen screen, oldest bill first, and marks each one done.",
  packer: "Sees orders once every cook is done, packs them and hands them over.",
};

export function StaffPage() {
  const { user } = useSession();
  const { data: setup } = useBootstrap();
  const { data: staff, error, loading, reload } = useApi<StaffMember[]>("/staff");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<Role | "all">("all");
  const blank: Draft = { name: "", email: "", password: "", role: "cook", categoryIds: [], isActive: true };
  useUrlAction("new", () => setDraft(blank));
  const categories = setup!.categories;
  const roles = STAFF_ROLES.filter((r) => r !== "manager" || user?.role === "owner");
  const limit = setup!.subscription?.maxStaff;
  const activeCount = staff?.filter((s) => s.role !== "owner" && s.isActive).length ?? 0;

  const q = query.trim().toLowerCase();
  const shown = (staff ?? []).filter((s) => (role === "all" || s.role === role) && (!q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)));
  const presentRoles = [...new Set((staff ?? []).map((s) => s.role))];

  async function save() {
    if (!draft) return;
    setBusy(true);
    const body: Record<string, unknown> = {
      name: draft.name,
      email: draft.email,
      role: draft.role,
      categoryIds: draft.role === "cook" ? draft.categoryIds : [],
      isActive: draft.isActive,
    };
    if (draft.password) body.password = draft.password;
    try {
      if (draft.id) await api(`/staff/${draft.id}`, { method: "PATCH", body });
      else await api("/staff", { method: "POST", body });
      toast.success(draft.id ? "Login saved" : `Login created for ${draft.name}`);
      setDraft(null);
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Staff"
        description={`Every worker gets their own login. Cooks and packing staff sign in on the kitchen screen at http://${getServerHost()}:5174.`}
        actions={
          <Button onClick={() => setDraft(blank)}>
            <Plus /> Add login
          </Button>
        }
      />
      {limit != null && (
        <div className="panel mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:px-5">
          <p className="text-sm">
            <span className="text-lg font-bold tabular">{activeCount}</span> of {limit} staff logins used
            <span className="block text-xs text-muted-foreground">{setup!.subscription?.planName} plan</span>
          </p>
          <div className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-royal-soft" role="meter" aria-label="Staff logins used" aria-valuenow={activeCount} aria-valuemin={0} aria-valuemax={limit}>
            <div className={cn("h-full rounded-full transition-[width] duration-500", activeCount >= limit ? "bg-danger" : "bg-royal")} style={{ width: `${Math.min(100, (activeCount / limit) * 100)}%` }} />
          </div>
          {activeCount >= limit && <p className="text-sm text-danger-ink">Your plan is full. Turn off a login or upgrade to add more.</p>}
        </div>
      )}
      {error && <ErrorNote onRetry={() => void reload()}>{error}</ErrorNote>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput className="w-full sm:w-72" placeholder="Search name or email" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          <Chip on={role === "all"} onClick={() => setRole("all")}>All</Chip>
          {presentRoles.map((r) => (
            <Chip key={r} on={role === r} onClick={() => setRole(r)}>{ROLE_LABEL[r]}</Chip>
          ))}
        </div>
      </div>
      {!staff && loading && <TableSkeleton />}
      {staff && shown.length === 0 && (
        <EmptyState title="Nobody matches" icon={UsersRound} action={<Button variant="outline" onClick={() => { setQuery(""); setRole("all"); }}>Show everyone</Button>} />
      )}
      {shown.length > 0 && (
      <div className="panel overflow-hidden">
        <Table className="stack-table">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Food categories</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((s) => {
              const cats = categories.filter((c) => s.categoryIds.includes(c.id));
              const editable = s.role !== "owner" && (s.role !== "manager" || user?.role === "owner");
              return (
                <TableRow key={s.id} className={s.isActive ? "" : "opacity-60"}>
                  <TableCell data-primary className="font-semibold">
                    <span className="flex items-center gap-3">
                      <Avatar name={s.name} className="size-8" /> {s.name}
                    </span>
                  </TableCell>
                  <TableCell data-label="Email" className="text-muted-foreground max-sm:break-all">{s.email}</TableCell>
                  <TableCell data-label="Role">{ROLE_LABEL[s.role]}</TableCell>
                  <TableCell data-label="Categories">
                    {cats.length > 0 ? (
                      <span className="flex flex-wrap gap-x-3 gap-y-1">
                        {cats.map((c) => (
                          <span key={c.id} className="inline-flex items-center gap-1.5">
                            <ColorDot color={c.color} /> {c.name}
                          </span>
                        ))}
                      </span>
                    ) : s.role === "cook" ? (
                      <span className="font-semibold text-danger-ink">None, sees no orders</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell data-label="Status">
                    <Pill className={s.isActive ? "bg-success-soft text-success-ink" : "bg-mist text-muted-foreground"}>{s.isActive ? "Active" : "Disabled"}</Pill>
                  </TableCell>
                  <TableCell className="text-right">
                    {editable && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        aria-label={`Edit ${s.name}`}
                        onClick={() => setDraft({ id: s.id, name: s.name, email: s.email, password: "", role: s.role as StaffRole, categoryIds: s.categoryIds, isActive: s.isActive })}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit login" : "Add login"}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-4">
              <FormField label="Role" htmlFor="s-role" hint={ROLE_HELP[draft.role]}>
                <NativeSelect id="s-role" className="w-full" value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as StaffRole })}>
                  {roles.map((r) => (
                    <NativeSelectOption key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </FormField>
              {draft.role === "cook" && (
                <FormField label="Food categories this cook makes" hint="When a bill has foods from these categories, they show on this cook's screen. Pick one or more.">
                  <div className="flex flex-wrap gap-1.5">
                    {categories.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        No categories yet. Add them in <a href="#/menu" className="underline">Menu</a>.
                      </p>
                    )}
                    {categories.map((c) => {
                      const on = draft.categoryIds.includes(c.id);
                      return (
                        <Chip key={c.id} on={on} onClick={() => setDraft({ ...draft, categoryIds: on ? draft.categoryIds.filter((id) => id !== c.id) : [...draft.categoryIds, c.id] })}>
                          {on ? <Check className="size-3.5" /> : <ColorDot color={c.color} />}
                          {c.name}
                        </Chip>
                      );
                    })}
                  </div>
                </FormField>
              )}
              <FormField label="Name" htmlFor="s-name">
                <Input id="s-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </FormField>
              <FormField label="Email (used to sign in)" htmlFor="s-email">
                <Input id="s-email" type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
              </FormField>
              <FormField label={draft.id ? "New password (leave empty to keep)" : "Password"} htmlFor="s-pass" hint="At least 6 characters.">
                <Input id="s-pass" type="text" autoComplete="new-password" value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} />
              </FormField>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={draft.isActive} onCheckedChange={(v) => setDraft({ ...draft, isActive: v })} /> Can sign in
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              onClick={save}
              disabled={busy || !draft?.name.trim() || !draft?.email.trim() || (!draft?.id && draft!.password.length < 6) || (draft?.role === "cook" && draft.categoryIds.length === 0)}
            >
              {draft?.id ? "Save login" : "Create login"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
