import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "../slides.css";
import "./operator.css";

createRoot(document.getElementById("root")!).render(<App />);
