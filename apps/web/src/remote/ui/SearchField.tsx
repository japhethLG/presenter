import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";
import { ICON } from "../parts.ts";
import { Input } from "./Field.tsx";

/** A search field: the magnifier and the text in one box, its border the accent while typing in it. */
export function SearchField(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is Input, an <input> inside the label
    <label className="flex items-center gap-2 min-w-0 px-2.5 bg-surface-0 border border-line-strong rounded-lg text-fg-subtle focus-within:border-accent">
      <Search {...ICON} size={16} />
      <Input
        type="search"
        className="flex-1 p-0 bg-transparent border-0 border-none border-current [outline:none]"
        {...props}
      />
    </label>
  );
}
