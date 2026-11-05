import type { ComponentProps } from "react";
import { cn } from "./cn.ts";

/** A bordered button in a header: "+ Add a song", "Edit". */
export function ActionButton(props: Omit<ComponentProps<"button">, "className">) {
  return (
    <button
      type="button"
      className="h-8.5 rounded-lg border border-line bg-surface px-3 py-0 text-accent text-lg"
      {...props}
    />
  );
}

/** A form's one main button, full width in the form's column. */
export function PrimaryButton(props: Omit<ComponentProps<"button">, "className">) {
  return (
    <button
      type="submit"
      className="h-11.5 rounded-xl border-none bg-accent font-semibold text-body text-white disabled:opacity-60"
      {...props}
    />
  );
}

/** A button that reads as a link, in the text's own size (`font: inherit`, styles/songs.css). */
export function LinkButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn("border-none bg-transparent p-0 text-accent", className)}
      {...props}
    />
  );
}

/** A collection to filter the list by: pressed when it's the one shown. */
export function Chip(props: Omit<ComponentProps<"button">, "className">) {
  return (
    <button
      type="button"
      className="h-8 flex-none rounded-[16px] border border-line bg-surface px-3 py-0 text-fg-muted text-meta aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-fg"
      {...props}
    />
  );
}
