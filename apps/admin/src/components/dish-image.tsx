import { useState } from "react";
import { UtensilsCrossed } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { dishPhoto } from "../lib/dish-photos";

/** A food's photo, or a plate in its category's colour when there is no photo or it fails to load. */
export function DishImage({ name, color, className, iconClassName }: { name: string; color: string; className?: string; iconClassName?: string }) {
  const photo = dishPhoto(name);
  const [failed, setFailed] = useState<string | null>(null);
  if (!photo || failed === photo.src) {
    return (
      <span
        aria-hidden
        className={cn("grid place-items-center", className)}
        style={{ color, background: `linear-gradient(145deg, color-mix(in srgb, ${color} 9%, white), color-mix(in srgb, ${color} 22%, white))` }}
      >
        <UtensilsCrossed className={cn("size-8 opacity-70", iconClassName)} strokeWidth={1.5} />
      </span>
    );
  }
  // The name is always written beside the photo, so the image itself stays silent for screen readers.
  return <img src={photo.src} alt="" width={720} height={540} decoding="async" draggable={false} onError={() => setFailed(photo.src)} className={cn("object-cover", className)} />;
}
