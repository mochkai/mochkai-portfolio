import Image from "next/image";
import { cx } from "@/lib/cx";

/**
 * mochk.ai's own avatar (`public/images/chat-avatar.svg`): derived from the main logo in black
 * and the site's blues only, so the assistant is never mistaken for the owner's logo. Exported
 * so the skill map's start node (`SkillMapLogo`) draws the same file: one source.
 */
export const CHAT_AVATAR_SRC = "/images/chat-avatar.svg";

/** The avatar's rendered size in CSS px, by size name. */
const AVATAR_PIXELS = { sm: 28, md: 36, lg: 56 } as const;

/** The matching size utility, by size name. */
const AVATAR_SIZE_CLASS = { sm: "size-7", md: "size-9", lg: "size-14" } as const;

/** Props for {@link ChatAvatar}. */
export interface ChatAvatarProps {
  /**
   * `lg` (56 px) for the floating chat bubble, `md` (36 px) for the panel header, `sm` (28 px)
   * beside each reply. Defaults to `sm`.
   */
  size?: "sm" | "md" | "lg";
  /** Layout classes from the caller. */
  className?: string;
}

/**
 * mochk.ai's avatar: just its logo, with no badge, border, background or glow, filling the
 * avatar's space. Decorative, so it is hidden from assistive technology; the name next to it
 * carries the meaning.
 */
export function ChatAvatar({ size = "sm", className }: ChatAvatarProps) {
  const pixels = AVATAR_PIXELS[size];
  return (
    <Image
      src={CHAT_AVATAR_SRC}
      alt=""
      aria-hidden="true"
      data-testid="chat-avatar"
      width={pixels}
      height={pixels}
      unoptimized
      className={cx("shrink-0", AVATAR_SIZE_CLASS[size], className)}
    />
  );
}
