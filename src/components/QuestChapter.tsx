import type { ReactNode } from "react";
import { TechList } from "@/components/TechList";
import { CARD_INTERACTIVE, CARD_SURFACE } from "@/components/ui/Card";
import { cx } from "@/lib/cx";
import { isDatedExperience, questAnchorId, type PublicExperience } from "@/lib/experience";
import { formatMonth } from "@/lib/format";

/** Props for {@link QuestChapter}. */
export interface QuestChapterProps {
  /** A redacted entry: only {@link PublicExperience} may reach the markup. */
  entry: PublicExperience;
  /** Whether the role starts expanded (the main roles do). */
  defaultOpen?: boolean;
  /**
   * `main`: a full card (`h2`) with a node on the rune line. `earlier`: a compact card (`h3`)
   * with a small node, its one-line summary always visible in the header. Defaults to `main`.
   */
  variant?: "main" | "earlier";
  /** Links for technology tags that match a skill (`buildSkillLinks`). */
  skillLinks?: ReadonlyMap<string, string>;
}

/** Props for {@link QuestDates}. */
interface QuestDatesProps {
  startDate: string;
  endDate: string | null;
}

/**
 * A role's month range, e.g. `Nov 2022 – Jun 2026` (`Present` for an open role): small, muted
 * mono text with no accent or glow. The start and end are separate unbreakable runs, so a narrow
 * card can wrap between them while the text still reads as one range.
 */
function QuestDates({ startDate, endDate }: QuestDatesProps) {
  return (
    <span data-testid="quest-dates" className="font-mono text-xs leading-5 text-muted">
      <span className="whitespace-nowrap">{formatMonth(startDate)} –</span>{" "}
      <span className="whitespace-nowrap">{endDate ? formatMonth(endDate) : "Present"}</span>
    </span>
  );
}

