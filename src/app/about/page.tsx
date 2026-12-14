import type { Metadata } from "next";
import Image from "next/image";
import { Collectible } from "@/components/Collectible";
import { PageHeader } from "@/components/PageHeader";
import { SkillTree } from "@/components/SkillTree";
import { Card } from "@/components/ui/Card";
import { StatGrid } from "@/components/ui/StatGrid";
import { StatTile } from "@/components/ui/StatTile";
import { getRepository } from "@/lib/data";
import { toPublicExperience } from "@/lib/experience";
import { isSvgImage } from "@/lib/images";
import { SKILLS_ANCHOR } from "@/lib/skill-preview";
import { buildSkillMap } from "@/lib/skill-tree";
import { getAboutStats, getCharacterClass } from "@/lib/stats";

export const metadata: Metadata = {
  title: "About",
  description: "Background and skills.",
};

/** `sm`+ column spans in the 6-column stat grid, by how many count tiles share the row. */
const COUNT_SPANS: Readonly<Record<number, string>> = {
  1: "sm:col-span-6",
  2: "sm:col-span-3",
  3: "sm:col-span-2",
};

/** Two text tiles: side by side where the panel is wide, full width in the narrow lg column. */
const TEXT_PAIR_SPAN = "col-span-full sm:col-span-3 lg:col-span-full xl:col-span-3";

/** Shared style for the section headings in the main column. */
const SECTION_HEADING = "mb-5 font-display text-2xl font-semibold tracking-tight";

/**
 * The About page as a character sheet. Two equal columns from 1024 px (#67), stacked below:
 *
 * - The identity panel (portrait, name, title and the character stats from `getAboutStats`:
 *   Quests completed, Skills unlocked, Guilds joined, Class and Currently learning). The count
 *   tiles share one row from 640 px; the two text tiles (Class, Currently learning) sit side by
 *   side where the panel is wide (640 to 1023 px, and from 1280 px), full width otherwise. The
 *   class appears once, as its large tile.
 * - Beside it: "Backstory", the paragraphs of `profile.about` (or the bio when it is unset), at
 *   a readable line length.
 * - Full width below, the last section on the page (`id="skills"`, the anchor the Home Skills
 *   portal and the command palette link to): the RPG skill map (`profile.skillTree`, both
 *   layouts computed on the server by `buildSkillMap`), a frameless, pannable map of round skill
 *   nodes around a start node that bleeds to the full viewport width. Each skill shows its
 *   owner-set rank and, in the card a click opens, how many projects use it (linking to
 *   `/projects?tech=<name>`) and how many companies (linking to `/experience?tech=<name>`).
 *
 * Every value comes from the content data. Nothing is date-derived: no years, no ages, no
 * percentages (docs/DESIGN.md "Content and privacy").
 */
export default async function AboutPage() {
  const repository = getRepository();
  const [profile, projects, experience] = await Promise.all([
    repository.getProfile(),
    repository.getProjects(),
    repository.getExperience(),
  ]);
  // The long About text, one paragraph per entry; the short Home intro when it is unset (#84).
  const backstory = profile.about?.length ? profile.about : [profile.bio];
  const stats = getAboutStats({ profile, projects, experience });
  // Company counts read only the published (redacted) entries.
  const skillMap = buildSkillMap(profile.skillTree, projects, toPublicExperience(experience));
  // Count tiles share one row of the 6-column grid from `sm`; two text tiles share the next row
  // where the panel is wide enough, otherwise each takes the full width.
  const countSpan =
    COUNT_SPANS[stats.filter((stat) => stat.kind === "count").length] ?? "sm:col-span-2";
  const textSpan =
    stats.filter((stat) => stat.kind === "text").length === 2 ? TEXT_PAIR_SPAN : "col-span-full";

  return (
    <>
      <PageHeader title="About" label="Character sheet" />

      <div className="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-12">
        <div className="flex min-w-0 flex-col gap-6">
          <Card
            as="section"
            aria-labelledby="identity-heading"
            data-testid="identity-panel"
            className="bg-radial-[at_20%_0%] from-accent-soft to-surface to-70% px-5 py-6 sm:px-6"
          >
            <div className="relative flex items-center gap-4">
              <Image
                src={profile.avatar}
                alt={`Portrait of ${profile.name}`}
                width={96}
                height={96}
                unoptimized={isSvgImage(profile.avatar)}
                className="size-20 shrink-0 rounded-lg border border-neon/40 bg-background object-cover shadow-glow-sm sm:size-24"
              />
              <div className="min-w-0 flex-1">
                <h2
                  id="identity-heading"
                  className="font-display text-2xl leading-tight font-semibold tracking-tight break-words sm:text-3xl"
                >
                  {profile.name}
                </h2>
                <p className="mt-1 text-muted">{profile.title}</p>
              </div>
              {/* Hidden rune shard 5 (src/lib/collectibles.ts). */}
              <Collectible id="character-sheet" className="-mt-3 -mr-2 self-start" />
            </div>
            <StatGrid
              label="Character stats"
              className="relative mt-6 max-sm:grid-cols-2 sm:grid-cols-6"
            >
              {stats.map((stat) => (
                <StatTile
                  key={stat.id}
                  label={stat.label}
                  className={stat.kind === "text" ? textSpan : countSpan}
                  value={
                    stat.kind === "text" ? (
                      <span className="block text-xl leading-snug">{stat.value}</span>
                    ) : (
                      <span className="tabular-nums">{stat.value}</span>
                    )
                  }
                />
              ))}
            </StatGrid>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-14">
          <section aria-labelledby="backstory-heading">
            <h2 id="backstory-heading" className={SECTION_HEADING}>
              Backstory
            </h2>
            <div className="flex max-w-prose flex-col gap-5 text-lg leading-relaxed text-muted">
              {backstory.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* `#skills` is the stable anchor the Home Skills portal and the palette link to
          (SKILLS_HREF); the scroll margin clears the sticky header from `sm` up. */}
      <section
        id={SKILLS_ANCHOR}
        aria-labelledby="skills-heading"
        className="mt-14 scroll-mt-6 sm:scroll-mt-24"
      >
        <h2 id="skills-heading" className={SECTION_HEADING}>
          Skills
        </h2>
        {/* The map bleeds to the full viewport width (the body clips the scrollbar's few px). */}
        <div className="mx-[calc(50%-50vw)]">
          <SkillTree
            data={skillMap}
            startTitle={profile.name}
            startSubtitle={getCharacterClass(profile)}
          />
        </div>
      </section>
    </>
  );
}
