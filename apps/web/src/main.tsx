// The site's one page (index.html): every address is a route of router.tsx, which loads that
// page's code and styles.
import { RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { router } from "./router.tsx";

createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
