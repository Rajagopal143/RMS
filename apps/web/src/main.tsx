import { createRoot, hydrateRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import { Page } from "./pages";

const root = document.getElementById("root")!;
const page = <Page name={root.dataset.page ?? "home"} />;
if (root.firstElementChild) hydrateRoot(root, page);
else createRoot(root).render(page);
