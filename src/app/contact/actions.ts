"use server";

import { headers } from "next/headers";
import { getContactMailConfig, getServerConfig } from "@/lib/config/server";
import { contactLimiters } from "@/lib/contact/limiter";
import { clientIpFrom } from "@/lib/contact/rate-limit";
import { deriveTokenKey, signFormToken } from "@/lib/contact/form-token";
import { createResendSender } from "@/lib/contact/resend-sender";
import type { ContactFormState } from "@/lib/contact/schema";
import { submitContactMessage } from "@/lib/contact/submit";

/**
 * Server action behind the `/contact` form (used with `useActionState`, and as a plain form
 * post without JavaScript). Reads the mail settings and client IP on the server, then hands
 * off to {@link submitContactMessage}. The recipient address never leaves the server.
 *
 * @param _previous - The previous form state (unused; every submission is handled afresh).
 * @param formData - The submitted form.
 * @returns The next form state.
 */
export async function sendContactMessage(
  _previous: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const config = getServerConfig();
  return submitContactMessage(formData, {
    mail: getContactMailConfig(config),
    createSender: createResendSender,
    limiters: contactLimiters,
    clientKey: clientIpFrom(await headers(), config.CONTACT_TRUSTED_PROXY_HOPS),
    now: Date.now(),
    logger: console,
  });
}

/**
 * Issues a signed form token (the current time plus its HMAC, see `form-token.ts`) for the
 * time-to-submit check. The form calls it once after hydration, so the token marks when the
 * visitor could first use the form. Without JavaScript it is never called and the server
 * treats the post as a no-JavaScript one (stricter rate limit, no timing check).
 *
 * The page itself stays fully static on purpose: in Next 16.4, a no-JavaScript action post to
 * a partially prerendered route answers with only the dynamic part (a blank document), so a
 * token streamed into the page would break the form without JavaScript.
 *
 * @returns The token, or `null` when mail is not configured (there is no signing key, and the
 * form cannot send anyway).
 */
export async function issueContactFormToken(): Promise<string | null> {
  const mail = getContactMailConfig(getServerConfig());
  if (!mail.configured) return null;
  return signFormToken(Date.now(), deriveTokenKey(mail.apiKey));
}
