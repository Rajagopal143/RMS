import { cn } from "@workspace/ui/lib/utils"

/** The RMS mark: a serving cloche. */
function Logo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-royal to-teal shadow-[inset_0_1px_0_rgb(255_255_255/0.3)]",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-[62%]" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.5 15a7.5 7.5 0 0 1 15 0Z" />
        <path d="M3 18.5h18M12 7.5V5.5" />
      </svg>
    </span>
  )
}

/** The boxed dot printed on Indian menus and packaging. */
function VegMark({ veg, className }: { veg: boolean; className?: string }) {
  return (
    <span
      role="img"
      aria-label={veg ? "Veg" : "Non-veg"}
      title={veg ? "Veg" : "Non-veg"}
      className={cn(
        "inline-grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px]",
        veg ? "border-success" : "border-danger",
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", veg ? "bg-success" : "bg-danger")} />
    </span>
  )
}

export { Logo, VegMark }
