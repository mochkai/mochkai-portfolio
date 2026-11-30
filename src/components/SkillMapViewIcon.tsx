/** Props for {@link SkillMapViewIcon}. */
export interface SkillMapViewIconProps {
  /** `full-view`: four corners pointing outward. `centre`: a locate crosshair. */
  name: "full-view" | "centre";
}

/**
 * The decorative icons of the map's Full view and Centre buttons, drawn after Lucide's Maximize
 * and LocateFixed (https://lucide.dev, ISC License) in the same 24-unit line style as the layout
 * switch.
 */
export function SkillMapViewIcon({ name }: SkillMapViewIconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
      data-icon={name}
    >
      {name === "full-view" ? (
        <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
      ) : (
        <>
          <path d="M2 12h3M19 12h3M12 2v3M12 19v3" />
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}
