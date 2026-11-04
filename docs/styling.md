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

`apps/web/src/shared/ui/`, exported from `index.ts`. Each one renders the
elements the hand-written CSS styled, with the same computed style, and takes
`className` (merged last with `cn()`), `ref` and the rest of its element's
props.

| Component | Renders | Replaces | Notes |
|---|---|---|---|
| `Button` | `button` | `button`, `button.primary`, `button.danger` | `variant`: default, primary, danger, ghost; `size`: default, icon. It is `group/button` with `data-variant`. `buttonVariants()` gives the classes for another element; `BUTTON_BASE` is the plain `button` rule |
| `IconButton` | `button` | `.icon-btn` | `icon`, `label` (its name and tooltip); a ghost Button of the icon size |
| `Input`, `Select`, `Textarea` | `input`, `select`, `textarea` | `input, select, textarea` and their hover, focus and placeholder | `FIELD` is the shared classes |
| `Checkbox`, `ColorInput` | `input type=checkbox`, `input type=color` | `input[type=checkbox]`, `input[type=color]` | every field rule too, as before |
| `FieldRow` | `div`, or `form` with `as="form"` | `.field-row`, `.field-row.end`, `.field-row input` | `end` |
| `Kbd` | `kbd` | `.kbd`, `button.primary .kbd` | white inside `<Button variant="primary">`; also inside a raw `button.primary` until those are moved |
| `Empty`, `EmptyActions` | `div` (`p`, `div`), `span` | `.empty-state`, `.empty-title`, `.empty-body`, `.empty-actions` | `icon`, `title` |
| `Panel`, `PanelHead`, `PanelTitle`, `PanelFoot` | `section` (or `form` with `as="form"`), `header`, `span`, `footer` | `.panel`, `.panel-head`, `.panel-title`, `.panel-foot` | |
| `Menu` | `div` > `button` + `div[role=menu]` > `button[role=menuitem]` | `.menu-root`, `.menu-trigger`, `.menu`, its items, `.menu-icon`, `.menu-label`, `.menu-hint`, `.menu-sep` | `className` (root), `triggerClassName`, `listClassName` |
| `Popover`, `PopoverBody` | `div[role=dialog]`, `div` | `.popover`, `.popover-body` and its `section`, `section + section` and `h3` | PopoverBody styles every `section` and `h3` in it, as the descendant rules did: change them with the same variants (`className="[&_section]:p-2"`) |
| `Toast` | `div[role=status\|alert]` > `span` + `button` | `.toast`, `.toast.error`, `.toast-close` | `@keyframes toast-in` is in `operator/styles.css` |
| `Dialog`, `DialogHeader`, `DialogFooter`, `DialogTitle` | `div` (backdrop) > `div[role=dialog]`, `header`, `footer`, `h2` | `.modal-backdrop`, `.modal`, `.modal > header`, `.modal > footer`, `.modal h2` | Dialog's props are the dialog's; `backdrop` takes the backdrop's (`className`, `onMouseDown`) |
| `Spacer` | `span` | `.spacer` | |
| `Eyebrow` | `span`, or `h3`/`h4` with `as` | `.eyebrow` | |
| `TEXT.muted`, `TEXT.eyebrow` | (classes) | `.muted`, `.eyebrow` | for any element: `className={TEXT.muted}` |

Tests and code find these by `data-slot`: `panel`, `panel-head`, `menu` (the
list), `popover`, `toast`, `eyebrow` and `empty-state`. Two old class names
stay as markers, styling nothing of their own, because legacy rules elsewhere
find the elements by them: `empty-state` (`.schedule-list:has(+ .empty-state)`)
and `menu-root` (`.filter-item:has(.menu-root)`).

How the old cascade was kept:

- **Hover** is a plain `:hover` in the operator window: `operator/styles.css`
  redefines the `hover` variant (`@custom-variant hover (&:hover)`) without
  Tailwind's `@media (hover: hover)`, as the old rules had none. The remote
  keeps Tailwind's, since its CSS guarded some hovers.
- **Pressed while hovered.** The old hover rules of `button.primary`,
  `button.danger`, `.menu-trigger` and the menu items outranked
  `button:active`, so these keep their hover colour when pressed while
  hovered (`enabled:hover:active:…`). A menu item keeps its highlight when
  pressed with keyboard focus too.
- **A danger menu item** keeps its colour with keyboard focus (its rule came
  after the focus rule) and takes the live border colour under the pointer
  (it was a `button.danger`).
- **Shorthands** that no utility matches stay whole as arbitrary properties:
  `[transition:…]`, `[box-shadow:var(--shadow)]` (`shadow-*` adds Tailwind's
  ring layers), `[transform:translateX(-50%)]`, `[outline:none]`.
