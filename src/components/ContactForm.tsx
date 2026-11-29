"use client";

import { useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { fieldControlClasses } from "@/components/ui/fieldStyles";
import {
  CONTACT_FIELDS,
  CONTACT_LIMITS,
  CONTACT_REASONS,
  HONEYPOT_FIELD,
  INITIAL_CONTACT_STATE,
  STATUS_MESSAGES,
  TOKEN_FIELD,
  readContactValues,
  validateContact,
  type ContactField,
  type ContactFieldErrors,
  type ContactFormState,
  type ContactStatus,
} from "@/lib/contact/schema";
import { cx } from "@/lib/cx";
import { ContactFormField } from "./ContactFormField";

/** The server action signature the form expects (see `sendContactMessage`). */
export type ContactAction = (
  previous: ContactFormState,
  formData: FormData,
) => Promise<ContactFormState>;

/** Props for {@link ContactForm}. */
export interface ContactFormProps {
  /** The server action that validates and sends the message. */
  action: ContactAction;
  /**
   * Server action that issues the signed timing token (`issueContactFormToken`). Called once
   * after hydration; the token goes into a hidden field. Without JavaScript it never runs, so
   * the server treats the post as a no-JavaScript one. When it resolves to `null` (mail not
   * configured) or fails, the form simply posts without a token.
   */
  issueToken?: () => Promise<string | null>;
}

/** Statuses that report a problem (the rest are neutral or good news). */
const PROBLEM_STATUSES: ReadonlySet<ContactStatus> = new Set([
  "invalid",
  "not-configured",
  "too-fast",
  "expired",
  "invalid-token",
  "rate-limited",
  "failed",
]);

/** Results that mean the token must be replaced before the next send. */
const TOKEN_RETRY_STATUSES: ReadonlySet<ContactStatus> = new Set(["expired", "invalid-token"]);

/** The message field's hint, also the visible length guidance. */
const MESSAGE_HINT = `Between ${CONTACT_LIMITS.messageMin} and ${CONTACT_LIMITS.messageMax.toLocaleString("en-US")} characters.`;

/**
 * Focuses the first field with an error, in form order.
 *
 * @param form - The form element.
 * @param errors - Errors per field.
 */
function focusFirstInvalid(form: HTMLFormElement | null, errors: ContactFieldErrors) {
  const field = CONTACT_FIELDS.find((name) => errors[name]);
  if (!form || !field) return;
  const element = form.elements.namedItem(field);
  if (element instanceof HTMLElement) element.focus();
}

/**
 * The `/contact` message form (#32): name, email, an optional reason and the message.
 *
 * Progressive enhancement: it is a real `<form>` posting to the server action, so it works
 * before (or without) JavaScript; the server then re-renders it with the result and the typed
 * values. With JavaScript, `useActionState` shows the pending state and the result in place, and
 * the shared zod schema checks the fields before anything is sent: errors appear inline under
 * each field (tied with `aria-describedby`, `aria-invalid` set) and focus moves to the first
 * one. After a send the fields clear (React resets the form to the now-empty values); after any
 * other outcome they keep what was typed.
 *
 * The result is shown and announced in a `role="status"` region that is always in the DOM. Only
 * `sent` says the message went out. A hidden honeypot field and the signed token
 * ({@link ContactFormProps.issueToken}) feed the server's spam checks. The form never depends
 * on the token to be usable. Ids come from `useId`, so
 * they stay unique while Next keeps a previous page mounted.
 */
export function ContactForm({ action, issueToken }: ContactFormProps) {
  const [state, formAction, pending] = useActionState(action, INITIAL_CONTACT_STATE);
  // Errors found in the browser before submitting. Cleared whenever a new server result
  // arrives, so the server's answer always wins (derived during render, no effect).
  const [clientErrors, setClientErrors] = useState<ContactFieldErrors | null>(null);
  const [seenState, setSeenState] = useState(state);
  // Counts server results. React's automatic form reset after an action does not re-apply an
  // updated `defaultValue` to a <select>, so the select is keyed on this to remount with the
  // echoed reason (inputs and the textarea do pick up their new defaults).
  const [results, setResults] = useState(0);
  // The signed timing token, fetched after hydration. `null` on the server and in the first
  // client render, so the markup matches (no hydration mismatch).
  const [token, setToken] = useState<string | null>(null);
  // Bumped when the server rejects the token (expired or invalid), to fetch a fresh one so the
  // visitor can simply send again; the typed text is kept.
  const [tokenRound, setTokenRound] = useState(0);
  if (seenState !== state) {
    setSeenState(state);
    setClientErrors(null);
    setResults(results + 1);
    if (TOKEN_RETRY_STATUSES.has(state.status)) {
      setToken(null);
      setTokenRound(tokenRound + 1);
    }
  }
  const formRef = useRef<HTMLFormElement>(null);
  const baseId = useId();
  const ids: Record<ContactField | "honeypot" | "status", string> = {
    name: `${baseId}-name`,
    email: `${baseId}-email`,
    reason: `${baseId}-reason`,
    message: `${baseId}-message`,
    honeypot: `${baseId}-hp`,
    status: `${baseId}-status`,
  };

  const errors = clientErrors ?? state.fieldErrors;
  const status: ContactStatus = clientErrors ? "invalid" : state.status;
  const message = pending
    ? "Sending your message…"
    : clientErrors
      ? STATUS_MESSAGES.invalid
      : state.message;
  const problem = !pending && PROBLEM_STATUSES.has(status);

  // Fetch the token after mount, and again after the server rejected it (`tokenRound`): an
  // external call, so an effect is the right tool.
  useEffect(() => {
    if (!issueToken) return;
    let active = true;
    issueToken().then(
      (issued) => {
        if (active) setToken(issued);
      },
      () => {
        // No token: the server applies the stricter no-token rate limit instead.
      },
    );
    return () => {
      active = false;
    };
  }, [issueToken, tokenRound]);

  // A server-side "invalid" result (for example when the browser check was skipped) moves focus
  // to the first field to fix, like the browser check does.
  useEffect(() => {
    if (state.status === "invalid") focusFirstInvalid(formRef.current, state.fieldErrors);
  }, [state]);

  /** Checks the fields with the shared schema; on errors, blocks the submit and shows them. */
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    const result = validateContact(readContactValues(new FormData(event.currentTarget)));
    if (result.success) {
      setClientErrors(null);
      return;
    }
    event.preventDefault();
    setClientErrors(result.fieldErrors);
    focusFirstInvalid(event.currentTarget, result.fieldErrors);
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      noValidate
      data-testid="contact-form"
      className="relative"
    >
      <fieldset className="grid min-w-0 gap-6">
        <legend className="sr-only">Your message</legend>
        <div className="grid gap-6 sm:grid-cols-2">
          <ContactFormField id={ids.name} label="Name" error={errors.name}>
            {({ describedBy, invalid }) => (
              <input
                id={ids.name}
                name="name"
                type="text"
                autoComplete="name"
                required
                defaultValue={state.values.name}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={fieldControlClasses(invalid)}
              />
            )}
          </ContactFormField>
          <ContactFormField id={ids.email} label="Email" error={errors.email}>
            {({ describedBy, invalid }) => (
              <input
                id={ids.email}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                spellCheck={false}
                required
                defaultValue={state.values.email}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={fieldControlClasses(invalid)}
              />
            )}
          </ContactFormField>
        </div>

        <ContactFormField id={ids.reason} label="Reason" optional error={errors.reason}>
          {({ describedBy, invalid }) => (
            <select
              key={results}
              id={ids.reason}
              name="reason"
              defaultValue={state.values.reason}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              className={fieldControlClasses(invalid, "sm:max-w-sm")}
            >
              <option value="">Choose a reason</option>
              {CONTACT_REASONS.map((reason) => (
                <option key={reason.value} value={reason.value}>
                  {reason.label}
                </option>
              ))}
            </select>
          )}
        </ContactFormField>

        <ContactFormField
          id={ids.message}
          label="Message"
          hint={MESSAGE_HINT}
          error={errors.message}
        >
          {({ describedBy, invalid }) => (
            <textarea
              id={ids.message}
              name="message"
              rows={7}
              required
              defaultValue={state.values.message}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              className={fieldControlClasses(invalid, "resize-y")}
            />
          )}
        </ContactFormField>

        {/* Honeypot: off screen, out of the tab order and hidden from assistive technology. */}
        <div aria-hidden="true" className="sr-only">
          <label htmlFor={ids.honeypot}>Leave this field empty</label>
          <input
            id={ids.honeypot}
            name={HONEYPOT_FIELD}
            type="text"
            tabIndex={-1}
            autoComplete="off"
            defaultValue=""
          />
        </div>
        {token && <input type="hidden" name={TOKEN_FIELD} value={token} />}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
          <Button
            type="submit"
            aria-disabled={pending || undefined}
            className="shrink-0 self-start whitespace-nowrap"
          >
            {pending ? "Sending…" : "Send message"}
          </Button>
          <p className="max-w-prose text-sm text-muted">
            Replies go to the email address you enter. This site doesn&apos;t keep a copy.
          </p>
        </div>
      </fieldset>

      <div
        id={ids.status}
        role="status"
        aria-live="polite"
        data-status={pending ? "pending" : status}
      >
        {message && (
          <p
            className={cx(
              "mt-6 flex gap-3 rounded-lg border px-4 py-3 text-sm leading-relaxed text-foreground",
              problem
                ? "border-danger/60 bg-background"
                : "border-neon/60 bg-accent-soft shadow-glow-sm",
            )}
          >
            <span
              aria-hidden="true"
              className={cx(
                "mt-1.5 size-2 shrink-0 rotate-45 border",
                problem ? "border-danger" : "border-neon bg-neon",
              )}
            />
            <span>{message}</span>
          </p>
        )}
      </div>
    </form>
  );
}
