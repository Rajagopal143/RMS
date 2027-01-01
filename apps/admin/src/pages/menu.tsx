import { useState } from "react";
import { Pencil, Plus, SearchX, Trash2, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { VegMark } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Switch } from "@workspace/ui/components/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import { api, money, TAG_COLORS, type Category, type MenuItem, type StaffMember } from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { cleanAmount, toPaise, toRupees, useApi, useUrlAction } from "../lib/hooks";
import { confirmAction } from "../lib/confirm";
import { dishPhoto } from "../lib/dish-photos";
import { DishImage } from "../components/dish-image";
import { Chip, ColorDot, EmptyState, FormField, Notice, PageHeader, SearchInput } from "../components/bits";

interface Draft {
  id?: number;
  name: string;
  price: string;
  isVeg: boolean;
  isAvailable: boolean;
  categoryId: number | null;
}

type CategoryDraft = { id?: number; name: string; color: string };

export function MenuPage() {
  const { data, reload } = useBootstrap();
  const { menuItems, categories } = data!;
  const { data: staff } = useApi<StaffMember[]>("/staff");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft | null>(null);
  const [filter, setFilter] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [diet, setDiet] = useState<"all" | "veg" | "nonveg" | "soldout">("all");
  const [busy, setBusy] = useState(false);

  const categoryOf = (id: number | null) => categories.find((c) => c.id === id);
  const cooksFor = (id: number) => (staff ?? []).filter((s) => s.role === "cook" && s.isActive && s.categoryIds.includes(id));
  const uncategorised = menuItems.filter((m) => m.categoryId === null).length;
  const uncovered = staff ? categories.filter((c) => cooksFor(c.id).length === 0 && menuItems.some((m) => m.categoryId === c.id)) : [];
  const nextColor = TAG_COLORS[categories.length % TAG_COLORS.length]!;

  const blank = (): Draft => ({ name: "", price: "", isVeg: true, isAvailable: true, categoryId: filter === "all" ? (categories[0]?.id ?? null) : filter });
  useUrlAction("new", () => setDraft(blank()));
  useUrlAction("q", (q) => {
    setFilter("all");
    setDiet("all");
    setQuery(q);
  });

  function edit(m: MenuItem) {
    setDraft({
      id: m.id,
      name: m.name,
      price: toRupees(m.price),
      isVeg: m.isVeg,
      isAvailable: m.isAvailable,
      categoryId: m.categoryId,
    });
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    const body = {
      name: draft.name,
      price: toPaise(draft.price),
      isVeg: draft.isVeg,
      isAvailable: draft.isAvailable,
      categoryId: draft.categoryId,
    };
    try {
      if (draft.id) await api(`/menu-items/${draft.id}`, { method: "PATCH", body });
      else await api("/menu-items", { method: "POST", body });
      toast.success(draft.id ? "Food saved" : `Added ${draft.name}`);
      setDraft(null);
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleAvailable(m: MenuItem) {
    try {
      await api(`/menu-items/${m.id}`, { method: "PATCH", body: { isAvailable: !m.isAvailable } });
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function remove(m: MenuItem) {
    if (!(await confirmAction({ title: `Delete ${m.name}?`, description: "It leaves the menu for good. Past orders keep it. If it's only sold out, turn Available off instead.", confirmLabel: "Delete food", destructive: true }))) return;
    await api(`/menu-items/${m.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
    await reload();
  }

  async function saveCategory() {
    if (!categoryDraft) return;
    try {
      const body = { name: categoryDraft.name, color: categoryDraft.color };
      const saved = categoryDraft.id
        ? await api<Category>(`/categories/${categoryDraft.id}`, { method: "PATCH", body })
        : await api<Category>("/categories", { method: "POST", body: { ...body, sortOrder: categories.length + 1 } });
      toast.success(categoryDraft.id ? "Category saved" : `Added ${saved.name}`);
      setCategoryDraft(null);
      // A category created from the food form is picked for that food straight away.
      if (!categoryDraft.id && draft) setDraft({ ...draft, categoryId: saved.id });
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function removeCategory(c: Category) {
    const count = menuItems.filter((m) => m.categoryId === c.id).length;
    const warning = count ? ` ${count} ${count === 1 ? "food" : "foods"} will have no category and won't reach any cook.` : "";
    if (!(await confirmAction({ title: `Delete the ${c.name} category?`, description: `It is taken off every cook and kitchen printer.${warning}`, confirmLabel: "Delete category", destructive: true }))) return;
    await api(`/categories/${c.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
    if (filter === c.id) setFilter("all");
    await reload();
  }

  const rows = menuItems.filter(
    (m) =>
      (filter === "all" || m.categoryId === filter) &&
      (diet === "all" || (diet === "soldout" ? !m.isAvailable : m.isVeg === (diet === "veg"))) &&
      m.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const narrowed = query.trim() !== "" || diet !== "all";

  return (
    <div>
      <PageHeader
        title="Menu"
        description="Your foods and prices. Each food's category decides which cooks see it on their kitchen screen."
        actions={
          <Button onClick={() => setDraft(blank())}>
            <Plus /> Add food
          </Button>
        }
      />
      {uncovered.length > 0 && (
        <Notice tone="danger">
          <b>No cook sees {uncovered.map((c) => c.name).join(", ")}.</b> Orders with these foods won't reach the kitchen. Give a cook{" "}
          {uncovered.length === 1 ? "this category" : "these categories"} in{" "}
          <a href="#/staff" className="font-semibold underline">
            Staff logins
          </a>
          , or move the foods to a category a cook has.
        </Notice>
      )}
      {uncategorised > 0 && (
        <Notice tone="warning">
          {uncategorised} {uncategorised === 1 ? "food has" : "foods have"} no category, so no cook will see {uncategorised === 1 ? "it" : "them"}. Edit {uncategorised === 1 ? "it" : "them"} to pick a category.
        </Notice>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[256px_minmax(0,1fr)]">
        <aside className="panel p-3 lg:sticky lg:top-22">
          <p className="px-2 pt-1 pb-2 text-sm font-semibold">Categories</p>
          <button
            onClick={() => setFilter("all")}
            className={cn("mb-0.5 flex min-h-10 w-full items-center justify-between rounded-xl px-3 text-left text-sm transition-colors", filter === "all" ? "bg-navy font-semibold text-white" : "hover:bg-muted")}
          >
            All foods <span className="tabular opacity-70">{menuItems.length}</span>
          </button>
          {categories.map((c) => {
            const cooks = cooksFor(c.id);
            return (
              <div key={c.id} className="group flex items-center">
                <button
                  onClick={() => setFilter(c.id)}
                  className={cn("min-w-0 flex-1 rounded-xl px-3 py-2 text-left text-sm transition-colors", filter === c.id ? "bg-navy text-white" : "hover:bg-muted")}
                >
                  <span className="flex items-center gap-2">
                    <ColorDot color={c.color} />
                    <span className="flex-1 truncate font-medium">{c.name}</span>
                    <span className="tabular opacity-70">{menuItems.filter((m) => m.categoryId === c.id).length}</span>
                  </span>
                  <span className={cn("block pl-4.5 text-xs", filter === c.id ? "text-white/70" : cooks.length ? "text-muted-foreground" : "font-semibold text-danger-ink")}>
                    {staff && (cooks.length ? cooks.map((s) => s.name).join(", ") : "No cook assigned")}
                  </span>
                </button>
                <div className="flex transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                  <button onClick={() => setCategoryDraft({ id: c.id, name: c.name, color: c.color })} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Edit ${c.name}`}>
                    <Pencil className="size-3.5" />
                  </button>
                  <button onClick={() => removeCategory(c)} className="rounded-lg p-2 text-muted-foreground hover:bg-danger-soft hover:text-danger-ink" aria-label={`Delete ${c.name}`}>
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          <Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => setCategoryDraft({ name: "", color: nextColor })}>
            <Plus /> New category
          </Button>
          <p className="mt-3 px-2 pb-1 text-xs text-muted-foreground">
            Give cooks their categories in <a href="#/staff" className="underline">Staff</a>.
          </p>
        </aside>

        {categories.length === 0 ? (
          <EmptyState title="Start with a category" icon={UtensilsCrossed} action={<Button onClick={() => setCategoryDraft({ name: "", color: nextColor })}>New category</Button>}>
            Make a category for each kind of food your kitchen cooks, like Chinese, Tandoor or Juices. Then add foods to it.
          </EmptyState>
        ) : (
          <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <SearchInput className="w-full sm:w-72" placeholder="Search foods" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="flex flex-wrap gap-1.5">
              {(["all", "veg", "nonveg", "soldout"] as const).map((d) => (
                <Chip key={d} on={diet === d} onClick={() => setDiet(d)}>
                  {d === "all" ? "All" : d === "soldout" ? "Sold out" : <><VegMark veg={d === "veg"} className="bg-white" /> {d === "veg" ? "Veg" : "Non-veg"}</>}
                </Chip>
              ))}
            </div>
          </div>
          {rows.length === 0 ? (
            narrowed ? (
              <EmptyState title="No foods match" icon={SearchX} action={<Button variant="outline" onClick={() => { setQuery(""); setDiet("all"); }}>Clear filters</Button>}>
                Try a different search, or clear the filters.
              </EmptyState>
            ) : (
              <EmptyState title="No foods here yet" icon={UtensilsCrossed} action={<Button onClick={() => setDraft(blank())}>Add food</Button>}>Add a food with its price and category.</EmptyState>
            )
          ) : (
          <div className="panel overflow-hidden">
            <Table className="stack-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Food</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead>Available</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((m) => {
                  const category = categoryOf(m.categoryId);
                  return (
                    <TableRow key={m.id}>
                      <TableCell data-primary className="font-semibold">
                        <span className={cn("inline-flex items-center gap-2.5", !m.isAvailable && "text-muted-foreground")}>
                          <DishImage name={m.name} color={category?.color ?? "#8a96b3"} className={cn("h-10 w-13 shrink-0 rounded-lg", !m.isAvailable && "opacity-50 grayscale")} iconClassName="size-4" />
                          <VegMark veg={m.isVeg} /> {m.name}
                        </span>
                      </TableCell>
                      <TableCell data-label="Category">
                        {category ? (
                          <span className="inline-flex items-center gap-1.5">
                            <ColorDot color={category.color} /> {category.name}
                          </span>
                        ) : (
                          <span className="font-semibold text-danger-ink">No category</span>
                        )}
                      </TableCell>
                      <TableCell data-label="Price" className="tabular text-right">{money(m.price)}</TableCell>
                      <TableCell data-label="Available">
                        <Switch checked={m.isAvailable} onCheckedChange={() => toggleAvailable(m)} aria-label={`${m.name} available`} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="icon" variant="ghost" className="size-8" onClick={() => edit(m)} aria-label={`Edit ${m.name}`}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="size-8 text-danger-ink" onClick={() => remove(m)} aria-label={`Delete ${m.name}`}>
                          <Trash2 className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          )}
          </div>
        )}
      </div>

      <Dialog open={!!draft && !categoryDraft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit food" : "Add food"}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-4">
              <FormField label="Name" htmlFor="m-name">
                <Input id="m-name" autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </FormField>
              <div className="flex items-center gap-3 rounded-xl bg-muted p-2">
                <DishImage name={draft.name} color={categoryOf(draft.categoryId)?.color ?? "#8a96b3"} className="h-15 w-20 shrink-0 rounded-lg" iconClassName="size-5" />
                <p className="text-xs text-pretty text-muted-foreground">
                  {dishPhoto(draft.name) ? (
                    <>
                      Billing shows this photo. It is matched by the food's name.
                      <span className="block">Photo: {dishPhoto(draft.name)!.credit}</span>
                    </>
                  ) : (
                    "There is no photo for this name, so Billing shows a plate in the category's colour."
                  )}
                </p>
              </div>
              <FormField label="Price (₹)" htmlFor="m-price">
                <Input id="m-price" inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: cleanAmount(e.target.value) })} />
              </FormField>
              <FormField label="Category" hint="Cooks assigned to this category get this food on their screen when it's ordered.">
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((c) => (
                    <Chip key={c.id} on={draft.categoryId === c.id} onClick={() => setDraft({ ...draft, categoryId: c.id })}>
                      <ColorDot color={c.color} />
                      {c.name}
                    </Chip>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCategoryDraft({ name: "", color: nextColor })}
                    className="min-h-9 rounded-full border border-dashed border-input px-3.5 py-1 text-sm sm:min-h-8 text-muted-foreground hover:text-foreground"
                  >
                    + New category
                  </button>
                </div>
              </FormField>
              <div className="flex gap-6 text-sm">
                <label className="flex items-center gap-2">
                  <Switch checked={draft.isVeg} onCheckedChange={(v) => setDraft({ ...draft, isVeg: v })} /> Vegetarian
                </label>
                <label className="flex items-center gap-2">
                  <Switch checked={draft.isAvailable} onCheckedChange={(v) => setDraft({ ...draft, isAvailable: v })} /> Available
                </label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy || !draft?.name.trim() || !draft?.price || !draft?.categoryId}>
              {draft?.id ? "Save food" : "Add food"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!categoryDraft} onOpenChange={(o) => !o && setCategoryDraft(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{categoryDraft?.id ? "Edit category" : "New category"}</DialogTitle>
            <DialogDescription>Foods in a category go to the cooks you assign to it.</DialogDescription>
          </DialogHeader>
          {categoryDraft && (
            <div className="grid gap-4">
              <FormField label="Name" htmlFor="c-name">
                <Input
                  id="c-name"
                  autoFocus
                  placeholder="e.g. Chinese"
                  value={categoryDraft.name}
                  onChange={(e) => setCategoryDraft({ ...categoryDraft, name: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && categoryDraft.name.trim() && saveCategory()}
                />
              </FormField>
              <FormField label="Colour" hint="Shown on tickets and kitchen screens.">
                <div className="flex flex-wrap gap-2.5">
                  {TAG_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategoryDraft({ ...categoryDraft, color: c })}
                      className={cn("size-8 rounded-full ring-offset-2 transition-transform hover:scale-110", categoryDraft.color === c && "ring-2 ring-navy")}
                      style={{ background: c }}
                      aria-label={`Colour ${c}`}
                    />
                  ))}
                </div>
              </FormField>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCategoryDraft(null)}>
              Cancel
            </Button>
            <Button onClick={saveCategory} disabled={!categoryDraft?.name.trim()}>
              {categoryDraft?.id ? "Save category" : "Add category"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
