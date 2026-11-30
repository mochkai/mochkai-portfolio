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
 * 1024 px). A `<section>` named by its heading with a plain list inside. Renders nothing when
 * there is no achievement.
 */
export function AchievementList({ achievements, headingId, className }: AchievementListProps) {
  if (achievements.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className={cx("relative", className)}>
      <Label as="h2" id={headingId} rune>
        Achievements unlocked
      </Label>
      <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {achievements.map((achievement, index) => (
          <li
            key={`${index}-${achievement.label}`}
            data-testid="achievement"
            className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-line bg-background/60 px-3 py-3 sm:px-4"
          >
            <p className="font-display text-2xl font-bold break-words text-glow tabular-nums text-shadow-glow-sm sm:text-3xl">
              {achievement.value}
            </p>
            <p className="text-sm leading-snug text-muted">{achievement.label}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
