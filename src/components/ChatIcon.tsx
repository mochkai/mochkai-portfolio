/** Props for {@link ChatIcon}. */
export interface ChatIconProps {
  /**
   * `send`: the Enter (return) key arrow. `stop`: a filled square. `retry`: circular arrows.
   * `close`: an X (the floating chat bubble while its panel is open).
   */
  name: "send" | "stop" | "retry" | "close";
}

/**
 * The decorative icons of the chat's icon buttons (#52), in the site's 24-unit line style (the
 * same as the skill map's toolbar icons). Send and Try again are drawn after Lucide's
 * CornerDownLeft and RefreshCw (https://lucide.dev, ISC License); Stop is a rounded square and
 * Close an X (after Lucide X).
 * Always paired with an accessible name on the button.
 */
export function ChatIcon({ name }: ChatIconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
      data-icon={name}
    >
      {name === "send" && <path d="M20 4v7a4 4 0 0 1-4 4H4M9 10l-5 5 5 5" />}
      {name === "stop" && (
        <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none" />
      )}
      {name === "close" && <path d="M18 6 6 18M6 6l12 12" />}
      {name === "retry" && (
        <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5" />
      )}
    </svg>
  );
}
