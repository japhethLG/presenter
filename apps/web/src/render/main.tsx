// Test-only page for tools/e2e/render.mjs: draws a slide's text (no
// background) on a transparent page, at a given stage size and font, so it
// can be compared with EasyWorship's own text renders. Not linked from the app.

import type { SlideContent, Theme } from "@presenter/core";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { SlideText, Stage, type StageSize } from "../shared/slides/SlideView.tsx";
import "../styles/screens.css";

interface RenderRequest {
  slide: SlideContent;
  theme: Theme;
  stage: StageSize;
  /** Output width in CSS pixels. */
  width: number;
  font?: string;
}

const root = createRoot(document.getElementById("root")!);

declare global {
  interface Window {
    renderSlide(r: RenderRequest): Promise<void>;
  }
}

window.renderSlide = async ({ slide, theme, stage, width, font }) => {
  document.documentElement.style.setProperty("--slide-font", font ?? "");
  flushSync(() =>
    root.render(
      <Stage width={width} size={stage} transparent>
        <SlideText slide={slide} theme={theme} />
      </Stage>,
    ),
  );
  await document.fonts.ready;
  // auto-fit runs in a layout effect; let it settle
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
};
