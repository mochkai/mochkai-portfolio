import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { Label } from "@/components/ui/Label";
import { cx } from "@/lib/cx";
import type { SocialLink } from "@/lib/schemas";
import { CopyEmailButton } from "./CopyEmailButton";

/** The `/contact` page panel's id. */
export const CONTACT_DIRECT_ID = "contact-direct";

/**
 * The Home band's id. It must differ from {@link CONTACT_DIRECT_ID}: Next keeps the Home page
 * mounted (hidden) after client navigation, so a shared id would be duplicated on `/contact`.
 */
export const CONTACT_BAND_ID = "contact-band";

/** Where the band's "Send a message" CTA goes. */
export const CONTACT_PATH = "/contact";

/** Props for {@link JoinTheParty}. */
export interface JoinThePartyProps {
  /** The owner's email (`profile.email`). Without it there is no mail button and no copy row. */
  email?: string;
  /** The owner's social links (`profile.socials`), shown as secondary buttons. */
  socials: readonly SocialLink[];
  /**
   * `page` (default) is the "Reach me directly" panel beside the form on `/contact`; `band` is
   * the "Join the party" CTA band at the bottom of the home page, whose primary action opens
   * `/contact`.
   */
  variant?: "page" | "band";
  /** Extra classes for the outer panel, such as a top margin. */
  className?: string;
}

/**
 * The direct ways to get in touch, in a glowing panel with a `Player 2 wanted` HUD label:
 *
 * - `band` (Home): "Join the party", one line of copy, a primary "Send a message" CTA to
 *   `/contact` (its glow pulses while hovered or keyboard focused, under `motion-safe:` only),
 *   an "Email me" `mailto:` link (only when `email` is set) and the socials as secondary
 *   buttons (external, new tab), then the address as selectable text with a
 *   {@link CopyEmailButton}.
 * - `page` (`/contact`): "Reach me directly", the same address row, "Email me" and socials, all
 *   secondary because the form's "Send message" is that page's one primary action. Stacked, to
 *   fit the narrow column beside the form.
 *
 * A `<section>` labelled by its heading (`id="contact-direct"` or `id="contact-band"`). The
 * address is shown in the same places as before #32 (the contact section and the Home band).
 * Renders nothing when there is no email and no social link, unless it is the band, which
 * still links to `/contact`.
 */
export function JoinTheParty({ email, socials, variant = "page", className }: JoinThePartyProps) {
  const band = variant === "band";
  if (!band && !email && socials.length === 0) return null;
  const id = band ? CONTACT_BAND_ID : CONTACT_DIRECT_ID;
  const headingId = `${id}-heading`;

  return (
    <Card
      as="section"
      id={id}
      aria-labelledby={headingId}
      data-testid="join-the-party"
      className={cx(
        "bg-radial-[at_85%_100%] from-accent-soft to-surface to-65%",
        band ? "px-5 py-7 sm:px-8" : "px-5 py-7 sm:px-7",
        className,
      )}
    >
      <div
        className={cx(
          "relative grid gap-6",
          band && "md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10",
        )}
      >
        <div className="min-w-0">
          <Label as="p" rune>
            Player 2 wanted
          </Label>
          <h2
            id={headingId}
            className={cx(
              "mt-3 font-display font-semibold tracking-tight text-shadow-glow",
              band ? "text-2xl sm:text-3xl" : "text-2xl",
            )}
          >
            {band ? "Join the party" : "Reach me directly"}
          </h2>
          <p className="mt-2 max-w-prose text-muted">
            {band
              ? "Hiring or building something? Let's talk."
              : "Prefer your own inbox? Email me or find me here."}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <ul
            aria-label="Ways to get in touch"
            className={cx("flex gap-3", band ? "flex-wrap" : "flex-col items-start")}
          >
            {band && (
              <li>
                <ButtonLink
                  href={CONTACT_PATH}
                  data-testid="contact-cta"
                  className="motion-safe:hover:animate-party-pulse motion-safe:focus-visible:animate-party-pulse"
                >
                  Send a message
                </ButtonLink>
              </li>
            )}
            {email && (
              <li>
                <ButtonLink
                  href={`mailto:${email}`}
                  data-testid="contact-email"
                  variant="secondary"
                >
                  Email me
                </ButtonLink>
              </li>
            )}
            {socials.map((social) => (
              <li key={social.url}>
                <ButtonLink
                  href={social.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="secondary"
                >
                  {social.label}
                  <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </ButtonLink>
              </li>
            ))}
          </ul>
          {email && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-mono text-sm break-all text-foreground select-all">{email}</p>
              <CopyEmailButton email={email} />
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
