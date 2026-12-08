import type { CSSProperties } from "react";
import { cx } from "@/lib/cx";
import { RANK_PIPS, PIP_COUNT } from "@/lib/skills";
import { type SkillPreview, twinkleDelayMs } from "@/lib/skill-preview";
import { SKILL_MAP_METRICS, drawnRadius, hexagonPath } from "@/lib/skill-tree";
import { SkillIcon } from "./SkillIcon";
import { ringSegmentPath } from "./SkillRankRing";
import { SkillMapLogo } from "./SkillMapLogo";

/** Props for {@link SkillConstellationPreview}. */
export interface SkillConstellationPreviewProps {
  /** The server-computed preview (`buildSkillPreview`). */
  preview: SkillPreview;
  className?: string;
}

/** Icon size per node kind, in map units (as on the About map). */
const ICON_SIZE = { hub: 30, skill: 22 } as const;

/**
 * A small, still picture of the real About skill map for the Home "Skills" portal: the same
 * Constellation positions, connectors, hexagonal hub crests, skill icons and rank rings, drawn
 * without labels, toolbars, panning or zooming. It is a Server Component with no state and no
 * element ids, so several copies (Next keeps Home mounted after client navigation) never clash.
 *
 * Decorative: the whole SVG is `aria-hidden` and takes no pointer events; the portal's link
 * carries the accessible name. Under `motion-safe:` only, each skill node twinkles (opacity,
 * staggered) and the connectors brighten while the portal (`group/portal`) is hovered or holds
 * focus; under reduced motion nothing moves and the hover change is instant.
 */
export function SkillConstellationPreview({ preview, className }: SkillConstellationPreviewProps) {
  const { radius, hubCrest } = SKILL_MAP_METRICS;

  return (
    <svg
      viewBox={preview.viewBox}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      data-testid="skill-preview"
      className={cx("pointer-events-none block", className)}
    >
      <g
        fill="none"
        strokeWidth={1.25}
        className="stroke-neon/30 group-focus-within/portal:stroke-neon/70 group-hover/portal:stroke-neon/70 motion-safe:transition-[stroke] motion-safe:duration-150 motion-safe:ease-out"
      >
        {preview.edges.map((edge) => (
          <path
            key={edge.key}
            d={edge.d}
            vectorEffect="non-scaling-stroke"
            data-testid="skill-preview-edge"
          />
        ))}
      </g>

      {preview.nodes.map((node, index) => {
        const transform = `translate(${node.x},${node.y})`;
        if (node.kind === "start") {
          return (
            <g key={node.id} transform={transform} data-testid="skill-preview-start">
              <circle r={radius.start * 1.7} className="fill-neon/10" />
              {/* The emblem (the chat avatar) has its own ring: no rim here. */}
              <circle r={radius.start} className="fill-black" />
              <SkillMapLogo
                x={-radius.start}
                y={-radius.start}
                width={radius.start * 2}
                height={radius.start * 2}
              />
            </g>
          );
        }
        if (node.kind === "hub") {
          return (
            <g key={node.id} transform={transform} data-testid="skill-preview-hub">
              <circle r={radius.hub * 1.6} className="fill-neon/10" />
              <path
                d={hexagonPath(radius.hub + hubCrest)}
                fill="none"
                strokeWidth={1}
                strokeDasharray="3 4"
                className="stroke-neon/50"
              />
              <path
                d={hexagonPath(radius.hub)}
                strokeWidth={1.8}
                strokeLinejoin="round"
                className="fill-accent-soft stroke-neon"
              />
              <SkillIcon
                name={node.iconName}
                x={-ICON_SIZE.hub / 2}
                y={-ICON_SIZE.hub / 2}
                width={ICON_SIZE.hub}
                height={ICON_SIZE.hub}
                className="text-glow"
              />
            </g>
          );
        }
        const lit = node.rank ? RANK_PIPS[node.rank] : 0;
        const style: CSSProperties = { animationDelay: `${twinkleDelayMs(index)}ms` };
        return (
          <g
            key={node.id}
            transform={transform}
            data-testid="skill-preview-node"
            style={style}
            className="motion-safe:animate-star-twinkle"
          >
            <circle r={radius.skill} strokeWidth={1.5} className="fill-surface stroke-neon/50" />
            <g fill="none" strokeWidth={3.2} strokeLinecap="round">
              {Array.from({ length: PIP_COUNT }, (_, index) => (
                <path
                  key={index}
                  d={ringSegmentPath(index, drawnRadius("skill"))}
                  className={index < lit ? "stroke-neon" : "stroke-line"}
                />
              ))}
            </g>
            <SkillIcon
              name={node.iconName}
              x={-ICON_SIZE.skill / 2}
              y={-ICON_SIZE.skill / 2}
              width={ICON_SIZE.skill}
              height={ICON_SIZE.skill}
              className="text-glow"
            />
          </g>
        );
      })}
    </svg>
  );
}
