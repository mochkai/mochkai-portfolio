import Link from "next/link";
import { Tag } from "@/components/ui/Tag";
import { toNameKey } from "@/lib/names";

/** Props for {@link TechList}. */
export interface TechListProps {
  items: readonly string[];
  /** Accessible name for the list, e.g. "Technologies used". */
  label?: string;
  /**
   * Optional links keyed by name key (`toNameKey`), for example from `buildSkillLinks`: a tag
   * whose name has an entry becomes a link to it (the About skill map, opened on that skill).
   * Tags without an entry stay plain.
   */
  links?: ReadonlyMap<string, string>;
}

/**
 * Inline list of technology names rendered as {@link Tag} chips. With `links`, matching tags are
 * links in a neon-bordered chip with a small map-node glyph, each inside a 44 px tall target, and
 * every item in the list gets the same row height so linked and plain tags line up.
 */
export function TechList({ items, label = "Technologies", links }: TechListProps) {
  if (items.length === 0) return null;
  const hrefs = items.map((item) => links?.get(toNameKey(item)));
  const anyLink = hrefs.some((href) => href !== undefined);
  return (
    <ul aria-label={label} className={anyLink ? "flex flex-wrap gap-x-2" : "flex flex-wrap gap-2"}>
      {items.map((item, index) => {
        const href = hrefs[index];
        return (
          <li key={item} className={anyLink ? "flex min-h-11 items-center" : undefined}>
            {href === undefined ? (
              <Tag>{item}</Tag>
            ) : (
              <Link
                href={href}
                data-testid="skill-tag-link"
                aria-label={`${item.trim()}, open on the skill map`}
                title={`Open ${item} on the skill map`}
                className="group/tag inline-flex min-h-11 items-center rounded-md"
              >
                <Tag className="gap-1.5 border-neon/40 group-hover/tag:border-neon group-hover/tag:text-foreground group-hover/tag:shadow-glow-sm motion-safe:transition-[color,border-color,box-shadow] motion-safe:duration-150 motion-safe:ease-out">
                  {/* A small skill-node diamond marks the tags that open the skill map. */}
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rotate-45 border border-neon bg-neon/40"
                  />
                  {item}
                </Tag>
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
