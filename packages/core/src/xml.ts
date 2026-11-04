// A small XML reader for Office files: elements, attributes and text, with
// names kept as written (`a:t`, `p:sp`). Enough for the well-formed XML
// PowerPoint writes; no DTDs, no namespace resolution.

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  /** The text directly inside it (all of it, joined). */
  text: string;
  /** All the text inside it, its children's included, in document order. */
  textContent: string;
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.includes("&")
    ? s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
        e[0] === "#"
          ? String.fromCodePoint(
              e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)),
            )
          : (ENTITIES[e] ?? m),
      )
    : s;

export function parseXml(src: string): XmlElement {
  const root: XmlElement = {
    name: "#document",
    attrs: {},
    children: [],
    text: "",
    textContent: "",
  };
  const stack = [root];
  const addText = (t: string) => {
    stack.at(-1)!.text += t;
    for (const el of stack) el.textContent += t;
  };
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i) addText(decode(src.slice(i, lt)));
    if (src.startsWith("<!--", lt)) {
      i = src.indexOf("-->", lt) + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", lt)) {
      const end = src.indexOf("]]>", lt);
      addText(src.slice(lt + 9, end));
      i = end + 3;
      continue;
    }
    if (src[lt + 1] === "?" || src[lt + 1] === "!") {
      i = src.indexOf(">", lt) + 1;
      continue;
    }
    // a tag: find its end outside quoted attribute values
    let j = lt + 1;
    let quote = "";
    for (; j < src.length; j++) {
      const c = src[j];
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === '"' || c === "'") quote = c;
      else if (c === ">") break;
    }
    const body = src.slice(lt + 1, j);
    i = j + 1;
    if (body[0] === "/") {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const selfClosing = body.endsWith("/");
    const inner = selfClosing ? body.slice(0, -1) : body;
    const name = /^[^\s/>]+/.exec(inner)![0];
    const el: XmlElement = { name, attrs: {}, children: [], text: "", textContent: "" };
    for (const m of inner.slice(name.length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g))
      el.attrs[m[1]!] = decode(m[3] ?? m[4] ?? "");
    stack.at(-1)!.children.push(el);
    if (!selfClosing) stack.push(el);
  }
  return root;
}

/** The first child with this name, or a path of names ("p:cSld/p:spTree"). */
export function child(el: XmlElement | undefined, path: string): XmlElement | undefined {
  let at = el;
  for (const name of path.split("/")) at = at?.children.find((c) => c.name === name);
  return at;
}

export const children = (el: XmlElement | undefined, name: string) =>
  el?.children.filter((c) => c.name === name) ?? [];

/** Every element with this name inside, in document order. */
export function descendants(el: XmlElement | undefined, name: string): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (e: XmlElement) => {
    for (const c of e.children) {
      if (c.name === name) out.push(c);
      walk(c);
    }
  };
  if (el) walk(el);
  return out;
}
