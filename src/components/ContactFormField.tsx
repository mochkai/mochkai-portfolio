import type { ReactNode } from "react";

/** What a {@link ContactFormField} passes to its control. */
export interface FieldControlProps {
  /** Space-separated ids of the hint and error, for `aria-describedby` (undefined when none). */
  describedBy: string | undefined;
  /** True when the field has an error to show. */
  invalid: boolean;
}

/** Props for {@link ContactFormField}. */
export interface ContactFormFieldProps {
  /** The control's id (from `useId`, so it is unique even while another page stays mounted). */
  id: string;
  /** Visible label text. */
  label: string;
  /** Adds a muted "(optional)" after the label. Required fields carry no marker. */
  optional?: boolean;
  /** Short guidance under the label, linked with `aria-describedby`. */
  hint?: string;
  /** Inline error under the control, linked with `aria-describedby`. */
  error?: string;
  /** Renders the control with the ids and state it needs. */
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * One labelled form field: a visible `<label>`, an optional hint, the control and an inline
 * error. The hint and error are tied to the control through `aria-describedby`, so a screen
 * reader reads them with the field. The error starts with a "!" glyph, so it is not shown by
 * colour alone.
 */
export function ContactFormField({
  id,
  label,
  optional = false,
  hint,
  error,
  children,
}: ContactFormFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="font-display text-sm font-medium text-foreground">
        {label}
        {optional && (
          <>
            {" "}
            <span className="font-sans font-normal text-muted">(optional)</span>
          </>
        )}
      </label>
      {hint && (
        <p id={hintId} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
      <div className="mt-2">{children({ describedBy, invalid: Boolean(error) })}</div>
      {error && (
        <p id={errorId} className="mt-2 flex gap-2 text-sm text-danger">
          <span aria-hidden="true" className="font-mono font-semibold">
            !
          </span>
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
