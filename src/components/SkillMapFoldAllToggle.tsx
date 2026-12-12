import type { Ref } from "react";
import { MAP_SQUARE_BUTTON } from "./SkillMapZoomControls";

/** Props for {@link SkillMapFoldAllToggle}. */
export interface SkillMapFoldAllToggleProps {
  /** Every branch is collapsed: the button offers to expand them. */
  allCollapsed: boolean;
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Collapses every branch of the map into its hub, or expands them all: one square 44 px icon
 * button beside the layout switch. Like the switch, its icon, accessible name and tooltip say
 * what a press will do: "Collapse all" while any branch is open, else "Expand all".
 *
 * The icons are drawn after Lucide's ChevronsDownUp and ChevronsUpDown (https://lucide.dev, ISC
 * License), in the same line style as the other toolbar icons.
 */
export function SkillMapFoldAllToggle({ allCollapsed, onToggle, ref }: SkillMapFoldAllToggleProps) {
  const label = allCollapsed ? "Expand all" : "Collapse all";
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      data-testid="skill-map-fold-all"
      onClick={onToggle}
      className={MAP_SQUARE_BUTTON}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-5"
        data-icon={allCollapsed ? "expand-all" : "collapse-all"}
      >
        <path d={allCollapsed ? "m7 15 5 5 5-5M7 9l5-5 5 5" : "m7 20 5-5 5 5M7 4l5 5 5-5"} />
      </svg>
    </button>
  );
}
