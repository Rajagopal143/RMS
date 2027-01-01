import { useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { cn } from "@workspace/ui/lib/utils";
import { dayLabel, PRESETS, resolveRange, todayIso, type SavedRange } from "../lib/hooks";

/** Presets first, custom dates below. `maxDays` limits what a custom range may span. */
export function DateRangePicker({ value, onChange, maxDays }: { value: SavedRange; onChange: (next: SavedRange) => void; maxDays?: number }) {
  const [open, setOpen] = useState(false);
  const range = resolveRange(value);
  const [custom, setCustom] = useState(range);
  const preset = "preset" in value ? PRESETS.find((p) => p.id === value.preset) : undefined;
  const span = range.from === range.to ? dayLabel(range.from) : `${dayLabel(range.from)} – ${dayLabel(range.to)}`;

  const days = Math.round((Date.parse(custom.to) - Date.parse(custom.from)) / 86_400_000) + 1;
  const problem = !(days >= 1) ? "The first date must come before the last." : maxDays && days > maxDays ? `Pick up to ${maxDays} days.` : null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setCustom(range);
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" className="font-medium">
          <CalendarDays className="text-royal" />
          <span>{preset?.label ?? "Custom"}</span>
          <span className="text-muted-foreground tabular">{span}</span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => {
              onChange({ preset: p.id });
              setOpen(false);
            }}
            className={cn("flex min-h-9 w-full items-center justify-between rounded-lg px-3 text-left text-sm hover:bg-muted", preset?.id === p.id && "font-semibold")}
          >
            {p.label}
            {preset?.id === p.id && <Check className="size-4 text-royal" strokeWidth={2.5} />}
          </button>
        ))}
        <form
          className="mt-1.5 grid gap-2 border-t px-2 pt-3 pb-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (problem) return;
            onChange(custom);
            setOpen(false);
          }}
        >
          <p className="text-xs font-semibold text-muted-foreground">Custom dates</p>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" aria-label="From" className="px-2" required max={todayIso()} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            <Input type="date" aria-label="To" className="px-2" required max={todayIso()} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </div>
          {problem && <p className="text-xs text-danger-ink">{problem}</p>}
          <Button type="submit" size="sm" disabled={!!problem}>
            Show these dates
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
