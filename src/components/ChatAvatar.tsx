import Image from "next/image";
import { cx } from "@/lib/cx";

/** The mochkai logo, used as the assistant's avatar. */
const AVATAR_SRC = "/images/logo.svg";

/** Props for {@link ChatAvatar}. */
export interface ChatAvatarProps {
  /** `md` (36 px) for the panel header, `sm` (28 px) beside each reply. Defaults to `sm`. */
  size?: "sm" | "md";
  /** Layout classes from the caller. */
  className?: string;
}

/**
 * mochkai's avatar: the logo in a small round neon badge with a soft glow. Decorative, so it is
 * hidden from assistive technology; the name next to it carries the meaning.
 */
export function ChatAvatar({ size = "sm", className }: ChatAvatarProps) {
  const md = size === "md";
  return (
    <span
      aria-hidden="true"
      data-testid="chat-avatar"
      className={cx(
        "grid shrink-0 place-items-center rounded-full border border-neon/55 shadow-glow-sm",
        "bg-radial-[at_50%_40%] from-brand/40 to-surface to-70%",
        md ? "size-9" : "size-7",
        className,
      )}
    >
      <Image
        src={AVATAR_SRC}
        alt=""
        width={20}
        height={20}
        unoptimized
        className={md ? "size-5" : "size-4"}
      />
    </span>
  );
}
