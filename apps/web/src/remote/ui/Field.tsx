import type { InputHTMLAttributes, Ref, SelectHTMLAttributes } from "react";
import { cn } from "./cn.ts";

/** A field's look: 40 px high, darker than the panel, and 16 px type (no zoom on a phone when focused). */
const FIELD =
  "min-h-10 px-2.5 py-0 min-w-0 bg-surface-0 border border-line-strong rounded-lg text-xl";

export function Input({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input className={cn(FIELD, "placeholder:text-fg-subtle", className)} {...rest} />;
}

export function Select({
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  return <select className={cn(FIELD, className)} {...rest} />;
}
