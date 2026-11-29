import "server-only";
import type { ContactMailConfig } from "@/lib/config/server";
import { buildContactEmail } from "./email";
import { deriveTokenKey, verifyFormToken } from "./form-token";
import { GLOBAL_KEY, type ContactLimiters } from "./limiter";
import type { ContactEmailSender } from "./resend-sender";
import {
  EMPTY_VALUES,
  STATUS_MESSAGES,
  TOKEN_FIELD,
  readContactValues,
  validateContact,
  type ContactFormState,
  type ContactStatus,
  type ContactValues,
} from "./schema";
import { isHoneypotFilled } from "./spam";

/** Everything {@link submitContactMessage} needs from the outside world, injected for tests. */
export interface SubmitContactDeps {
  /** Mail settings from `getContactMailConfig`. */
  mail: ContactMailConfig;
  /** Creates the sender once mail is configured (Resend in production, a mock in tests). */
  createSender: (mail: Extract<ContactMailConfig, { configured: true }>) => ContactEmailSender;
  /** Per-IP (with and without a token) and global limiters for real send attempts. */
  limiters: ContactLimiters;
  /** Rate-limit key, the client IP (see `clientIpFrom`). */
  clientKey: string;
  /** Current time in ms since the epoch. */
  now: number;
  /** Where redacted notices go (`console` in production). */
  logger: Pick<Console, "warn" | "error">;
}

/**
 * Builds a form state for a status, keeping the visitor's text unless the message went out.
 *
 * @param status - What happened.
 * @param values - What the visitor typed.
 */
function stateFor(status: Exclude<ContactStatus, "idle">, values: ContactValues): ContactFormState {
  return {
    status,
    message: STATUS_MESSAGES[status],
    fieldErrors: {},
    values: status === "sent" ? EMPTY_VALUES : values,
  };
}

/**
 * Handles one contact form submission, in this order:
 *
 * 1. Honeypot filled: report `sent` (so the bot learns nothing) and send nothing.
 * 2. Validate with the shared schema: `invalid` with per-field errors.
 * 3. Mail not configured: log which variables are missing (names only, never values or visitor
 *    data) and report `not-configured`. It never claims the message was sent.
 * 4. Form token (signed render time, see `form-token.ts`):
 *    - present and valid: continue, under the normal per-IP limit;
 *    - forged or malformed: `invalid-token` (a real error; the form fetches a new token so the visitor can send again), logged by reason
 *      only; too young: `too-fast`; older than the maximum age: `expired`;
 *    - missing (JavaScript off): no timing check is possible, so continue under the stricter
 *      no-token per-IP limit.
 * 5. Rate limits: the per-IP one chosen above, then the global cap. `rate-limited` if either
 *    refuses.
 * 6. Send. `sent` on success; `failed` (with only the provider's error name logged) otherwise.
 *
 * @param formData - The submitted form.
 * @param deps - Config, sender factory, limiters, client key, clock and logger.
 * @returns The state the form renders next.
 */
export async function submitContactMessage(
  formData: FormData,
  deps: SubmitContactDeps,
): Promise<ContactFormState> {
  const values = readContactValues(formData);
  if (isHoneypotFilled(formData)) return stateFor("sent", values);

  const validation = validateContact(values);
  if (!validation.success) {
    return { ...stateFor("invalid", values), fieldErrors: validation.fieldErrors };
  }

  const { mail } = deps;
  if (!mail.configured) {
    deps.logger.warn(
      `[contact] Message not sent: contact mail is not configured (missing ${mail.missing.join(", ")}).`,
    );
    return stateFor("not-configured", values);
  }

  const token = formData.get(TOKEN_FIELD);
  const hasToken = typeof token === "string" && token.length > 0;
  if (hasToken) {
    const check = verifyFormToken(token, deriveTokenKey(mail.apiKey), deps.now);
    if (check === "invalid") {
      deps.logger.warn("[contact] Message not sent: the form token failed verification.");
      return stateFor("invalid-token", values);
    }
    if (check !== "valid") return stateFor(check, values);
  }

  const perIp = hasToken ? deps.limiters.perIp : deps.limiters.noToken;
  if (!perIp.consume(deps.clientKey, deps.now).allowed) return stateFor("rate-limited", values);
  if (!deps.limiters.global.consume(GLOBAL_KEY, deps.now).allowed) {
    deps.logger.warn("[contact] Message not sent: the global hourly send cap was reached.");
    return stateFor("rate-limited", values);
  }

  const result = await deps.createSender(mail)(buildContactEmail(validation.data));
  if (!result.ok) {
    deps.logger.error(`[contact] Message not sent: the mail provider failed (${result.reason}).`);
    return stateFor("failed", values);
  }
  return stateFor("sent", values);
}
