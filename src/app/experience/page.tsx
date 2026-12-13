import type { Metadata } from "next";
import { Suspense } from "react";
import { ClassProgression } from "@/components/ClassProgression";
import { Collectible } from "@/components/Collectible";
import { ExperienceFilter } from "@/components/ExperienceFilter";
import { KeyAchievements } from "@/components/KeyAchievements";
import { PageHeader } from "@/components/PageHeader";
import { QuestChapter } from "@/components/QuestChapter";
import { cx } from "@/lib/cx";
import { getRepository } from "@/lib/data";
import { groupQuestLog, toPublicExperience } from "@/lib/experience";
import { buildSkillLinks } from "@/lib/skill-links";
import { filterExperienceByTech, parseTechParam } from "@/lib/skills";

export const metadata: Metadata = {
  title: "Experience",
  description: "Where I have worked and what I did there.",
};

/** The id of the "Earlier experience" divider heading, unique site-wide. */
const EARLIER_HEADING_ID = "earlier-experience-heading";

/**
 * Work history as a quest log, with the Class progression track beside it.
 *
 * - "Key achievements" (`profile.achievements`, as on the resume) sits between the intro and the
 *   log; each links to the role it was earned at.
 * - The log is a glowing rune line, newest first. The featured roles are full cards, open by
 *   default; roles published with `showDates` show their month range in the card header. After
 *   them an "Earlier experience" divider, then every other role as a compact card, always
 *   visible and collapsed by default (expanding shows its bullets and tags). A hidden rune shard
 *   waits after the rail.
 * - Technology tags that match a skill on the About skill map link to it, opened on that skill.
 * - The Class progression (`nav`, sticky) lists every role title as a level-up and jumps to and
 *   opens the role. From `lg` it shares the content width as a right-hand column; from `3xl`
 *   (1760 px, the first width where the margin beside the 80 rem page fits its 13 rem plus a
 *   2 rem gap, with room to spare for a classic scrollbar) it moves out into the right margin,
 *   so the log keeps the full content width. Hidden below `lg`.
 *
 * `?tech=<name>` narrows the log to the roles that list that technology (the About skill card's
 * "Used in N companies" link); see {@link renderQuestLog}. `searchParams` is read inside a
 * Suspense boundary, so the header stays in the static shell (Cache Components) and only the log
 * renders at request time.
 *
 * Only redacted entries ({@link toPublicExperience}) are rendered, so dates of roles without
 * `showDates` never reach the HTML or the RSC payload.
 */
export default function ExperiencePage({ searchParams }: PageProps<"/experience">) {
  return (
    <>
      <PageHeader title="Experience" label="Quest log">
        <p>Where I have worked and what I did there, most recent first.</p>
      </PageHeader>
      <Suspense
        fallback={
          <p role="status" className="text-muted">
            Loading quest log…
          </p>
        }
      >
        {renderQuestLog(searchParams)}
      </Suspense>
    </>
  );
}

/**
 * The quest log for the current URL: every published role, or with `?tech=<name>` only the
 * roles whose `tech` lists that name (case-insensitive, trimmed; the same rule as
 * `/projects?tech=`), under an {@link ExperienceFilter} bar.
 *
 * While a filter is active, Key achievements are hidden (they summarise the whole career, and
 * would link to roles that may be filtered out), the Class progression lists only the matching
 * roles, and the matching roles keep their own group: featured ones as open main cards, the
 * rest under "Earlier experience" (the divider only shows when an earlier role matches). An
 * empty or unknown value shows the filter bar's empty state and no log.
 *
 * @param searchParams - The page's `searchParams` promise (request-time data).
 * @returns The log to render inside the page's Suspense boundary.
 */
async function renderQuestLog(searchParams: PageProps<"/experience">["searchParams"]) {
  const repository = getRepository();
  const [{ tech }, entries, profile] = await Promise.all([
    searchParams,
    repository.getExperience(),
    repository.getProfile(),
  ]);
  const filter = parseTechParam(tech);
  const experience = toPublicExperience(entries);
  const shown = filter === null ? experience : filterExperienceByTech(experience, filter);
  const { main, others } = groupQuestLog(shown);
  const skillLinks = buildSkillLinks(profile.skillTree);
  // The track follows the page: the main roles first, then the earlier ones.
  const steps = [...main, ...others].map(({ id, role, current }) => ({ id, role, current }));
  // Achievements link only to roles that are on this page.
  const companies = new Map(experience.map((entry) => [entry.id, entry.company.trim()]));

  if (experience.length === 0) {
    return <p className="text-muted">No experience entries published yet.</p>;
  }

  return (
    <>
      {filter === null ? (
        <KeyAchievements
          achievements={profile.achievements ?? []}
          companies={companies}
          headingId="key-achievements-heading"
        />
      ) : (
        <ExperienceFilter matches={shown} tech={filter} />
      )}
      {shown.length > 0 && (
        <>
          {/* From 3xl the sidebar's track is 0 px wide and the sidebar overflows it into the
              page margin, so the log takes the whole content width. */}
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_13rem] lg:items-start 3xl:grid-cols-[minmax(0,1fr)_0px] 3xl:gap-0">
            {/* First in the DOM, so keyboard users meet the jump list before the long log. */}
            <ClassProgression
              steps={steps}
              className="hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:block 3xl:ml-8 3xl:w-52"
            />
            <div className="min-w-0 lg:col-start-1 lg:row-start-1">
              {/* The rune line is the wrapper's decorative ::before: one glowing rail behind
                  both lists (main roles, then earlier roles under their heading), fading out
                  after the last stop. Roles are looked up for jumps inside [data-quest-log]. */}
              <div
                data-testid="quest-log"
                data-quest-log=""
                className="relative before:pointer-events-none before:absolute before:top-2 before:bottom-0 before:left-[11px] before:w-0.5 before:rounded-full before:bg-linear-to-b before:from-neon before:via-brand/70 before:to-transparent before:shadow-glow-sm before:content-['']"
              >
                {/* A filter may match earlier roles only; then there is no main list. */}
                {main.length > 0 && (
                  <ol data-testid="main-roles" aria-label="Main roles">
                    {main.map((entry) => (
                      <QuestChapter
                        key={entry.id}
                        entry={entry}
                        defaultOpen
                        skillLinks={skillLinks}
                      />
                    ))}
                  </ol>
                )}
                {others.length > 0 && (
                  <>
                    <div
                      data-testid="earlier-divider"
                      className={cx(
                        "relative flex items-center gap-3 pl-10 sm:pl-12",
                        main.length > 0 && "mt-10",
                      )}
                    >
                      <h2
                        id={EARLIER_HEADING_ID}
                        className="font-display text-sm font-semibold whitespace-nowrap text-muted"
                      >
                        Earlier experience
                      </h2>
                      <span aria-hidden="true" className="h-px flex-1 bg-line" />
                    </div>
                    <ol data-testid="earlier-roles" aria-labelledby={EARLIER_HEADING_ID}>
                      {others.map((entry) => (
                        <QuestChapter
                          key={entry.id}
                          entry={entry}
                          variant="earlier"
                          skillLinks={skillLinks}
                        />
                      ))}
                    </ol>
                  </>
                )}
              </div>
              {/* Hidden rune shard 4, at the end of the rail: its 44 px target is centred on the
                rail line (11 px + 1 px), so it hangs 10 px into main's 16 px side padding. */}
              <div className="mt-4 -ml-2.5 flex">
                <Collectible id="quest-log-end" />
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
