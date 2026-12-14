import type { ComponentType } from "react";

/**
 * Demo components for project pages, by the key a project's `demo.key` names. Every demo is a
 * rebuild or simulation with made-up data, never the real system or real data; the page wraps it
 * in a labelled frame (`ProjectDemo`). Empty until the first demo lands: a project whose key is not
 * registered here shows no demo section at all.
 *
 * A `Map`, not an object, so a key such as `constructor` can never resolve to a built-in.
 */
export const DEMO_REGISTRY: ReadonlyMap<string, ComponentType> = new Map<string, ComponentType>();
