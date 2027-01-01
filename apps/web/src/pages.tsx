import { StrictMode } from "react";
import { MotionRoot } from "@workspace/ui/components/motion";
import { DemoProvider } from "./components/demo";
import { Home } from "./home";
import { Privacy, Terms } from "./legal";

const PAGES = { home: Home, privacy: Privacy, terms: Terms };

/** The same tree in the browser and when prerendering, so one can pick up from the other. */
export function Page({ name }: { name: string }) {
  const Current = PAGES[name as keyof typeof PAGES] ?? Home;
  return (
    <StrictMode>
      <MotionRoot>
        <DemoProvider>
          <Current />
        </DemoProvider>
      </MotionRoot>
    </StrictMode>
  );
}
