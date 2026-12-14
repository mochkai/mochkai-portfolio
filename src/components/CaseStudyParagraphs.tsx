import { cx } from "@/lib/cx";

/** Props for {@link CaseStudyParagraphs}. */
export interface CaseStudyParagraphsProps {
  /** Plain-text paragraphs, rendered in order as text (never parsed as HTML or Markdown). */
  paragraphs: readonly string[];
  className?: string;
}

/** Plain-text paragraphs as muted body text at a readable measure. */
export function CaseStudyParagraphs({ paragraphs, className }: CaseStudyParagraphsProps) {
  return (
    <div
      className={cx(
        "flex max-w-prose flex-col gap-4 leading-relaxed break-words text-muted",
        className,
      )}
    >
      {paragraphs.map((paragraph, index) => (
        // Static, ordered text: the position is a stable key.
        <p key={index}>{paragraph}</p>
      ))}
    </div>
  );
}