- **`font: inherit`** is `FONT_INHERIT`, `[:where(&)]:[font:inherit]`:
  Tailwind sorts a `font` shorthand after `text-md` and `font-medium`, so it
  has zero specificity to let them win. Kbd's whole `font` is written the same
  way.
- **`background: transparent`** (and `background: none`) is `BG_CLEAR`,
  `bg-transparent bg-position-[0_0]`: the build minifies the old declaration
  to `background: 0 0`, so its background-position is `0px 0px`, not
  `0% 0%`. A state whose old rule set another `background` (a button's hover
  and pressed states, an open menu's trigger, a focused menu item) puts it
  back with `bg-position-[initial]`. So does a feature that gives a ghost
  button or a menu trigger a background of its own (`.card-actions
  .icon-btn`): `bg-… bg-position-[initial]`, because tailwind-merge drops
  `bg-transparent` but keeps `bg-position-[0_0]`, and the old `background:`
  shorthand reset the position.
- **White at an opacity** is written as `rgb(255_255_255/0.75)`, not
  `white/75`, which compiles to `color-mix()` and computes differently.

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

### Moving an area to utilities

1. **Read the area's legacy rules in full.** For each rule, note which elements
   it styles. That includes descendant (`.panel .title`), sibling (`a + b`),
   state (`:hover`, `[aria-pressed]`, `.selected`) and parent-state
   (`.row:hover .actions`) selectors.
2. **Write the same declarations as utilities on those elements.**
   - Use the theme's tokens and scale: `px-2.5` for 10px, `text-fg-muted` for
     `var(--text-2)`.
   - Use arbitrary values only for one-off geometry.
   - A parent's state becomes `group`/`group-hover/<name>:` or
     `has-[…]:`.
   - A class that marks state (`.selected`, `.live`) becomes a `data-*` or
     ARIA attribute variant, and the class goes.
   - A pseudo-element becomes `before:`/`after:` with `content-['']`.
   - A media query becomes `max-[700px]:`, `min-[…]:` or an arbitrary
     `[@media(...)]:`.
   - Keyframes go in the page's stylesheet, with the same name and timing.
3. **Mind the old cascade.** Specificity and source order decided which rule
   won; utilities are decided by Tailwind's own order (a variant after the base
   utility; `hover` before `focus` before `active`). Where an old
   higher-specificity rule beat a later one, make the winner explicit. For
   example, give the pressed state the hover colour when the old hover rule
   won.
4. **Use `shared/ui` components** for buttons, fields, menus, popovers,
   panels, dialogs and empty states. Pass the area's adjustments through
   `className` and the slot props.
5. **Keep the DOM:** the same elements, attributes, text and order.
   - Old class names go once their styles are utilities.
   - Where a test or code finds an element by a class, add
     `data-slot="<old name>"` to it. The tests are repointed separately.
6. **Delete the area's rules from its legacy file.** An emptied legacy file is
   removed, along with its `@import`.
7. **Check that each utility exists in the build:** build, then look in
   `dist/assets/*.css`. A misspelt utility generates nothing, silently.

### The slides (moved)

`shared/slides/slides.css` is gone: the stage, its layers and text boxes, the
transitions, the alerts, the output window, the stage display and the render
check are utilities in `shared/slides/*.tsx`, `output/`, `stage/` and
`render/`. What is left in CSS:

- the `body` of each page (`body.output`, `body.stage-body`,
  `body.render-check`, their classes set in the page's HTML) in that page's
  `base.css`, in the base layer;
- `@keyframes alert-in` in `output/styles.css`;
- the fonts, `shared/slides/fonts.css`.

The slides keep their own colours and sizes (what the screens show), so they
use arbitrary values rather than the app's tokens. Shorthands that no utility
matches exactly stay whole as arbitrary properties: `[font:…]`, `[border:0]`,
`[transition:…]`, `[transform:translateX(-50%)]` (Tailwind's `translate-*`
sets `translate`, not `transform`). The text outline and drop shadow are the
variables `--outline` and `--drop` behind one `text-shadow`, each set by
`FitText` to its value or to nothing.

Tests and code find the slides' elements by `data-slot` (`stage-frame`,
`layer`, `text-box`, `track-layer`, `slideshow`, `alert`, `stage-clock`…), their
old state classes now `data-state` (`leaving`, `covering`, `soon`, `over`),
`data-kind` (`main`, `caption`, `nursery`, `message`, `embed-poster`) and
`data-ready`.

The stage frame also keeps its old class `stage-frame`, styling nothing of
its own, until `operator/legacy/11-editors.css` (`.theme-preview .stage-frame`)
finds it by its `data-slot` instead.

