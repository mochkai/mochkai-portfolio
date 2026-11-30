import type { SkillMapLayoutKind } from "@/lib/skill-tree";

/** Props for {@link SkillMapLayoutIcon}. */
export interface SkillMapLayoutIconProps {
  /** The layout the icon pictures. */
  layout: SkillMapLayoutKind;
}

/** Shared line style for both icons (a 24-unit box, round strokes, like the Lucide icons). */
const ICON_PROPS = {
  "aria-hidden": true,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  className: "size-5",
} as const;

/**
 * A small decorative picture of a skill map layout: the World tree is a root node at the bottom
 * branching up over two levels, as the layout grows; the Constellation is scattered stars joined by thin lines.
 */
export function SkillMapLayoutIcon({ layout }: SkillMapLayoutIconProps) {
  if (layout === "tree") {
    return (
      <svg {...ICON_PROPS} data-icon="tree">
        <path d="M12 18v-3M12 15 6.5 11M12 15l5.5-4M6.5 11 4 5.5M6.5 11 9 5.5M17.5 11V5.5" />
        <g fill="currentColor" stroke="none">
          <circle cx="12" cy="19.5" r="2.25" />
          <circle cx="6.5" cy="11" r="1.75" />
          <circle cx="17.5" cy="11" r="1.75" />
          <circle cx="4" cy="4.5" r="1.5" />
          <circle cx="9" cy="4.5" r="1.5" />
          <circle cx="17.5" cy="4.5" r="1.5" />
        </g>
      </svg>
    );
  }
  return (
    <svg {...ICON_PROPS} data-icon="constellation">
      <path d="M4 17 9 9.5l6 3L20 5M15 12.5 13.5 20" strokeWidth={1.25} />
      <g fill="currentColor" stroke="none">
        <circle cx="4" cy="17" r="1.75" />
        <circle cx="9" cy="9.5" r="2.25" />
        <circle cx="15" cy="12.5" r="1.75" />
        <circle cx="20" cy="5" r="1.5" />
        <circle cx="13.5" cy="20" r="1.5" />
      </g>
    </svg>
  );
}
