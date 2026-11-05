import { createCn } from "../../shared/ui/cn.ts";

/** `cn` for the remote, with its theme keys (styles/remote.css): `min-h-tap` replaces `min-h-10`. */
export const cn = createCn({
  text: ["xl"],
  spacing: ["tap", "gutter", "top", "tabbar", "edge-r", "edge-b", "edge-l"],
  radius: ["lg", "xl"],
});
