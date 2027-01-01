import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { answerConfirm, useConfirmRequest, type ConfirmRequest } from "../lib/confirm";

/** Renders whatever `confirmAction()` is asking. Mounted once, at the root. */
export function ConfirmHost() {
  const request = useConfirmRequest();
  // Keep the words on screen while the dialog fades out.
  const [shown, setShown] = useState<ConfirmRequest | null>(null);
  if (request && request !== shown) setShown(request);
  const content = request ?? shown;

  return (
    <AlertDialog open={!!request} onOpenChange={(open) => !open && answerConfirm(false)}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader className="place-items-start text-left">
          {content?.destructive && (
            <span className="mb-2 grid size-11 place-items-center rounded-xl bg-danger-soft text-danger">
              <TriangleAlert className="size-5" />
            </span>
          )}
          <AlertDialogTitle>{content?.title}</AlertDialogTitle>
          <AlertDialogDescription className={content?.description ? undefined : "sr-only"}>
            {content?.description ?? "Confirm to continue."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{content?.cancelLabel ?? "Go back"}</AlertDialogCancel>
          <AlertDialogAction variant={content?.destructive ? "destructive" : "default"} onClick={() => answerConfirm(true)}>
            {content?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
