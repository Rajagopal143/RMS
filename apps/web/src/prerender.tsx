import { renderToString } from "react-dom/server";
import { Page } from "./pages";

export const render = (name: string) => renderToString(<Page name={name} />);
