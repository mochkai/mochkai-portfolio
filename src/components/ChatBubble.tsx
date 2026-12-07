"use client";

import type { Ref } from "react";
import { ChatAvatar } from "@/components/ChatAvatar";
import { ChatIcon } from "@/components/ChatIcon";
import { ChatTooltip } from "@/components/ChatTooltip";
import { CHAT_ASSISTANT_NAME } from "@/lib/chat/assistant";
import { cx } from "@/lib/cx";
import { useDismissibleTooltip } from "@/lib/hooks/use-dismissible-tooltip";

/** Props for {@link ChatBubble}. */
export interface ChatBubbleProps {
  /** Whether the panel it controls is open. */
  open: boolean;
  /** The id of the panel it opens and closes. */
  controls: string;
  /** Hidden while the chat is a full sheet, which has its own Close button. */
  hidden?: boolean;
  /** Opens the panel when closed, closes it when open. */
  onToggle: () => void;
  /** The button, so focus can return to it when the panel closes. */
  ref?: Ref<HTMLButtonElement>;
}

/**
 * The floating chat bubble (#53): a 56 px round button in the bottom-right corner that opens and
 * closes the chat panel. Closed, it is mochk.ai's avatar on its own (no badge, border or
 * background: the avatar's black face and neon ring are the button), named "Ask mochk.ai". Open,
 * it becomes a close button: an X in the composer's well style (`background`, `neon/55` edge),
 * named "Close chat". Either way `aria-expanded` and `aria-controls` tie it to the panel.
 *
 * Its name shows as a {@link ChatTooltip} to its left on hover and keyboard focus (dismissible
 * with Escape). Hover brightens the avatar (or lights the X's edge); it presses down 1 px, and
 * every change is instant under reduced motion.
 */
export function ChatBubble({ open, hidden, controls, onToggle, ref }: ChatBubbleProps) {
  const tooltip = useDismissibleTooltip<HTMLButtonElement>();
  const label = open ? "Close chat" : `Ask ${CHAT_ASSISTANT_NAME}`;

  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-expanded={open}
      aria-controls={controls}
      hidden={hidden}
      data-testid="chat-widget-bubble"
      onClick={onToggle}
      {...tooltip.triggerProps}
      className={cx(
        "group pointer-events-auto relative grid size-14 shrink-0 place-items-center rounded-full",
        "motion-safe:active:translate-y-px",
      )}
    >
      {open ? (
        <span
          className={cx(
            "grid size-full place-items-center rounded-full border border-neon/55 bg-background text-glow",
            "group-hover:border-neon group-hover:text-foreground",
            "motion-safe:transition-[border-color,color] motion-safe:duration-150 motion-safe:ease-out",
          )}
        >
          <ChatIcon name="close" />
        </span>
      ) : (
        <ChatAvatar
          size="lg"
          className="group-hover:brightness-125 motion-safe:transition-[filter] motion-safe:duration-150 motion-safe:ease-out"
        />
      )}
      <ChatTooltip label={label} side="start" dismissed={tooltip.dismissed} />
    </button>
  );
}
