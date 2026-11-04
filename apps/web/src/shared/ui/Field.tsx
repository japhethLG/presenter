import type {
  FormHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { FONT_INHERIT } from "./classes.ts";
import { cn } from "./cn.ts";

/**
 * What every text field, select and textarea has (the old `input, select, textarea` rules):
 * a control's height, the field surface, a border that lightens under the pointer and turns
 * accent with focus. Hover has no `:not(:disabled)`, as it had none.
 */
export const FIELD = [
  "h-control py-0 px-2 rounded-sm bg-field text-fg border border-line-strong",
  FONT_INHERIT,
  "text-md [transition:border-color_var(--ease)]",
  "hover:border-field-hover focus:border-accent focus:[outline:none]",
].join(" ");

const PLACEHOLDER = "placeholder:text-fg-subtle";

type Props<A, E> = A & { ref?: Ref<E> };

/** A one-line text field (`<input>`; a checkbox or colour is Checkbox or ColorInput). */
export function Input({
  className,
  ...rest
}: Props<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement>) {
  return <input className={cn(FIELD, PLACEHOLDER, className)} {...rest} />;
}

/** A dropdown list (`<select>`), styled as a field. */
export function Select({
  className,
  ...rest
}: Props<SelectHTMLAttributes<HTMLSelectElement>, HTMLSelectElement>) {
  return <select className={cn(FIELD, className)} {...rest} />;
}

/** Text on several lines: a field as high as its rows, with padding all round. */
export function Textarea({
  className,
  ...rest
}: Props<TextareaHTMLAttributes<HTMLTextAreaElement>, HTMLTextAreaElement>) {
  return <textarea className={cn(FIELD, PLACEHOLDER, "h-auto p-2", className)} {...rest} />;
}

/** A checkbox in the accent colour (it has every field rule too, as `input[type=checkbox]` had). */
export function Checkbox({
  className,
  ...rest
}: Props<Omit<InputHTMLAttributes<HTMLInputElement>, "type">, HTMLInputElement>) {
  return (
    <input
      type="checkbox"
      className={cn(FIELD, PLACEHOLDER, "h-auto accent-accent", className)}
      {...rest}
    />
  );
}

/** A colour well (`<input type="color">`), as wide as a short field. */
export function ColorInput({
  className,
  ...rest
}: Props<Omit<InputHTMLAttributes<HTMLInputElement>, "type">, HTMLInputElement>) {
  return (
    <input
      type="color"
      className={cn(FIELD, PLACEHOLDER, "w-10 p-0.5 cursor-pointer", className)}
      {...rest}
    />
  );
}

/**
 * Controls side by side (the old `.field-row`), its inputs taking the room; `end` puts them at the
 * end. A `<div>`, or a `<form>` with `as="form"`.
 */
export function FieldRow({
  as,
  end,
  className,
  ...rest
}: { end?: boolean; className?: string } & (
  | ({ as?: "div" } & Props<HTMLAttributes<HTMLDivElement>, HTMLDivElement>)
  | ({ as: "form" } & Props<FormHTMLAttributes<HTMLFormElement>, HTMLFormElement>)
)) {
  const Tag = as ?? "div";
  const classes = cn(
    "flex gap-1.5 [&_input]:flex-1 [&_input]:min-w-0",
    end && "justify-end",
    className,
  );
  return <Tag className={classes} {...(rest as HTMLAttributes<HTMLElement>)} />;
}
