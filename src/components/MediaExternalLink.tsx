import { buttonClasses } from "@/components/ui/buttonStyles";

/** Props for {@link MediaExternalLink}. */
export interface MediaExternalLinkProps {
  /** Where the link goes: a provider's viewer or a local image file. */
  href: string;
  /** Visible link text. */
  children: string;
}

/**
 * A compact secondary button that opens `href` in a new tab, announced as such. A plain `<a>`
 * rather than `next/link`, because it leaves the app (a provider's viewer or a raw image file).
 */
export function MediaExternalLink({ href, children }: MediaExternalLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonClasses("secondary", "shrink-0 self-start", "sm")}
    >
      {children}
      <span aria-hidden="true">↗</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
