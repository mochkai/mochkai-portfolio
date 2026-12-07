import { cx } from "@/lib/cx";

/** Where a {@link ChatTooltip} opens, relative to its trigger. */
export type ChatTooltipSide = "top" | "bottom" | "end" | "start";

/** Props for {@link ChatTooltip}. */
export interface ChatTooltipProps {
  /** The text: the trigger's accessible name, repeated. */
  label: string;
  /**
   * `top`: above, right-aligned with the trigger (the composer's buttons at the right edge).
   * `bottom`: below, right-aligned (the sheet's Close button at the top edge).
   * `end`: to the right (a button at the start of a line). `start`: to the left (the floating
   * bubble in the bottom-right corner).
   */
  side?: ChatTooltipSide;
  /** Hidden after Escape (see `useDismissibleTooltip`). */
  dismissed: boolean;
}

/** Placement classes, with the invisible `before:` bridge spanning the gap to the trigger. */
const SIDE_CLASSES: Record<ChatTooltipSide, string> = {
  top: "right-0 bottom-full mb-1.5 before:inset-x-0 before:top-full before:h-2",
  bottom: "top-full right-0 mt-1.5 before:inset-x-0 before:bottom-full before:h-2",
  end: "top-1/2 left-full ml-1.5 -translate-y-1/2 before:inset-y-0 before:right-full before:w-2",
  start: "top-1/2 right-full mr-2 -translate-y-1/2 before:inset-y-0 before:left-full before:w-2.5",
};

/**
 * A small chat tooltip (#52): `surface-raised` with a `line` edge and `shadow-glow-sm`, `text-xs`,
 * never wrapping. CSS only: it shows while its trigger (a `group relative` element) is hovered or
 * has keyboard focus, and fades only under `motion-safe:`. It is `aria-hidden`, because the
 * trigger's accessible name already says the same.
 *
 * It is part of the trigger, so hovering it keeps it open; it only takes the pointer while
 * hovered (one shown by keyboard focus alone lets clicks through to what lies under it).
 */
export function ChatTooltip({ label, side = "top", dismissed }: ChatTooltipProps) {
  return (
    <span
      aria-hidden="true"
      data-testid="chat-tooltip"
      data-dismissed={dismissed || undefined}
      className={cx(
        "pointer-events-none absolute z-10 rounded-md border border-line bg-surface-raised px-2 py-1",
        "font-display text-xs font-medium whitespace-nowrap text-foreground shadow-glow-sm",
        "invisible opacity-0 group-hover:visible group-hover:opacity-100",
        "group-focus-visible:visible group-focus-visible:opacity-100",
        "group-hover:pointer-events-auto",
        "before:absolute before:content-['']",
        "data-dismissed:pointer-events-none data-dismissed:invisible data-dismissed:opacity-0",
        "motion-safe:transition-opacity motion-safe:duration-150",
        SIDE_CLASSES[side],
      )}
    >
      {label}
    </span>
  );
}
