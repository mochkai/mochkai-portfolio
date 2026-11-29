import { cx } from "@/lib/cx";

/**
 * Shared look for text inputs, selects and textareas: dark well on the slate panel, a border at
 * 4:1 or more against the well (`muted` at 70 %), a 44 px minimum height, and a neon border on
 * focus (the global `:focus-visible` ring is drawn as well). The border transition is 150 ms and
 * exists only under `motion-safe:`.
 */
const BASE =
  "block min-h-11 w-full rounded-lg border bg-background px-3.5 py-2.5 text-base text-foreground " +
  "placeholder:text-muted focus:border-neon " +
  "motion-safe:transition-[border-color,box-shadow] motion-safe:duration-150 motion-safe:ease-out " +
  "disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Returns the class list for a form control.
 *
 * @param invalid - Uses the `danger` border (paired with an inline error message, never alone).
 * @param className - Extra classes, such as a fixed height for a textarea. Do not pass a border
 * color here; it would conflict with the one chosen by `invalid`.
 */
export function fieldControlClasses(invalid: boolean, className?: string): string {
  return cx(BASE, invalid ? "border-danger" : "border-muted/70 hover:border-muted", className);
}
