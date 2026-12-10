// Inline completion for a text field (the songs and scripture search boxes, here and on the remote):
// the rest of the best match shows greyed after what is typed, and Tab or → takes it. A deletion or
// Escape puts it away until the next letter typed, so it never fights what is being erased.
import { completionOf } from "@presenter/core";
import {
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

interface Options {
  value: string;
  /** The whole of what `value` may be completed to ("Genesis" for "gen"), if anything. */
  complete(value: string): string | undefined;
  /** Taken (Tab or →): the field's value becomes this. */
  onAccept(completed: string): void;
  onKeyDown?(e: KeyboardEvent<HTMLInputElement>): void;
}

/** Where the rest goes: after the typed text, in the field's font. */
interface Place {
  left: number;
  top: number;
  height: number;
  maxWidth: number;
  font: string;
  letterSpacing: string;
}

let canvas: HTMLCanvasElement | undefined;
function textWidth(text: string, font: string, letterSpacing: string) {
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = font;
  if ("letterSpacing" in ctx)
    ctx.letterSpacing = letterSpacing === "normal" ? "0px" : letterSpacing;
  return ctx.measureText(text).width;
}

/**
 * The field's props (spread them on the `<input>`), and the greyed rest to put beside it: in the
 * element the input is positioned in (its offsetParent: a `relative` wrapper).
 */
export function useInlineCompletion({ value, complete, onAccept, onKeyDown }: Options) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [atEnd, setAtEnd] = useState(true);
  /** A deletion or Escape: no completion until the next letter typed. */
  const [off, setOff] = useState(false);
  const [place, setPlace] = useState<Place>();
  const full = focused && atEnd && !off ? complete(value) : undefined;
  const rest = full === undefined ? undefined : completionOf(value, full);

  useLayoutEffect(() => {
    const input = ref.current;
    if (!input || !rest) return setPlace(undefined);
    const cs = getComputedStyle(input);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const start = input.offsetLeft + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
    const left = start + textWidth(value, font, cs.letterSpacing) - input.scrollLeft;
    const end =
      input.offsetLeft +
      input.offsetWidth -
      parseFloat(cs.borderRightWidth) -
      parseFloat(cs.paddingRight);
    setPlace({
      left,
      top: input.offsetTop,
      height: input.offsetHeight,
      maxWidth: Math.max(0, end - left),
      font,
      letterSpacing: cs.letterSpacing,
    });
  }, [value, rest]);

  const caret = (e: SyntheticEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    setAtEnd(el.selectionStart === el.value.length && el.selectionEnd === el.value.length);
  };

  const inputProps = {
    ref,
    "aria-autocomplete": "inline" as const,
    autoComplete: "off",
    onFocus: (e: FocusEvent<HTMLInputElement>) => {
      setFocused(true);
      caret(e);
    },
    onBlur: () => setFocused(false),
    onSelect: caret,
    onInput: (e: FormEvent<HTMLInputElement>) =>
      setOff(((e.nativeEvent as InputEvent).inputType ?? "").startsWith("delete")),
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      const plain = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
      if (full !== undefined && rest && plain && (e.key === "Tab" || e.key === "ArrowRight")) {
        e.preventDefault();
        onAccept(full);
        return;
      }
      if (rest && e.key === "Escape") {
        e.preventDefault();
        setOff(true);
        return;
      }
      onKeyDown?.(e);
    },
  };

  const ghost: ReactNode =
    rest && place ? (
      <span
        aria-hidden
        data-slot="completion"
        className="pointer-events-none absolute flex items-center overflow-hidden whitespace-pre text-fg-subtle"
        style={{
          left: place.left,
          top: place.top,
          height: place.height,
          maxWidth: place.maxWidth,
          font: place.font,
          letterSpacing: place.letterSpacing,
        }}
      >
        {rest}
      </span>
    ) : null;

  return { inputProps, ghost, completion: rest && full };
}
