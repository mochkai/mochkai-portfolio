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
 * A small decorative picture of a skill map layout: the World tree is a start node at the top
 * branching down over two levels, as in the layout; the Constellation is scattered stars joined by
 * thin lines.
 */
export function SkillMapLayoutIcon({ layout }: SkillMapLayoutIconProps) {
  if (layout === "tree") {
    return (
      <svg {...ICON_PROPS} data-icon="tree">
        <path d="M12 6v3M12 9 6.5 13M12 9l5.5 4M6.5 13 4 18.5M6.5 13 9 18.5M17.5 13v5.5" />
        <g fill="currentColor" stroke="none">
          <circle cx="12" cy="4.5" r="2.25" />
          <circle cx="6.5" cy="13" r="1.75" />
          <circle cx="17.5" cy="13" r="1.75" />
          <circle cx="4" cy="19.5" r="1.5" />
          <circle cx="9" cy="19.5" r="1.5" />
          <circle cx="17.5" cy="19.5" r="1.5" />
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
