import Link from "next/link";

/** Props for {@link SkillUsageLine}. */
export interface SkillUsageLineProps {
  /** How many items use the skill; the line links to `href` only when this is above 0. */
  count: number;
  /** The visible text, for example "Used in 2 projects" or "No companies yet". */
  label: string;
  /** Where the line links when `count > 0`, for example `/projects?tech=React`. */
  href: string;
  /** The skill name, added for screen readers so the card's links are told apart. */
  skillName: string;
}

/**
 * One usage line on the skill card ("Used in N projects", "Used in N companies"): a link to the
 * filtered page when something uses the skill, muted plain text otherwise.
 */
export function SkillUsageLine({ count, label, href, skillName }: SkillUsageLineProps) {
  return (
    <p className="text-sm">
      {count > 0 ? (
        <Link href={href} className="text-neon underline-offset-4 hover:underline">
          {label} <span className="sr-only">({skillName})</span>
        </Link>
      ) : (
        <span className="text-muted">{label}</span>
      )}
    </p>
  );
}
