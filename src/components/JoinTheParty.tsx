import { ButtonLink } from "@/components/ui/ButtonLink";
import { Label } from "@/components/ui/Label";
import { cx } from "@/lib/cx";
import type { SocialLink } from "@/lib/schemas";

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
 * The direct ways to get in touch, floating on the page (no panel, #67) under a `Player 2 wanted`
 * HUD label:
 *
 * - `band` (Home): a fading rune line above it sets it apart from the quest board, then "Join the
 *   party", one line of copy, a primary "Send a message" CTA to
 *   `/contact` (its glow pulses while hovered or keyboard focused, under `motion-safe:` only)
 *   and the socials as secondary buttons (external, new tab).
 * - `page` (`/contact`): "Find me elsewhere" with the socials, all secondary because the
 *   form's "Send message" is that page's one primary action. Stacked, to fit the narrow column
 *   beside the form.
 *
 * There is deliberately no email address, `mailto:` link or copy button: contact goes only
 * through the `/contact` form, so no personal contact details are published (#37).
 *
 * A `<section>` labelled by its heading (`id="contact-direct"` or `id="contact-band"`).
 * Renders nothing when there is no social link, unless it is the band, which still links to
 * `/contact`.
 */
export function JoinTheParty({ socials, variant = "page", className }: JoinThePartyProps) {
  const band = variant === "band";
  if (!band && socials.length === 0) return null;
  const id = band ? CONTACT_BAND_ID : CONTACT_DIRECT_ID;
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      data-testid="join-the-party"
      className={cx("relative", className)}
    >
      {band && (
        <span
          aria-hidden="true"
          className="mb-10 block h-px bg-linear-to-r from-neon/45 via-line to-transparent shadow-glow-sm"
        />
      )}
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
            {band ? "Join the party" : "Find me elsewhere"}
          </h2>
          <p className="mt-2 max-w-prose text-muted">
            {band
              ? "Hiring or building something? Let's talk."
              : "Prefer another channel? I'm here too."}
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
        </div>
      </div>
    </section>
  );
}
