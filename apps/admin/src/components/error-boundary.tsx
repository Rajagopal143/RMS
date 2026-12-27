import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { EmptyState } from "./bits";

/** Keeps one broken page from taking down the whole counter. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Page crashed", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState
        title="This page couldn't open"
        icon={TriangleAlert}
        action={
          <Button onClick={() => location.reload()}>
            <RotateCw /> Reload
          </Button>
        }
      >
        Orders already sent are safe. Reload to carry on, or use the menu to open another page.
      </EmptyState>
    );
  }
}
