import Link from "next/link";
import { toNameKey } from "@/lib/names";
import type { PublicExperience } from "@/lib/experience";

/** Props for {@link ExperienceFilter}. */
export interface ExperienceFilterProps {
  /** The roles that match the filter (already redacted and filtered); may be empty. */
  matches: readonly Pick<PublicExperience, "tech">[];
  /** The `?tech=` value as given in the URL (may be empty or unknown). */
  tech: string;
}

/**
 * The filter bar of `/experience?tech=<name>`, mirroring the quest board's `QuestFilter`: a
 * heading ("Roles using React", or "No matching roles"), a "Show all roles" link back to
 * `/experience` and, when nothing matches, an empty-state line. The heading uses the technology
 * as written in the experience data, never the raw query value, so arbitrary URL text is never
 * echoed into the page. The matching roles themselves are rendered by the page, in the quest log
 * below this bar.
 */
export function ExperienceFilter({ matches, tech }: ExperienceFilterProps) {
  const key = toNameKey(tech);
  // The spelling from the content data, e.g. "Next.js" for `?tech=next.JS`.
  const name = matches[0]?.tech.find((item) => toNameKey(item) === key);

  return (
    <section aria-labelledby="experience-filter-heading" data-testid="experience-filter">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-y border-dashed border-line py-4">
        <h2
          id="experience-filter-heading"
          className="font-display text-xl font-semibold tracking-tight break-words"
        >
          {name ? `Roles using ${name}` : "No matching roles"}
        </h2>
        <Link href="/experience" className="text-sm text-accent underline-offset-4 hover:underline">
          Show all roles
        </Link>
      </div>
      {matches.length === 0 && <p className="text-muted">No roles use that technology yet.</p>}
    </section>
  );
}
