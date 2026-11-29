import { CONTACT_REASONS, type ContactMessage } from "./schema";

/** The email the owner receives for one contact message. Plain text only, never HTML. */
export interface ContactEmail {
  subject: string;
  /** Plain-text body. Every visitor value is inserted as text; nothing is interpreted. */
  text: string;
  /** The visitor's address, so replying goes straight to them. */
  replyTo: string;
}

/**
 * Builds the owner's email from a validated message: subject `Portfolio contact: <name>`, a
 * plain-text body and `Reply-To` set to the visitor. The schema has already removed control
 * characters and newlines from the name and email, so they cannot break the subject or headers.
 *
 * @param message - A message that passed `contactSchema`.
 */
export function buildContactEmail(message: ContactMessage): ContactEmail {
  const reason = CONTACT_REASONS.find((entry) => entry.value === message.reason)?.label;
  const text = [
    "New message from the portfolio contact form.",
    "",
    `Name: ${message.name}`,
    `Email: ${message.email}`,
    `Reason: ${reason ?? "Not given"}`,
    "",
    "Message:",
    message.message,
    "",
  ].join("\n");
  return { subject: `Portfolio contact: ${message.name}`, text, replyTo: message.email };
}
