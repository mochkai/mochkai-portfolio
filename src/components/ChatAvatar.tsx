import Image from "next/image";
import { cx } from "@/lib/cx";

/**
 * mochk.ai's own avatar (`public/images/chat-avatar.svg`): derived from the main logo in black
 * and the site's blues only, so the assistant is never mistaken for the owner's logo.
 */
const AVATAR_SRC = "/images/chat-avatar.svg";

/** Props for {@link ChatAvatar}. */
export interface ChatAvatarProps {
  /** `md` (36 px) for the panel header, `sm` (28 px) beside each reply. Defaults to `sm`. */
  size?: "sm" | "md";
  /** Layout classes from the caller. */
  className?: string;
}

/**
 * mochk.ai's avatar: just its logo, with no badge, border, background or glow, filling the
 * avatar's space. Decorative, so it is hidden from assistive technology; the name next to it
 * carries the meaning.
 */
export function ChatAvatar({ size = "sm", className }: ChatAvatarProps) {
  const md = size === "md";
  return (
    <Image
      src={AVATAR_SRC}
      alt=""
      aria-hidden="true"
      data-testid="chat-avatar"
      width={md ? 36 : 28}
      height={md ? 36 : 28}
      unoptimized
      className={cx("shrink-0", md ? "size-9" : "size-7", className)}
    />
  );
}
