import { HONEYPOT_FIELD } from "./schema";

/** Cheap spam checks for the contact form (#32). Pure, so they are easy to test. */

/**
 * True when the hidden honeypot field has any value. People never see the field (it is off
 * screen, out of the tab order and hidden from assistive technology), so only bots fill it.
 *
 * @param formData - The submitted form.
 */
export function isHoneypotFilled(formData: FormData): boolean {
  const value = formData.get(HONEYPOT_FIELD);
  return typeof value === "string" ? value.trim().length > 0 : value !== null;
}
