import type { SkillMapLayoutKind } from "@/lib/skill-tree";
import { SkillMapLayoutIcon } from "./SkillMapLayoutIcon";
import { MAP_SQUARE_BUTTON } from "./SkillMapZoomControls";

/** Props for {@link SkillMapLayoutToggle}. */
export interface SkillMapLayoutToggleProps {
  /** The layout on screen now; the button offers the other one. */
  layout: SkillMapLayoutKind;
  onChange: (layout: SkillMapLayoutKind) => void;
}

/** What the button offers from each layout: the other layout and the action's name. */
const SWITCH: Record<SkillMapLayoutKind, { to: SkillMapLayoutKind; label: string }> = {
  constellation: { to: "tree", label: "Switch to world tree layout" },
  tree: { to: "constellation", label: "Switch to constellation layout" },
};

/**
 * The visitor's layout switch: one square 44 px icon button that shows the layout it switches
 * to (a World tree icon on the Constellation, a Constellation icon on the World tree). Its
 * accessible name and tooltip say the action, for example "Switch to world tree layout".
 */
export function SkillMapLayoutToggle({ layout, onChange }: SkillMapLayoutToggleProps) {
  const { to, label } = SWITCH[layout];
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-testid="skill-map-layout-toggle"
      data-target-layout={to}
      onClick={() => onChange(to)}
      className={MAP_SQUARE_BUTTON}
    >
      <SkillMapLayoutIcon layout={to} />
    </button>
  );
}
