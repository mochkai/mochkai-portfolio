/** Props for {@link SkillDetailsHeading}. */
export interface SkillDetailsHeadingProps {
  /** Id of the `h3`, which names the card's dialog. */
  id: string;
  /** Small HUD label above the name: the branch, "Branch" or "Start node". */
  label: string;
  name: string;
}

/**
 * The skill card's heading block, centred under the node that sits on the card's top edge as
 * its emblem (so the card draws no icon of its own): a mono HUD label and the name as an `h3`.
 */
export function SkillDetailsHeading({ id, label, name }: SkillDetailsHeadingProps) {
  return (
    // Padding on both sides keeps a long name clear of the card's Close button and centred.
    <div className="min-w-0 px-10 text-center">
      <p className="font-mono text-xs tracking-[0.2em] text-neon uppercase">{label}</p>
      <h3
        id={id}
        className="font-display text-xl leading-tight font-semibold break-words text-foreground"
      >
        {name}
      </h3>
    </div>
  );
}
