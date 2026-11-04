import type { ComponentProps, ReactNode } from "react";

/** How a field looks: a phone-sized box on the page's surface. */
const box = "rounded-xl border border-line bg-surface px-3 py-2 text-fg";

/** A field's label, with the field under it (a <label> around it). */
export const labelClass = "flex flex-col gap-1 text-fg-muted text-meta";
/** A text field's classes: the box, the column's width, a finger's height, the body's size. */
export const fieldClass = `${box} min-h-10.5 w-full text-body`;
/** The lyrics: a text field in a monospaced font, taller as it's dragged. */
export const lyricsClass = `${box} min-h-10.5 w-full resize-y [font:16px/1.45_ui-monospace,SFMono-Regular,Menlo,monospace]`;

/** The sign-in form and the song form: one column. */
export function Form(props: Omit<ComponentProps<"form">, "className">) {
  return <form className="flex flex-col gap-3 pt-1" {...props} />;
}

/** A form's heading. */
export function FormTitle({ children }: { children: ReactNode }) {
  return <h1 className="font-title text-[22px]">{children}</h1>;
}

/** A checkbox and its words, a finger's height. The box keeps a field's padding, border and size of type. */
export function Check({ children, ...props }: Omit<ComponentProps<"input">, "className" | "type">) {
  return (
    <label className="flex min-h-9 flex-row items-center gap-2.5 text-body text-fg">
      <input type="checkbox" className={`${box} h-5 min-h-5 w-5 text-body`} {...props} /> {children}
    </label>
  );
}

/** A group of fields under a small heading: the links, the collections. */
export function Fieldset({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
      <legend className="px-0 pt-0 pb-1 text-fg-muted text-meta">{legend}</legend>
      {children}
    </fieldset>
  );
}

/** What went wrong. */
export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p className="text-[#e5484d] text-meta" role="alert">
      {children}
    </p>
  );
}
