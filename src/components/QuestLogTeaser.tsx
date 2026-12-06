import { Label } from "@/components/ui/Label";
import type { PublicExperience } from "@/lib/experience";
import { toNameKey } from "@/lib/names";

/** Props for {@link QuestLogTeaser}. */
export interface QuestLogTeaserProps {
  /** Redacted entries (`toPublicExperience`), newest first; only role and company are shown. */
  entries: readonly Pick<PublicExperience, "id" | "role" | "company">[];
  /** How many entries to show, from the newest. */
  limit?: number;
}

/** Default number of roles in the teaser. */
export const QUEST_LOG_TEASER_LIMIT = 4;

/**
 * The distinct employers of the entries the teaser leaves out, in data order, skipping any
 * company already shown on the rail (compared with {@link toNameKey}).
 *
 * @param entries - All redacted entries, newest first.
 * @param limit - How many entries the rail shows.
 * @returns The other employers' names, trimmed.
 */
export function earlierEmployers(
  entries: readonly Pick<PublicExperience, "company">[],
  limit: number = QUEST_LOG_TEASER_LIMIT,
): string[] {
  const seen = new Set(entries.slice(0, limit).map((entry) => toNameKey(entry.company)));
  const others: string[] = [];
  for (const entry of entries.slice(limit)) {
    const key = toNameKey(entry.company);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    others.push(entry.company.trim());
  }
  return others;
}

/**
 * A short quest log for the Home "Experience" portal: the newest roles as a glowing rune rail
 * with one node per role, each showing the role and the employer, then "Earlier experience": the
 * remaining employers on one compact line, pushed to the bottom of the portal (`mt-auto`) so the
 * panel fills next to the taller Skills portal, under the same "Earlier experience" heading as the
 * Experience page. No dates, durations or counts of roles or years (docs/DESIGN.md "Content and
 * privacy"), and customers never appear: only the
 * `role` and `company` fields are read. Renders nothing when there is no entry.
 */
export function QuestLogTeaser({ entries, limit = QUEST_LOG_TEASER_LIMIT }: QuestLogTeaserProps) {
  const shown = entries.slice(0, limit);
  if (shown.length === 0) return null;
  const others = earlierEmployers(entries, limit);

  return (
    <>
      <ol
        aria-label="Latest roles"
        data-testid="quest-log-teaser"
        className="relative space-y-4 before:pointer-events-none before:absolute before:top-2 before:bottom-1 before:left-[5px] before:w-px before:bg-linear-to-b before:from-neon before:via-brand/60 before:to-transparent before:content-['']"
      >
        {shown.map((entry, index) => (
          <li key={entry.id} className="relative pl-6">
            <span
              aria-hidden="true"
              className={
                index === 0
                  ? "absolute top-1.5 left-0 size-[11px] rotate-45 border border-neon bg-neon shadow-glow-sm"
                  : "absolute top-1.5 left-0 size-[11px] rotate-45 border border-neon/70 bg-background"
              }
            />
            <p className="font-display leading-snug font-medium text-foreground">{entry.role}</p>
            <p className="mt-0.5 font-mono text-xs text-glow">{entry.company}</p>
          </li>
        ))}
      </ol>
      {others.length > 0 && (
        <div
          data-testid="earlier-experience"
          className="mt-auto border-t border-dashed border-line pt-4"
        >
          <Label as="h3">Earlier experience</Label>
          <ul className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-sm text-muted">
            {others.map((company, index) => (
              <li key={company} className="flex items-center gap-2">
                {company}
                {/* Trailing, so a wrapped line never starts with a separator. */}
                {index < others.length - 1 && (
                  <span aria-hidden="true" className="text-neon/60">
                    ·
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
