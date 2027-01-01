// Writes each page's markup into its built HTML, so it can be read before any script runs.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";

const dist = path.resolve(import.meta.dirname, "../dist");
const { render } = await import(pathToFileURL(path.resolve(import.meta.dirname, "../node_modules/.ssr/prerender.js")).href);
for (const [file, page] of [["index.html", "home"], ["privacy.html", "privacy"], ["terms.html", "terms"]]) {
  const target = path.join(dist, file);
  const html = await readFile(target, "utf8");
  if (!html.includes("<!--app-->")) throw new Error(`${file} has no place for its content`);
  await writeFile(target, html.replace("<!--app-->", () => render(page)));
}
console.log("Prerendered 3 pages");
