import { createCn } from "../../shared/ui/cn.ts";

/** `cn` for the songs page, with its theme keys (songs/styles.css): `text-meta` is a size, not a colour. */
export const cn = createCn({ text: ["meta", "body"], "font-weight": ["title"] });
