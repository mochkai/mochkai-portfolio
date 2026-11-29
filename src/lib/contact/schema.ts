import { z } from "zod";

/**
 * The contact form's shared contract (#32): field names, limits, the zod schema used by both the
 * browser (inline validation before submitting) and the server action (the real check), and the
 * state the action returns. Safe to import from client components: nothing here is secret.
 */

/** Visible fields, in form order. */
export const CONTACT_FIELDS = ["name", "email", "reason", "message"] as const;

/** Name of one visible field. */
export type ContactField = (typeof CONTACT_FIELDS)[number];

/**
 * Hidden honeypot field. People never see it; a bot that fills it gets a fake success. The name
 * is deliberately meaningless (not "website", "url", "email", ...) so password managers and
 * browser autofill leave it alone.
 */
export const HONEYPOT_FIELD = "hp_extra";

/**
 * Hidden field with the signed form token (render time plus an HMAC), added at request time
 * for the time-to-submit check. Absent when JavaScript is off or mail is not configured.
 */
export const TOKEN_FIELD = "formToken";

/** Length limits, shared by the schema, the hints and the tests. */
export const CONTACT_LIMITS = {
  nameMax: 100,
  emailMax: 254,
  messageMin: 20,
  messageMax: 2000,
} as const;

/** Optional reasons for getting in touch: the value sent by the form and its label. */
export const CONTACT_REASONS = [
  { value: "job", label: "Job opportunity" },
  { value: "project", label: "Freelance or project work" },
  { value: "collaboration", label: "Collaboration" },
  { value: "other", label: "Something else" },
] as const;

/** Value of one {@link CONTACT_REASONS} entry. */
export type ContactReason = (typeof CONTACT_REASONS)[number]["value"];

const REASON_VALUES = CONTACT_REASONS.map((reason) => reason.value) as [
  ContactReason,
  ...ContactReason[],
];

/**
 * Removes C0 and C1 control characters (keeping tabs and newlines when `multiline`) and normalizes line
 * endings, so stored text is plain and predictable.
 *
 * @param value - Raw text from the form.
 * @param multiline - Keep `\n` and `\t` (the message); otherwise every whitespace run becomes
 * one space (name, email).
 */
export function cleanText(value: string, multiline = false): string {
  const unixLines = value.replace(/\r\n?/g, "\n");
  if (multiline) {
    return unixLines.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "").trim();
  }
  return unixLines.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim();
}

/** The visitor's message, validated the same way in the browser and in the server action. */
export const contactSchema = z.object({
  name: z
    .string()
    .transform((value) => cleanText(value))
    .pipe(
      z
        .string()
        .min(1, { error: "Enter your name." })
        .max(CONTACT_LIMITS.nameMax, {
          error: `Use ${CONTACT_LIMITS.nameMax} characters or fewer.`,
        }),
    ),
  email: z
    .string()
    .transform((value) => cleanText(value))
    .pipe(
      z
        .string()
        .min(1, { error: "Enter your email address." })
        .max(CONTACT_LIMITS.emailMax, { error: "Enter a shorter email address." })
        .pipe(z.email({ error: "Enter an email address like name@example.com." })),
    ),
  reason: z
    .string()
    .optional()
    .transform((value) => (value ? value : undefined))
    .pipe(z.enum(REASON_VALUES, { error: "Choose a reason from the list." }).optional()),
  message: z
    .string()
    .transform((value) => cleanText(value, true))
    .pipe(
      z
        .string()
        .min(1, { error: "Enter a message." })
        .min(CONTACT_LIMITS.messageMin, {
          error: `Write at least ${CONTACT_LIMITS.messageMin} characters.`,
        })
        .max(CONTACT_LIMITS.messageMax, {
          error: `Keep it under ${CONTACT_LIMITS.messageMax.toLocaleString("en-US")} characters.`,
        }),
    ),
});

/** A validated, cleaned message. */
export type ContactMessage = z.infer<typeof contactSchema>;

