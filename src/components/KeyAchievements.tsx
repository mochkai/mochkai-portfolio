import { QuestLink } from "@/components/QuestLink";
import { Card } from "@/components/ui/Card";
import { Label } from "@/components/ui/Label";
import type { Achievement } from "@/lib/schemas";

/** Props for {@link KeyAchievements}. */
export interface KeyAchievementsProps {
  /** `profile.achievements`: key resume metrics, never invented. */
  achievements: readonly Achievement[];
  /** Company name by experience id, for the published roles only. */
  companies: ReadonlyMap<string, string>;
  /** Id of the section heading; must be unique site-wide. */
  headingId: string;
}

/**
 * The Experience page's "Key achievements", like the resume's: one panel between the page intro
 * and the quest log listing `profile.achievements` (the same metrics as Home's tiles) as
 * unlocked achievements. Each row has an unlocked rune badge, the glowing value beside what it
 * measured and, when its `experienceId` names a published role, an "Earned at <company>" link
 * that opens and scrolls to that role ({@link QuestLink}). One column on phones, two from `sm`.
 * Renders nothing without achievements.
 */
export function KeyAchievements({ achievements, companies, headingId }: KeyAchievementsProps) {
  if (achievements.length === 0) return null;
  // The panel glows on hover and focus only when it holds a link (docs/DESIGN.md "Base primitives").
  const linked = achievements.some(
    (achievement) =>
      achievement.experienceId !== undefined && companies.has(achievement.experienceId),
  );

  return (
    <Card
      as="section"
      interactive={linked}
      aria-labelledby={headingId}
      data-testid="key-achievements"
      className="mb-10 px-5 py-6 sm:px-6"
    >
      <Label as="h2" id={headingId} rune className="relative">
        Key achievements
      </Label>
      <ul className="relative mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {achievements.map((achievement, index) => {
          const company =
            achievement.experienceId === undefined
              ? undefined
              : companies.get(achievement.experienceId);
          return (
            <li
              key={`${index}-${achievement.label}`}
              data-testid="key-achievement"
              className="flex min-w-0 gap-4"
            >
              {/* An unlocked rune: a lit diamond with a check, decorative. */}
              <span
                aria-hidden="true"
                className="mt-1 grid size-7 shrink-0 place-items-center rounded-md border border-neon/50 bg-accent-soft shadow-glow-sm"
              >
                <svg
                  viewBox="0 0 16 16"
                  className="size-4 text-glow"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="leading-snug">
                  <span className="mr-2 font-display text-xl font-bold text-glow tabular-nums text-shadow-glow-sm">
                    {achievement.value}
                  </span>
                  <span className="text-muted">{achievement.label}</span>
                </p>
                {achievement.experienceId !== undefined && company !== undefined && (
                  <QuestLink
                    roleId={achievement.experienceId}
                    data-testid="achievement-source"
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm text-neon hover:text-glow motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out"
                  >
                    Earned at {company}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="size-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M8 3v10M4 9l4 4 4-4" />
                    </svg>
                  </QuestLink>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
