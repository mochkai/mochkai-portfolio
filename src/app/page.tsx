import Image from "next/image";
import { AchievementList } from "@/components/AchievementList";
import { ChatPanel } from "@/components/ChatPanel";
import { Collectible } from "@/components/Collectible";
import { HomePortal } from "@/components/HomePortal";
import { JoinTheParty } from "@/components/JoinTheParty";
import { ParallaxLayer } from "@/components/ParallaxLayer";
import { ProjectList } from "@/components/ProjectList";
import { QuestLogTeaser } from "@/components/QuestLogTeaser";
import { RuneCircuit } from "@/components/RuneCircuit";
import { SkillConstellationPreview } from "@/components/SkillConstellationPreview";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { Label } from "@/components/ui/Label";
import { Tag } from "@/components/ui/Tag";
import { HERO_CIRCUIT_OPACITY } from "@/lib/arcane-field";
import { getRepository } from "@/lib/data";
import { toPublicExperience } from "@/lib/experience";
import { isSvgImage } from "@/lib/images";
import { toPublicProjects } from "@/lib/projects";
import { SKILLS_HREF, buildSkillPreview, skillPreviewSummary } from "@/lib/skill-preview";
import { buildSkillMap } from "@/lib/skill-tree";

/** The mochkai logo, which "boots up" in the hero. */
const LOGO_SRC = "/images/logo.svg";

/**
 * Home page as a game title screen that links every section of the site:
 *
 * 1. The hero: the logo powers on, a `Player 1` HUD label, the owner's name, title and bio, a
 *    glowing "Press Start" CTA to the projects and secondary CTAs, then "Achievements unlocked"
 *    (`profile.achievements`, key resume metrics).
 * 2. "Ask mochk.ai": the inline AI chat panel ({@link ChatPanel}), a left/right chat with the
 *    site's AI assistant, which only knows what is on the site. Its conversation is in memory
 *    only and shared with other chat surfaces.
 * 3. The "world map": one portal per section. Skills shows a live miniature of the real About
 *    skill map (same data and Constellation layout, decorative) and links to `/about#skills`;
 *    Experience is a quest-log teaser of the newest roles (role and employer only, no dates);
 *    Featured projects are the completed-quest cards with a link to the quest board.
 * 4. The compact "Join the party" contact band, linking to `/contact`.
 *
 * Projects and experience are redacted (`toPublicProjects`, `toPublicExperience`), so no dates
 * reach the page. A hidden rune shard sits beside the featured heading. Every animation is CSS
 * only, starts from a visible state and exists only under `motion-safe:`, so nothing runs under
 * reduced motion and the page reads fully without JavaScript. Every element id is prefixed or
 * unique site-wide, because Next keeps Home mounted (hidden) after client navigation.
 */