### The songs page (moved)

`songs/songs.css` is gone: the choir's songs page is utilities in
`songs/main.tsx` and small components in `songs/ui/` (`Page`, `TopBar`,
`BackButton`, `Empty`, `Note`, `ActionButton`, `PrimaryButton`, `LinkButton`,
`Chip`, `Form`, `FormTitle`, `Check`, `Fieldset`, `ErrorText`, and the field
classes `labelClass`, `fieldClass`, `lyricsClass`). What is left in CSS:

- the page's palette, `songs/tokens.css`, in the theme layer after the app's
  tokens: dark, and light under `prefers-color-scheme: light`. Its
  `--surface-2`, `--border`, `--text-*`, `--accent`, `--accent-soft` and
  `--warn` replace the app's on this page, so `bg-surface-2`, `border-line`,
  `text-fg`… are the page's colours;
- its element defaults (`color-scheme`, the body's type, `font: inherit` on
  buttons and inputs, the focus ring), `songs/base.css`, in the base layer;
- the page's own theme keys, in an `@theme inline` block in
  `songs/styles.css`: `bg-bg`, `bg-surface`, `text-meta` (14px), `text-body`
  (16px), `font-title` (650), `tracking-tight`, `rounded-lg`/`xl`/`2xl`
  (8, 10, 12px). `songs/ui/cn.ts` tells tailwind-merge about them.

`border: 0` is `border-none` (`border-0` leaves the browser's border style).
The tests find the page's elements by role, label and the `choir-song` test
id (and the song's title as the link's first `span`), so it has no
`data-slot`s.

### The phone remote (moved)

`remote/remote.css` is gone: the remote is utilities in `remote/*.tsx` and
its own small components in `remote/ui/` (it is a phone UI, with bigger tap
targets, and doesn't use `shared/ui`): `Button` (`primary`, `bare`, size
`icon`), `Input`, `Select`, `SearchField`, `Segmented` and `Segment`,
`Panel`, `PanelHead`, `PanelTitle`, `List`, `Badge`, `Banner`, and class
strings in `ui/text.ts` (`EYEBROW`, `COUNT`, `EMPTY`…) and `ui/page.ts` (the
top bar, the pairing card). What is left in CSS:

- the remote's sizes, `remote/tokens.css`, in the theme layer after the app's
  tokens: `--r` (8px), `--r-sm` (6px), `--tap` (44px), `--gutter`, `--top`,
  `--tabbar`, `--font`, and `--edge-r`/`-b`/`-l` (the gutter, or the safe area
  where that's wider). Its colours are the operator's (`tokens.css`, dark);
- its element defaults, `remote/base.css`, in the base layer: the page's type
  (on `:root, body`, to win over `shared/slides/base.css`'s `:root`),
  `font: inherit` on buttons and fields, the focus ring, reduced motion;
- its theme keys and screen sizes, in `remote/styles.css`: `min-h-tap`,
  `p-gutter`, `min-h-top`, `min-h-tabbar`, `pr-edge-r`…, `rounded-lg`/`xl`,
  `text-xl` (16px); and the variants `narrow:` (max-width 639px), `narrower:`
  (420px), `narrowest:` (340px) and `tall:` (min-height 560px), exact media
  queries (`max-[640px]:` is `width < 640px`). `remote/ui/cn.ts` tells
  tailwind-merge about the keys.

The layout (phone, tablet, desktop) is `data-layout` on the page's root;
what a phone changes inside the panels is `in-data-[layout=phone]:`. The
`.remote.phone .panel` padding won over the pairing card's, and still does.

Where the old cascade decided differently from Tailwind's order, the winner
is written out:
- a pressed top-bar button still shows the pointer and a press
  (`aria-pressed:hover:…`), and a primary button pressed under the pointer
  keeps the pointer's colour (`hover:active:…`);
- a row's main button shows nothing under the pointer (the row does), even
  pressed; the Live bar's Next stays lighter, pointed at and pressed;
- `button.icon` beat `.item-live`, so a row's play button is 40px wide, not
  `tap`; `button.link`'s `font: inherit` beat `.small`, so Switch computer is
  in the bar's size.

The computed values are kept exactly: shadows, `transform`, `transition`,
`backdrop-filter` and `outline: none` are arbitrary properties
(`[box-shadow:…]`; Tailwind's `shadow-*` adds layers of its own, `translate-*`
sets `translate`), and a one-sided border sets only that side's colour
(`border-b border-b-line`).

Code and tests find the panels by `data-slot="panel"`, a slide by
`data-slot="monitor"`, and the speaker view's title by
`data-slot="speaker-title"`.