/** The raw text of each visible field, as typed (echoed back so nothing is lost on an error). */
export type ContactValues = Record<ContactField, string>;

/** One error message per invalid field. */
export type ContactFieldErrors = Partial<Record<ContactField, string>>;

/** Empty values: a fresh form, or the form after a successful send. */
export const EMPTY_VALUES: ContactValues = { name: "", email: "", reason: "", message: "" };

/**
 * Reads the visible fields out of submitted form data. Missing or non-text entries become `""`.
 *
 * @param formData - The submitted form.
 */
export function readContactValues(formData: FormData): ContactValues {
  const read = (field: ContactField) => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return {
    name: read("name"),
    email: read("email"),
    reason: read("reason"),
    message: read("message"),
  };
}

/** Result of {@link validateContact}. */
export type ContactValidation =
  { success: true; data: ContactMessage } | { success: false; fieldErrors: ContactFieldErrors };

/**
 * Validates the visible fields with {@link contactSchema}.
 *
 * @param values - Raw field values (see {@link readContactValues}).
 * @returns The cleaned message, or the first error message for each invalid field.
 */
export function validateContact(values: ContactValues): ContactValidation {
  const result = contactSchema.safeParse(values);
  if (result.success) return { success: true, data: result.data };
  const fieldErrors: ContactFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && isContactField(field) && !fieldErrors[field]) {
      fieldErrors[field] = issue.message;
    }
  }
  return { success: false, fieldErrors };
}

/**
 * Type guard for {@link ContactField}.
 *
 * @param value - Any string, such as a zod issue path segment.
 */
function isContactField(value: string): value is ContactField {
  return (CONTACT_FIELDS as readonly string[]).includes(value);
}

/**
 * What the last submission did:
 * - `idle`: nothing submitted yet;
 * - `invalid`: some fields need fixing (see `fieldErrors`);
 * - `sent`: the message was handed to the mail provider;
 * - `not-configured`: mail delivery is not set up, so nothing was sent;
 * - `too-fast`: submitted sooner than a person could, so nothing was sent;
 * - `expired`: the form was open too long (its token expired), so nothing was sent;
 * - `invalid-token`: the form token was tampered with or unreadable, so nothing was sent;
 * - `rate-limited`: too many messages from this connection, or overall, so nothing was sent;
 * - `failed`: the mail provider refused or could not be reached.
 */
export type ContactStatus =
  | "idle"
  | "invalid"
  | "sent"
  | "not-configured"
  | "too-fast"
  | "expired"
  | "invalid-token"
  | "rate-limited"
  | "failed";

/** State returned by the contact server action and rendered by the form. */
export interface ContactFormState {
  status: ContactStatus;
  /** The message to show and announce. Empty for `idle`. */
  message: string;
  /** Inline errors per field (only for `invalid`). */
  fieldErrors: ContactFieldErrors;
  /** The values to show in the form: what was typed, or empty after a send. */
  values: ContactValues;
}

/** The form's state before anything is submitted. */
export const INITIAL_CONTACT_STATE: ContactFormState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  values: EMPTY_VALUES,
};

/** The visible message for each status. Errors say what happened and what to do next. */
export const STATUS_MESSAGES: Record<Exclude<ContactStatus, "idle">, string> = {
  invalid: "Some fields need a fix before the message can be sent.",
  sent: "Message sent. Thanks for getting in touch; I'll reply by email.",
  "not-configured":
    "Messages aren't set up yet, so nothing was sent. Use the other ways to get in touch on this page.",
  "too-fast":
    "That was quicker than expected, so nothing was sent. Wait a few seconds and send it again.",
  expired:
    "This form was open for a long time, so nothing was sent. It has been refreshed: send it again.",
  "invalid-token":
    "This form couldn't be verified, so nothing was sent. It has been refreshed: send it again.",
  "rate-limited":
    "Too many messages have been sent recently, so nothing was sent. Try again later, or use the other ways to get in touch on this page.",
  failed:
    "The message couldn't be sent. Try again in a few minutes, or use the other ways to get in touch on this page.",
};
