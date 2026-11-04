# Styling

The web app is styled with [Tailwind CSS 4](https://tailwindcss.com). Its
components are in `apps/web/src/shared/ui/`.

```mermaid
flowchart LR
  tokens[shared/styles/tokens.css<br/>colours, sizes, type] --> theme[shared/styles/app.css<br/>@theme: Tailwind's theme]
  theme --> utilities[utilities in components<br/>bg-surface-1, h-control, text-sm]
  utilities --> ui[shared/ui/<br/>Button, Field, Dialog, Menu…]
  ui --> features[operator/, remote/, songs/…]
  utilities --> features
```

## Where styles live

| What | Where |
|---|---|
| Tokens: every colour, radius, size and type size, dark and light | `shared/styles/tokens.css` |
| Tailwind's theme, built on the tokens, and the cascade layers | `shared/styles/app.css` |
| Element defaults: the page, focus rings, scrollbars | `app.css`, `@layer base` |
| What a component looks like | utilities in its `className`, in the component |
| A look used in several places (a button, a field, a dialog) | a component in `shared/ui/` |
| A page's own palette (the songs page, the remote) | the page's `styles.css` |

Each page's entry imports its `styles.css`, which imports `app.css` first:
`operator/mount.tsx`, `remote/main.tsx`, `songs/main.tsx`, `output/`,
`stage/`, `render/`.

## The theme

Tailwind's default theme is replaced (`--*: initial` in `app.css`), not
extended. The root font size is 13px, so Tailwind's rem-based defaults would
come out wrong.

- **Spacing:** one step is 4px (`p-2` is 8px, `gap-1.5` is 6px). There are
  two named sizes: `h-control` (28px, the height of buttons and fields) and
  `h-head` (36px, panel headers).
- **Colours:**

  | Token | Utilities |
  |---|---|
  | `surface-0`…`surface-4` | back to front: behind the panels, panels, bars and controls, hover, pressed |
  | `field`, `field-hover` | text fields |
  | `line`, `line-strong` | borders |
  | `fg`, `fg-muted`, `fg-subtle` | text: body, secondary, tertiary |
  | `accent`, `accent-fill`, `accent-soft`, `accent-hover` | selection and focus |
  | `live`, `live-fill`, `live-soft`, `live-hover` | on air |
  | `warn`, `ok`, `danger` | status |

  Write them as `bg-surface-1`, `border-line-strong`, `text-fg-muted`.
- **Type:** `text-xs` (11px), `text-sm` (12px), `text-md` (13px, the body),
  `text-lg` (15px). Weights are `font-medium` and `font-semibold`.
- **Radii:** `rounded-sm` (4px) and `rounded-md` (6px). The shadow is
  `shadow-popover`.
- **Transitions:** `transition-colors` uses the app's 120 ms ease-out.

The light theme (`:root[data-theme="light"]` in `tokens.css`) redefines the
colour tokens. The utilities use the tokens' variables directly
(`@theme inline`), so switching the theme needs no rebuild and no
`dark:` variants.

## Writing components

- Use utilities in `className`. Combine and override them with `cn()` from
  `shared/ui/cn.ts` (`clsx` plus `tailwind-merge`, so a later class wins over
  one it conflicts with).
- A component with variants uses `cva` (`class-variance-authority`), like
  `Button` does: `variant` (default, primary, danger, ghost) and `size`.
- Use `shared/ui` components rather than restyling raw elements: `Button`,
  `IconButton`, `Field`, `Input`, `Select`, `Textarea`, `Checkbox`, `Dialog`,
  `Menu`, `Popover`, `Toast`, `Badge`, `Empty` and the rest. They accept
  `className` for layout (margins, width, flex).
- State goes in variants on data and ARIA attributes, never in extra classes:
  `aria-pressed:bg-accent-soft`, `data-[state=live]:text-live`,
  `group-hover/row:flex`.
- Arbitrary values (`w-[13px]`) are for one-off geometry. A value used twice is
  a token, or it comes from the spacing scale.
- Elements that tests or code need to find get `data-slot="…"` (for example
  `data-slot="text-box"`), never a styling class. The e2e uses roles, labels,
  `data-testid` and `data-slot`.

## The move from hand-written CSS (2026-11)

The hand-written stylesheets (`operator.css`, `remote.css`, `songs.css`,
`slides.css`) are being moved into utilities and `shared/ui` components, one
area at a time.

- While they still exist, they sit in the `legacy` layer, below the
  utilities. An element's utilities always win over its old rules, so a
  component can be moved on its own.
- An area is done when its rules are deleted from the old stylesheet.

The rule throughout is that the UI looks exactly as it did:
- `LOOK=record:<name>` on the web and layout e2e records every element's
  computed style (`tools/e2e/look.mjs`);
- `node tools/e2e/look-compare.mjs main-1 <name> main-2` lists every
  difference from the baseline recorded on main before the move.