/** The chevron marker of a disclosure: points right when closed, down when open. */
function ChapterMarker() {
  return (
    <svg
      aria-hidden="true"
      data-testid="chapter-marker"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 size-5 shrink-0 text-neon group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/**
 * One role in the Experience quest log: a list item with a stable anchor id (`quest-role-<id>`,
 * see {@link questAnchorId}) and a node on the rune line (filled and glowing for an ongoing role,
 * smaller for an earlier role).
 *
 * - The card is a native `<details>` disclosure (works without JavaScript, toggles with Enter or
 *   Space). Its `<summary>` holds the role as the heading, the company in the quest-log mono
 *   accent, a "Current" tag for an ongoing role and, only for entries published with `showDates`,
 *   the month range (top right from `sm`, directly under the company on phones: one element,
 *   moved with grid placement), then the muted company description. An earlier role's one-line
 *   summary also sits in the header, so it reads while collapsed.
 * - The body holds a main role's summary ("my main role there") as a muted paragraph, then,
 *   below a dashed rune line, the highlights and the technology tags (those that match a skill
 *   link to the About skill map). It is always in the DOM, so it is searchable while collapsed.
 * - An earlier role with nothing more to show (no highlights, no tags) is a plain card with no
 *   disclosure or chevron. Its list item takes programmatic focus (`tabIndex={-1}`), so a jump
 *   from the Class progression still lands somewhere.
 *
 * Opening plays a short fade-and-settle reveal and turns the chevron; both exist only under
 * `motion-safe:`.
 */
export function QuestChapter({
  entry,
  defaultOpen = false,
  variant = "main",
  skillLinks,
}: QuestChapterProps) {
  const main = variant === "main";
  const Heading = main ? "h2" : "h3";
  const dates = isDatedExperience(entry) ? entry : null;
  const hasDetails = entry.highlights.length > 0 || entry.tech.length > 0;
  const expandable = main || hasDetails;

  const header: ReactNode = (
    /* One column on phones (title, company, then the dates right under it); from sm a second
       column holds the dates top right, level with the title, and the company moves to row 2. */
    <div className="relative grid min-w-0 flex-1 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
      <Heading
        className={cx(
          "font-display font-semibold tracking-tight text-balance sm:col-start-1 sm:row-start-1",
          main ? "text-xl" : "text-base",
        )}
      >
        {entry.role}
      </Heading>
      <p
        data-testid="quest-company"
        className={cx(
          "font-mono text-glow sm:col-span-2 sm:row-start-2",
          main ? "mt-1 text-sm" : "text-xs",
        )}
      >
        {entry.company}
      </p>
      {(dates || entry.current) && (
        <p className="mt-1 flex flex-wrap items-center gap-2 sm:col-start-2 sm:row-start-1 sm:justify-end">
          {entry.current && (
            <span className="rounded-sm border border-neon/40 bg-accent-soft px-1.5 text-xs leading-5 text-glow">
              Current
            </span>
          )}
          {dates && <QuestDates startDate={dates.startDate} endDate={dates.endDate} />}
        </p>
      )}
      {entry.companyDescription && (
        <p data-testid="company-description" className="mt-1 text-sm text-muted sm:col-span-2">
          {entry.companyDescription}
        </p>
      )}
      {!main && entry.summary && (
        <p
          data-testid="quest-summary"
          className="mt-2 max-w-prose text-sm leading-relaxed text-muted sm:col-span-2"
        >
          {entry.summary}
        </p>
      )}
    </div>
  );

  return (
    <li
      id={questAnchorId(entry.id)}
      data-testid="quest-entry"
      data-variant={variant}
      tabIndex={expandable ? undefined : -1}
      className={cx(
        "relative scroll-mt-6 pl-10 outline-none sm:scroll-mt-24 sm:pl-12",
        main ? "mt-6 first:mt-0" : "mt-3",
      )}
    >
      <span
        aria-hidden="true"
        data-testid="chapter-node"
        className={cx(
          "absolute rotate-45 border border-neon",
          main ? "top-6 left-1.5 size-3 sm:top-7" : "top-5 left-2 size-2 border-neon/70",
          entry.current ? "bg-neon shadow-glow" : "bg-background",
          main && !entry.current && "shadow-glow-sm",
        )}
      />
      {expandable ? (
        <details
          open={defaultOpen}
          data-testid="quest-chapter"
          className={cx(CARD_SURFACE, CARD_INTERACTIVE, "group")}
        >
          <summary
            className={cx(
              "relative flex cursor-pointer list-none items-start gap-4 rounded-xl [&::-webkit-details-marker]:hidden",
              main ? "p-5 sm:p-6" : "px-5 py-4",
            )}
          >
            {header}
            <ChapterMarker />
          </summary>
          <div
            data-testid="chapter-body"
            className={cx(
              "motion-safe:group-open:animate-chapter-reveal",
              main ? "px-5 pb-6 sm:px-6" : "px-5 pb-5",
            )}
          >
            {main && entry.summary && (
              <p
                data-testid="quest-summary"
                className="-mt-1 max-w-prose leading-relaxed text-muted"
              >
                {entry.summary}
              </p>
            )}
            {hasDetails && (
              <div
                className={cx(
                  "space-y-5 border-t border-dashed border-line pt-5",
                  main && entry.summary && "mt-5",
                )}
              >
                {entry.highlights.length > 0 && (
                  <ul className="max-w-prose list-disc space-y-2 pl-5 leading-relaxed marker:text-neon/70">
                    {entry.highlights.map((highlight) => (
                      <li key={highlight}>{highlight}</li>
                    ))}
                  </ul>
                )}
                <TechList
                  items={entry.tech}
                  label={`Technologies used at ${entry.company}`}
                  links={skillLinks}
                />
              </div>
            )}
          </div>
        </details>
      ) : (
        <div data-testid="quest-card" className={cx(CARD_SURFACE, "flex px-5 py-4")}>
          {header}
        </div>
      )}
    </li>
  );
}
