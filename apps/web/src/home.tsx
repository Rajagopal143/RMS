import { useState } from "react";
import type { FeatureId } from "./content";
import type { SolutionId } from "./solutions";
import { About } from "./sections/about";
import { Closing, Footer } from "./sections/closing";
import { Faq } from "./sections/faq";
import { Header } from "./sections/header";
import { Hero } from "./sections/hero";
import { Inside } from "./sections/inside";
import { Overview } from "./sections/overview";
import { Pricing } from "./sections/pricing";
import { Showcase } from "./sections/showcase";
import { Solutions } from "./sections/solutions";
import { Statement } from "./sections/statement";
import { Try } from "./sections/try";
import { Workflow } from "./sections/workflow";

export function Home() {
  const [feature, setFeature] = useState<FeatureId>("dashboard");
  const [solution, setSolution] = useState<SolutionId>("fine-dining");
  const open = { onFeature: setFeature, onSolution: setSolution };
  return (
    <>
      <Header {...open} />
      <main>
        <Hero />
        <Statement />
        <Showcase value={feature} onChange={setFeature} />
        <Inside onFeature={setFeature} />
        <Overview onFeature={setFeature} />
        <Solutions value={solution} onChange={setSolution} />
        <Workflow />
        <Try />
        <About />
        <Pricing />
        <Faq />
        <Closing />
      </main>
      <Footer {...open} />
    </>
  );
}
