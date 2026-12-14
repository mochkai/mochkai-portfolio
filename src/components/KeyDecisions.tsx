import type { KeyDecision } from "@/lib/schemas";

/** Props for {@link KeyDecisions}. */
export interface KeyDecisionsProps {
  /** The trade-offs, in order. */
  decisions: readonly KeyDecision[];
}

/**
 * A project's key decisions: each trade-off is a list item with its title as an `<h3>` and the
 * explanation below, marked by a left rune line (the same device as the achievements). Not
 * numbered: the decisions are not a sequence.
 */
export function KeyDecisions({ decisions }: KeyDecisionsProps) {
  return (
    <ul className="flex flex-col gap-6">
      {decisions.map((decision, index) => (
        <li
          key={index}
          data-testid="key-decision"
          className="max-w-prose min-w-0 border-l-2 border-neon/40 pl-5 break-words"
        >
          <h3 className="font-display text-lg leading-snug font-semibold text-foreground">
            {decision.title}
          </h3>
          <p className="mt-2 leading-relaxed text-muted">{decision.explanation}</p>
        </li>
      ))}
    </ul>
  );
}
