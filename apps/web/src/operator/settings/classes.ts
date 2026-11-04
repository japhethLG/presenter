// Settings' class strings: the old `.settings-section`, `.field`, `.check`, `.row` and
// `.segmented` rules, with Settings' adjustments of them (docs/styling.md). The sections and the
// checkboxes' labels carry `data-slot`s, which tests find them by.
import {
  CHECK_LABEL,
  cn,
  FIELD_LABEL as SHARED_FIELD_LABEL,
  SEGMENTED as SHARED_SEGMENTED,
  segmentVariants,
} from "../../shared/ui/index.ts";

/**
 * A section of Settings (`.settings-section`): a column, with a line above it after another
 * one. Every input in it but a checkbox is as wide as it (also the logo picker's, MediaPicker's).
 */
export const SECTION = cn(
  "flex flex-col gap-2.5",
  "[[data-slot=settings-section]+&]:pt-4 [[data-slot=settings-section]+&]:border-t",
  "[[data-slot=settings-section]+&]:border-t-line",
  "[&_input:not([type=checkbox])]:w-full",
);

/** A section's title (`.settings-section h3`): its scope (SCOPE) beside it. */
export const H3 = "flex items-baseline gap-2 text-md font-semibold";

/** Who a setting is for, beside a section's title (`.settings-section h3 .scope`). */
export const SCOPE = "text-xs font-medium text-fg-subtle";

/** A labelled field (`<label>`, the old `.field`): its small label over the control. */
export const FIELD_LABEL = SHARED_FIELD_LABEL;

/** A checkbox and its words (`<label>`, the old `.check`), at the start of a section's column. */
export const CHECK = cn(CHECK_LABEL, "self-start");

/** Controls side by side (the old `.row`). */
export const ROW = "flex gap-2 items-center";

/** Warning words (the old `.warn-text`). */
export const WARN = "text-warn";

/** A choice of a few (the old `.segmented`, `role="radiogroup"`), at the start of a section's column. */
export const SEGMENTED = cn(SHARED_SEGMENTED, "self-start");

/** One choice of a SEGMENTED, on a Button. */
export const SEGMENT = segmentVariants({ size: "md" });
