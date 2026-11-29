import "server-only";
import { Resend } from "resend";
import type { ContactEmail } from "./email";

/** What a send attempt did. `reason` is a short provider error name, safe to log. */
export type SendResult = { ok: true; id: string } | { ok: false; reason: string };

/** Sends one contact email. Injected into the action so tests never reach a real provider. */
export type ContactEmailSender = (email: ContactEmail) => Promise<SendResult>;

/** Mail settings for {@link createResendSender}. Server-only values. */
export interface ResendSenderOptions {
  apiKey: string;
  /** The owner's inbox (`CONTACT_TO_EMAIL`). */
  to: string;
  /** A sender on a domain verified in Resend (`CONTACT_FROM_EMAIL`). */
  from: string;
}

/**
 * Creates a {@link ContactEmailSender} backed by the Resend API: a plain-text email (no HTML
 * part) from `from` to `to`, with `Reply-To` set to the visitor. Resend reports most failures
 * as an `error` value; a thrown error (network, timeout) is caught and reported the same way.
 *
 * @param options - API key, recipient and sender.
 */
export function createResendSender({ apiKey, to, from }: ResendSenderOptions): ContactEmailSender {
  const resend = new Resend(apiKey);
  return async (email) => {
    try {
      const { data, error } = await resend.emails.send({
        from,
        to,
        replyTo: email.replyTo,
        subject: email.subject,
        text: email.text,
      });
      if (error || !data) return { ok: false, reason: error?.name ?? "no_response" };
      return { ok: true, id: data.id };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.name : "unknown_error" };
    }
  };
}
