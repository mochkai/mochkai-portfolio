/** A small, neutral "boxes and connectors" pictogram for the facade. Decorative. */
export function DiagramGlyph() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 32"
      className="h-10 w-auto text-media-ink-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="1" y="1" width="14" height="10" rx="2" />
      <rect x="33" y="1" width="14" height="10" rx="2" />
      <rect x="17" y="21" width="14" height="10" rx="2" />
      <path d="M15 6h18M8 11v5h16v5M40 11v5H24" />
    </svg>
  );
}
