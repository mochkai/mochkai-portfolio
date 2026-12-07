"use client";

import { type FocusEvent, type KeyboardEvent, type MouseEvent, useEffect, useState } from "react";

/** The event handlers a tooltip's trigger passes on, so the caller's own handlers still run. */
export interface TooltipTriggerHandlers<T extends HTMLElement> {
  onKeyDown?: (event: KeyboardEvent<T>) => void;
  onBlur?: (event: FocusEvent<T>) => void;
  onMouseEnter?: (event: MouseEvent<T>) => void;
  onMouseLeave?: (event: MouseEvent<T>) => void;
}

/** What {@link useDismissibleTooltip} returns. */
export interface DismissibleTooltip<T extends HTMLElement> {
  /** True after Escape, until the pointer or focus leaves the trigger. */
  dismissed: boolean;
  /** Handlers to spread on the trigger; they wrap the caller's own. */
  triggerProps: Required<TooltipTriggerHandlers<T>>;
}

/**
 * Makes a CSS hover/focus tooltip dismissible, per WCAG 1.4.13: Escape hides it (pressed on the
 * trigger, or anywhere while the trigger is hovered and focus is elsewhere) until the pointer or
 * focus leaves the trigger. Used by the chat's icon buttons and the floating chat bubble.
 *
 * @param handlers - The trigger's own handlers, called after the tooltip's.
 * @returns Whether the tooltip is dismissed, and the handlers for its trigger.
 */
export function useDismissibleTooltip<T extends HTMLElement>(
  handlers: TooltipTriggerHandlers<T> = {},
): DismissibleTooltip<T> {
  const [dismissed, setDismissed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const { onKeyDown, onBlur, onMouseEnter, onMouseLeave } = handlers;

  // While hovered, Escape anywhere dismisses the tooltip, wherever keyboard focus is.
  useEffect(() => {
    if (!hovered) return;
    function onDocumentKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") setDismissed(true);
    }
    document.addEventListener("keydown", onDocumentKeyDown);
    return () => document.removeEventListener("keydown", onDocumentKeyDown);
  }, [hovered]);

  return {
    dismissed,
    triggerProps: {
      onKeyDown(event) {
        if (event.key === "Escape") setDismissed(true);
        onKeyDown?.(event);
      },
      onBlur(event) {
        setDismissed(false);
        onBlur?.(event);
      },
      onMouseEnter(event) {
        setHovered(true);
        onMouseEnter?.(event);
      },
      onMouseLeave(event) {
        setHovered(false);
        setDismissed(false);
        onMouseLeave?.(event);
      },
    },
  };
}
