/** Props for {@link SkillMapZoomControls}. */
export interface SkillMapZoomControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
}

/**
 * Square 44 px map toolbar buttons in the secondary button style, with a large glyph or icon.
 * Written out rather than passed to `Button`, whose size classes would compete with a square
 * size and glyph.
 */
export const MAP_SQUARE_BUTTON =
  "grid size-11 place-items-center rounded-lg border border-neon/50 bg-background/85 " +
  "font-mono text-xl backdrop-blur-sm " +
  "leading-none text-glow hover:border-neon hover:bg-neon/10 hover:shadow-glow-sm " +
  "motion-safe:transition-[background-color,border-color,box-shadow] motion-safe:duration-150 " +
  "motion-safe:ease-out motion-safe:active:translate-y-px";

/**
 * The − and + zoom buttons. They float in the map's faded bottom edge on a translucent backdrop,
 * outside the pan surface, so pressing them never starts a drag. Like every zoom, a press
 * closes an open skill card and zooms.
 */
export function SkillMapZoomControls({ onZoomIn, onZoomOut }: SkillMapZoomControlsProps) {
  return (
    <>
      <button
        type="button"
        aria-label="Zoom out"
        title="Zoom out"
        onClick={onZoomOut}
        className={MAP_SQUARE_BUTTON}
      >
        <span aria-hidden="true">−</span>
      </button>
      <button
        type="button"
        aria-label="Zoom in"
        title="Zoom in"
        onClick={onZoomIn}
        className={MAP_SQUARE_BUTTON}
      >
        <span aria-hidden="true">+</span>
      </button>
    </>
  );
}
