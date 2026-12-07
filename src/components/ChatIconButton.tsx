"use client";

import { type ComponentPropsWithRef, type KeyboardEvent, useState } from "react";
import { ChatIcon, type ChatIconProps } from "@/components/ChatIcon";
import { cx } from "@/lib/cx";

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
   * buttons at the right edge) or `end` (to the right, for a button at the start of a line).
   */
  tooltipSide?: "top" | "end";
}

/**
 * A borderless 44 px icon button for the chat (#52): Send, Stop and Try again. It has no border,
 * so the composer's buttons read as part of the input box; hover tints it `neon/10`, keyboard
 * focus draws the neon outline, and `aria-disabled` dims it to `muted` with no hover tint.
 *
 * The accessible name is `label`. The same text shows as a small tooltip on hover and on keyboard
 * focus (CSS only, `motion-safe:` fade). The tooltip is `aria-hidden` (the name already says it),
 * never wraps, opens towards the inside of the panel so it is not clipped and adds no sideways
 * scroll, and Escape hides it until the pointer or focus leaves (WCAG 1.4.13).
 */
export function ChatIconButton({
  label,
  icon,
  tooltipSide = "top",
  className,
  onKeyDown,
  onBlur,
  onMouseLeave,
  ...props
}: ChatIconButtonProps) {
  const [tooltipHidden, setTooltipHidden] = useState(false);

  /** Escape dismisses the tooltip; other keys keep their usual meaning. */
  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") setTooltipHidden(true);
    onKeyDown?.(event);
  }

  return (
    <button
      {...props}
      aria-label={label}
      onKeyDown={keyDown}
      onBlur={(event) => {
        setTooltipHidden(false);
        onBlur?.(event);
      }}
      onMouseLeave={(event) => {
        setTooltipHidden(false);
        onMouseLeave?.(event);
      }}
      className={cx(
        "group relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-glow",
        "hover:bg-neon/10 hover:text-foreground focus-visible:outline-offset-0",
        "aria-disabled:cursor-not-allowed aria-disabled:text-muted/60 aria-disabled:hover:bg-transparent",
        "motion-safe:transition-[background-color,color] motion-safe:duration-150 motion-safe:ease-out",
        className,
      )}
    >
      <ChatIcon name={icon} />
      <span
        aria-hidden="true"
        data-testid="chat-tooltip"
        data-dismissed={tooltipHidden || undefined}
        className={cx(
          "pointer-events-none absolute z-10 rounded-md border border-line bg-surface-raised px-2 py-1",
          "font-display text-xs font-medium whitespace-nowrap text-foreground shadow-glow-sm",
          "invisible opacity-0 group-hover:visible group-hover:opacity-100",
          "group-focus-visible:visible group-focus-visible:opacity-100",
          "data-dismissed:invisible data-dismissed:opacity-0",
          "motion-safe:transition-opacity motion-safe:duration-150",
          tooltipSide === "top"
            ? "right-0 bottom-full mb-1.5"
            : "top-1/2 left-full ml-1.5 -translate-y-1/2",
        )}
      >
        {label}
      </span>
    </button>
  );
}
