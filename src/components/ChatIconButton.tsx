"use client";

import type { ComponentPropsWithRef } from "react";
import { ChatIcon, type ChatIconProps } from "@/components/ChatIcon";
import { ChatTooltip } from "@/components/ChatTooltip";
import { cx } from "@/lib/cx";
import { useDismissibleTooltip } from "@/lib/hooks/use-dismissible-tooltip";

/** Props for {@link ChatIconButton}. */
export interface ChatIconButtonProps extends Omit<
  ComponentPropsWithRef<"button">,
  "children" | "aria-label"
> {
  /** The button's accessible name, also shown as its tooltip (for example "Send"). */
  label: string;
  /** Which {@link ChatIcon} it shows. */
  icon: ChatIconProps["name"];
  /**
   * Where the tooltip opens: `top` (above, right-aligned with the button, for the composer's
   * buttons at the right edge), `bottom` (below, right-aligned, for a button at the top edge) or
   * `end` (to the right, for a button at the start of a line).
   */
  tooltipSide?: "top" | "bottom" | "end";
}

/**
 * A borderless 44 px icon button for the chat (#52): Send, Stop and Try again. It has no border,
 * so the composer's buttons read as part of the input box; hover tints it `neon/10`, keyboard
 * focus draws the neon outline, and `aria-disabled` dims it to `muted` with no hover tint.
 *
 * The accessible name is `label`. The same text shows as a small {@link ChatTooltip} on hover
 * and on keyboard focus. The tooltip never wraps, opens towards the inside of the panel so it is
 * not clipped and adds no sideways scroll. Following WCAG 1.4.13 it is dismissible and hoverable
 * ({@link useDismissibleTooltip}): Escape hides it until the pointer or focus leaves, also while
 * it is only hovered and focus is elsewhere, and the pointer can move from the button onto the
 * tooltip (a small invisible bridge covers the gap) without it closing.
 */
export function ChatIconButton({
  label,
  icon,
  tooltipSide = "top",
  className,
  onKeyDown,
  onBlur,
  onMouseEnter,
  onMouseLeave,
  ...props
}: ChatIconButtonProps) {
  const tooltip = useDismissibleTooltip<HTMLButtonElement>({
    onKeyDown,
    onBlur,
    onMouseEnter,
    onMouseLeave,
  });

  return (
    <button
      {...props}
      {...tooltip.triggerProps}
      aria-label={label}
      className={cx(
        "group relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-glow",
        "hover:bg-neon/10 hover:text-foreground focus-visible:outline-offset-0",
        "aria-disabled:cursor-not-allowed aria-disabled:text-muted/60 aria-disabled:hover:bg-transparent",
        "motion-safe:transition-[background-color,color] motion-safe:duration-150 motion-safe:ease-out",
        className,
      )}
    >
      <ChatIcon name={icon} />
      <ChatTooltip label={label} side={tooltipSide} dismissed={tooltip.dismissed} />
    </button>
  );
}
