import type { SVGProps } from "react";
import { CHAT_AVATAR_SRC } from "./ChatAvatar";

/** The avatar's own view box: its face ring's outer edge touches the box edges. */
const AVATAR_VIEW_BOX = "0 0 132.29167 132.29167";

/**
 * The skill map's start emblem: the same file as the chat avatar (`CHAT_AVATAR_SRC`, the black
 * face with thin neon blue outlines), so the two stay one source. The avatar brings its own
 * ring, so the start node draws no rim of its own around it. Decorative (`aria-hidden`): the
 * node's accessible name says "Start". Pass `x`, `y`, `width` and `height` to nest it in the
 * map's SVG, or a size class in HTML.
 */
export function SkillMapLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox={AVATAR_VIEW_BOX}
      aria-hidden="true"
      focusable="false"
      data-testid="skill-map-logo"
      {...props}
    >
      <image href={CHAT_AVATAR_SRC} width="100%" height="100%" />
    </svg>
  );
}
