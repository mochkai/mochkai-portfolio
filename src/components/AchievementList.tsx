import { Label } from "@/components/ui/Label";
import { cx } from "@/lib/cx";
import type { Achievement } from "@/lib/schemas";

/** Props for {@link AchievementList}. */
export interface AchievementListProps {
  /** `profile.achievements`: key resume metrics, never invented. */
  achievements: readonly Achievement[];
  /** Id of the block's heading; must be unique site-wide. */
  headingId: string;
  className?: string;
}

/**
 * "Achievements unlocked" on the Home title screen: a HUD heading over a grid of key resume
 * metrics, each a large glowing value with what it measured underneath (2 columns, 4 from
 * 1024 px). The metrics float on the page with no tile boxes: a short glowing rune line on the
 * left of each groups its value and caption. A `<section>` named by its heading with a plain list
 * inside. Renders nothing when there is no achievement.
 */
export function AchievementList({ achievements, headingId, className }: AchievementListProps) {
  if (achievements.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className={cx("relative", className)}>
      <Label as="h2" id={headingId} rune>
        Achievements unlocked
      </Label>
      <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
        {achievements.map((achievement, index) => (
          <li
            key={`${index}-${achievement.label}`}
            data-testid="achievement"
            className="flex min-w-0 flex-col gap-2 border-l-2 border-neon/45 pl-4"
          >
            <p className="font-display text-3xl font-bold break-words text-glow tabular-nums text-shadow-glow-sm sm:text-4xl">
              {achievement.value}
            </p>
            <p className="max-w-[28ch] text-sm leading-snug text-muted sm:text-base">
              {achievement.label}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
