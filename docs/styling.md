# Styling

The web app is styled with [Tailwind CSS 4](https://tailwindcss.com). Its
components are in `apps/web/src/shared/ui/`.

```mermaid
flowchart LR
  tokens[styles/tokens.css<br/>colours, sizes, type] --> theme[styles/app.css<br/>@theme: Tailwind's theme]
  theme --> pages[styles/operator.css, songs.css,<br/>remote.css, screens.css<br/>a page's palette and defaults]
  theme --> utilities[utilities in components<br/>bg-surface-1, h-control, text-sm]
  utilities --> ui[shared/ui/<br/>Button, Field, Dialog, Menu…]
  ui --> features[operator/, remote/, songs/…]
  utilities --> features
```

## Where styles live

| What | Where |
|---|---|
Every stylesheet is in `apps/web/src/styles/`. Components have none: they are
utilities.

| What | Where |
|---|---|
| Tokens: every colour, radius, size and type size, dark and light | `styles/tokens.css` |
| Tailwind's theme, built on the tokens, and the cascade layers | `styles/app.css` |
| A page's stylesheet: its own palette or sizes, its element defaults (the type, the page, focus rings, scrollbars), its theme keys, variants and keyframes | `styles/operator.css`, `songs.css`, `remote.css`, `screens.css` (the output, the stage display, the render check) |
| The element defaults of the pages that show slides | `styles/slides.css` (into the base layer of the pages' stylesheets) |
| The slides' fonts | `styles/fonts.css` (imported by `SlideView.tsx`) |
| What a component looks like | utilities in its `className`, in the component |
| A look used in several places (a button, a field, a dialog) | a component in `shared/ui/` |

A page's stylesheet is its own Tailwind entry: it imports `app.css` first,
then puts its palette in the theme layer and its element defaults in the base
layer. Its routes import it (`operator/pages.tsx`, `remote/pages.tsx`,
`songs/SongsLayout.tsx`, `output/Output.tsx`, `stage/Stage.tsx`, and the
render check's `render/main.tsx`), so it loads with the page's route
(`src/router.tsx`): a document has one page's styles, and no page's palette
reaches another. A page's body classes (the output's black) are set by its
layout (`usePage`).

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
- Use `shared/ui` components rather than restyling raw elements (the list is
  below, under "The operator window's components"). They accept `className`
  for layout (margins, width, flex), and it wins over their own classes.
- State goes in variants on data and ARIA attributes, never in extra classes:
  `aria-pressed:bg-accent-soft`, `data-[state=live]:text-live`,
  `group-hover/row:flex`.
- Arbitrary values (`w-[13px]`) are for one-off geometry. A value used twice is
  a token, or it comes from the spacing scale.
- Elements that tests or code need to find get `data-slot="…"` (for example
  `data-slot="text-box"`), never a styling class. The e2e uses roles, labels,
  `data-testid` and `data-slot`.

## The operator window's components

`apps/web/src/shared/ui/`, exported from `index.ts`. Each takes `className`
(merged last with `cn()`, so a feature's classes win), `ref`, and the rest of
its element's props.

| Component | Renders | API |
|---|---|---|
| `Button` | `button` | `variant`: default, primary, danger, ghost; `size`: default, icon. It is `group/button` with `data-variant`. `buttonVariants()` gives its classes for another element; `BUTTON_BASE` the plain button |
| `IconButton` | `button` | `icon`, `label` (its name and tooltip): a ghost Button of the icon size |
| `Input`, `Select`, `Textarea` | `input`, `select`, `textarea` | `FIELD` is their shared classes |
| `Checkbox`, `ColorInput` | `input type=checkbox / color` | |
| `FieldRow` | `div`, or `form` with `as="form"` | `end` puts its controls at the end |
| `Kbd` | `kbd` | white inside `<Button variant="primary">` |
| `Empty`, `EmptyActions` | `div` | `icon`, `title`; `data-slot="empty-state"` |
| `Panel`, `PanelHead`, `PanelTitle`, `PanelFoot` | `section` (`form` with `as="form"`), `header`, `span`, `footer` | `data-slot` `panel`, `panel-head` |
| `Menu` | `div` > `button` + `div[role=menu]` | `entries`, `label`; `className` (root), `triggerClassName`, `listClassName` |
| `Popover`, `PopoverBody` | `div[role=dialog]`, `div` | PopoverBody styles the `section`s and `h3`s in it; change them with the same variants (`[&_section]:p-2`) |
| `Toast` | `div[role=status\|alert]` | `tone` |
| `Dialog`, `DialogHeader`, `DialogFooter`, `DialogTitle` | backdrop `div` > `div[role=dialog]`, `header`, `footer`, `h2` | Dialog's props are the box's; `backdrop` takes the backdrop's (`className`, `onMouseDown`) |
| `Spacer`, `Eyebrow` | `span` (Eyebrow: `h3`/`h4` with `as`) | |
| `SEGMENTED`, `segmentVariants()` | (classes) | a choice of a few: the well, and each `Button role="radio"` in it; `size` md, sm |
| `TEXT.muted`, `TEXT.eyebrow`, `FIELD_LABEL`, `CHECK_LABEL` | (classes) | secondary text, a group's label, a `<label>` over a field, a `<label>` around a checkbox |
| `cn`, `createCn()` | | `cn` for the app's theme; `createCn({...})` for a page with theme keys of its own |

The phone remote and the songs page are different designs (a phone's tap
targets; a choir's page) with small libraries of their own, `remote/ui/` and
`songs/ui/`, built the same way.

## Exact styles: what to know

The move kept every computed style as the hand-written CSS had it. These are
the places where Tailwind's obvious utility computes something else:

- **Hover** in the operator window is a plain `:hover` (`@custom-variant
  hover (&:hover)` in `styles/operator.css`), without Tailwind's
  `@media (hover: hover)`. The remote keeps Tailwind's.
- **Order, not specificity.** Tailwind orders variants itself (`hover`, then
  `focus`, then `active`; `aria-*` and `data-*` after those). Where a state
  must win over another, stack them: a primary button pressed under the
  pointer keeps its hover colour (`enabled:hover:active:bg-accent-hover`); a
  chosen segment stays raised under the pointer
  (`aria-checked:enabled:hover:bg-surface-4`).
- **`background: transparent`** is `BG_CLEAR` (`bg-transparent
  bg-position-[0_0]`). The build used to minify the old declaration to
  `background: 0 0`. A state that gives it a background back adds
  `bg-position-[initial]`.
- **`border: 0`** is `border-0 border-none border-current` (`border-0` alone
  leaves the style solid). **`font: inherit`** is `FONT_INHERIT`
  (`[:where(&)]:[font:inherit]`), so `text-md` and `font-medium` still win.
- **Shorthands** no utility matches stay whole, as arbitrary properties:
  `[transition:…]`, `[box-shadow:…]` (`shadow-*` adds Tailwind's ring
  layers), `[transform:translateX(-50%)]` (`translate-*` sets `translate`),
  `[outline:none]`, `[align-content:start]` (`content-start` is
  `flex-start`), `flex-[1_1_0]` (`flex-1` has a 0% basis).
- **Colours at an opacity** are `rgb(…/0.75)` or `color-mix(in srgb, …)`, not
  `white/75` (which mixes in oklab).
- **Exact media queries** are custom variants (the remote's `narrow:` is
  `max-width: 639px`; `max-[640px]:` would be `width < 640px`).

## The slides, the songs page and the remote

- **The slides** (`shared/slides/`, `output/`, `stage/`, `render/`) keep the
  screens' own colours and sizes, so they use arbitrary values rather than
  the app's tokens. Each page's body (black for the output and stage display,
  transparent for the render check, nothing scrolling) is utility classes on
  the `<body>`: set by the page's layout (`usePage("output", "…")`), and in
  `render.html` for the render check. The text outline and drop shadow
  are the variables `--outline` and `--drop` behind one `text-shadow`.
- **The songs page** has its own palette, in `styles/songs.css` (dark, and light
  under `prefers-color-scheme: light`), which replaces the app's colours on
  that page, and theme keys of its own there (`text-meta`,
  `text-body`, `font-title`, `rounded-lg`…).
- **The phone remote** has its sizes in `styles/remote.css` (`--tap` 44px,
  `--gutter`, the safe-area edges), and theme keys there
  (`min-h-tap`, `p-gutter`…), and the variants `narrow:`, `narrower:`,
  `narrowest:` and `tall:`. Its layout (phone, tablet, desktop) is
  `data-layout` on the page's root, read with `in-data-[layout=phone]:`.

## Finding elements in tests and code

Never by a styling class. The e2e uses roles and labels first, then
`data-testid`, then `data-slot` (`stage-frame`, `text-box`, `track-layer`,
`panel`, `menu`, `card-title`…), with states as `data-state` (`leaving`,
`covering`), `data-kind` (`main`, `caption`, `nursery`) and the like.

## Checking that the UI didn't change

A change meant to leave the UI as it is (a refactor, a dependency update) is
checked by comparing computed styles:

1. On the code before the change, record a baseline twice:
   `LOOK=record:base-1 node tools/e2e/web.mjs` and `tools/e2e/layout.mjs`,
   then the same with `base-2`. The second run shows what changes by itself
   from run to run.
2. On the changed code: `LOOK=record:after …`.
3. `node tools/e2e/look-compare.mjs base-1 after base-2` lists every
   difference with where it was seen; `tools/e2e/look-diverge.mjs` shows where
   two snapshots' element trees part.

`tools/e2e/look.mjs` records every element's computed style (and its
`::before` and `::after`) at each screenshot and before each click: as it is,
with every element hovered, and with every element focused, after any
transition has finished.

The move to Tailwind (November 2026) was checked this way against a baseline
recorded on 0.26.5.