export default async function HomePage() {
  const repository = getRepository();
  const [profile, projects, featured, experience] = await Promise.all([
    repository.getProfile(),
    repository.getProjects(),
    repository.getProjects({ featured: true }),
    repository.getExperience(),
  ]);
  const preview = buildSkillPreview(buildSkillMap(profile.skillTree, projects).map);
  const roles = toPublicExperience(experience);

  return (
    <>
      <Card
        as="section"
        aria-labelledby="intro-heading"
        className="overflow-hidden bg-radial-[at_15%_0%] from-accent-soft to-surface to-60% px-5 py-8 sm:px-10 sm:py-12"
      >
        {/* Taller than the card by more than the parallax range, so no edge ever shows. */}
        <ParallaxLayer className="absolute -inset-y-6 right-0 w-full sm:w-2/3">
          <RuneCircuit opacity={HERO_CIRCUIT_OPACITY} className="size-full text-neon" />
        </ParallaxLayer>
        <div className="relative grid gap-8 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-10">
          <Image
            src={LOGO_SRC}
            alt=""
            width={224}
            height={224}
            unoptimized={isSvgImage(LOGO_SRC)}
            loading="eager"
            fetchPriority="high"
            data-testid="hero-logo"
            className="size-20 drop-shadow-glow motion-safe:animate-boot sm:order-last sm:size-40 lg:size-56"
          />
          <div className="min-w-0">
            <Label as="p" rune>
              Player 1 · {profile.title}
            </Label>
            <h1
              id="intro-heading"
              className="mt-4 font-display text-5xl leading-[1.05] font-bold tracking-tight break-words text-shadow-glow sm:text-6xl"
            >
              {profile.name}
            </h1>
            <p className="mt-3 text-xl text-foreground">{profile.title}</p>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">{profile.bio}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink
                href="/projects"
                aria-label="Press Start: view projects"
                data-testid="press-start"
                className="motion-safe:animate-cta-pulse motion-safe:hover:animate-none"
              >
                <span aria-hidden="true" className="text-xs text-glow">
                  ▶
                </span>
                Press Start
                <span className="font-mono text-xs font-normal text-glow">View projects</span>
              </ButtonLink>
              <ButtonLink href="/experience" variant="secondary">
                Read experience
              </ButtonLink>
              <ButtonLink href="/about" variant="ghost">
                About me
              </ButtonLink>
            </div>
          </div>
        </div>

        <AchievementList
          achievements={profile.achievements ?? []}
          headingId="home-achievements-heading"
          className="mt-10"
        />
      </Card>

      {/* mochk.ai: the owner's AI assistant, chatting about this site; composer always in view. */}
      <Card
        as="section"
        aria-labelledby="home-chat-heading"
        data-testid="home-chat"
        className="mt-10 scroll-mt-4 p-4 sm:scroll-mt-20 sm:p-6"
      >
        <ChatPanel idPrefix="home-chat" ownerName={profile.name} />
      </Card>

      {/* The world map: one portal per section of the site. */}
      <div className="mt-20 mb-6 flex items-center gap-4">
        <Label as="p" rune>
          World map
        </Label>
        <span
          aria-hidden="true"
          className="h-px flex-1 bg-linear-to-r from-neon/45 to-transparent shadow-glow-sm"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <HomePortal
          headingId="home-skills-heading"
          label="Skill map"
          title="Skills"
          href={SKILLS_HREF}
          cta="Explore the skill map"
          data-testid="skills-portal"
          className="lg:col-span-3"
          media={
            <div className="-mx-2 -mt-1 mb-4 h-56 rounded-lg bg-radial-[at_50%_50%] from-neon/10 to-transparent to-65% sm:h-80">
              <SkillConstellationPreview preview={preview} className="size-full" />
            </div>
          }
        >
          <p className="max-w-prose text-muted">
            {skillPreviewSummary(preview)}, each ranked Mastered, Proficient or Learning and linked
            to the quests that use it.
          </p>
          <ul aria-label="Skill branches" className="flex flex-wrap gap-2">
            {preview.branches.map((branch) => (
              <li key={branch.id}>
                <Tag>
                  {branch.name}
                  <span className="ml-2 text-muted">{branch.skillCount}</span>
                </Tag>
              </li>
            ))}
          </ul>
        </HomePortal>

        <HomePortal
          headingId="home-experience-heading"
          label="Quest log"
          title="Experience"
          href="/experience"
          cta="Open the quest log"
          data-testid="experience-portal"
          className="lg:col-span-2"
        >
          <p className="text-muted">Where I have worked and what I did there.</p>
          <QuestLogTeaser entries={roles} />
        </HomePortal>
      </div>

      <section aria-labelledby="featured-heading" data-testid="projects-portal" className="mt-14">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <Label as="p" rune>
              Quest board
            </Label>
            <div className="mt-2 flex items-center gap-1">
              <h2
                id="featured-heading"
                className="font-display text-2xl font-semibold tracking-tight"
              >
                Featured projects
              </h2>
              {/* Hidden rune shard 1 (src/lib/collectibles.ts). */}
              <Collectible id="title-screen" />
            </div>
          </div>
          <ButtonLink href="/projects" variant="secondary" size="sm">
            All {projects.length} quests
          </ButtonLink>
        </div>
        <ProjectList projects={toPublicProjects(featured)} headingLevel={3} />
      </section>

      <JoinTheParty socials={profile.socials} variant="band" className="mt-20" />
    </>
  );
}
