import { describe, expect, it } from "vitest";
import profileData from "@/data/profile.json";
import { makeProject } from "../../tests/fixtures";
import {
  CONSTELLATION,
  SKILL_MAP_METRICS,
  START_ID,
  WORLD_TREE,
  buildSkillMap,
  computeDepths,
  computeOffsets,
  deriveSkillMap,
  findCycle,
  findSkillTreeIssues,
  fitBoxes,
  focusOrder,
  hubNodeId,
  hubNodeLabel,
  isLinkOnPath,
  joinNames,
  boxHitsCircle,
  boxesOverlap,
  labelAnchor,
  labelBox,
  nodeLabels,
  drawnRadius,
  haloRadius,
  hexagonPath,
  outerRadius,
  placeLabels,
  type SkillMapLayout,
  layoutConstellation,
  layoutWorldTree,
  nodeBox,
  pathToStart,
  radialEdgeHits,
  radialEdgePath,
  rovingIndex,
  skillMapLinks,
  skillNodeLabel,
  startNodeLabel,
  steppedPath,
  treeCardOverhang,
  treeFocusTarget,
  type SkillTreeBranchInput,
} from "./skill-tree";

/** The draft Front end branch from issue #27. */
const frontEnd: SkillTreeBranchInput = {
  id: "frontend",
  name: "Front end",
  skills: [
    { id: "html-css", name: "HTML & CSS", rank: "mastered" },
    { id: "javascript", name: "JavaScript", rank: "mastered", requires: ["html-css"] },
    { id: "typescript", name: "TypeScript", rank: "mastered", requires: ["javascript"] },
    { id: "react", name: "React", rank: "mastered", requires: ["typescript"] },
    { id: "nextjs", name: "Next.js", rank: "mastered", requires: ["react"] },
    { id: "tailwind", name: "Tailwind CSS", rank: "proficient", requires: ["html-css"] },
  ],
};

/** The draft Back end branch: three roots and a skill with two prerequisites. */
const backEnd: SkillTreeBranchInput = {
  id: "backend",
  name: "Back end",
  skills: [
    { id: "python", name: "Python", rank: "proficient" },
    { id: "fastapi", name: "FastAPI", rank: "proficient", requires: ["python"] },
    { id: "nodejs", name: "Node.js", rank: "proficient" },
    { id: "rest", name: "REST APIs", rank: "mastered", requires: ["python", "nodejs"] },
    { id: "sql", name: "SQL", rank: "proficient" },
    { id: "postgres", name: "PostgreSQL", rank: "proficient", requires: ["sql"] },
  ],
};

/** A one-skill DevOps branch, so the AI chain below is the fourth (bottom-left) branch. */
const opsChain: SkillTreeBranchInput = {
  id: "devops",
  name: "DevOps",
  skills: [{ id: "git", name: "Git", rank: "mastered" }],
};

/** A one-wide AI dev branch: a straight chain of prerequisites down the diagonal. */
const aiChain: SkillTreeBranchInput = {
  id: "ai-dev",
  name: "AI dev",
  skills: [
    { id: "llm-apis", name: "LLM APIs", rank: "proficient" },
    {
      id: "prompt-engineering",
      name: "Prompt engineering",
      rank: "proficient",
      requires: ["llm-apis"],
    },
    { id: "ai-agents", name: "AI agents", rank: "learning", requires: ["prompt-engineering"] },
    { id: "langgraph", name: "LangGraph", rank: "learning", requires: ["ai-agents"] },
  ],
};

/** A small map of four branches, which fits at the approved spacing. */
const fourBranches = [frontEnd, backEnd, opsChain, aiChain];

/**
 * A made-up branch: `roots` skills on the hub, then `children` skills on the first of them.
 *
 * @param id - The branch id, also the prefix of its skill ids.
 * @param roots - Skills on the hub.
 * @param children - Skills that require the first root.
 */
function crowdedBranch(id: string, roots: number, children = 0): SkillTreeBranchInput {
  return {
    id,
    name: `Branch ${id}`,
    skills: [
      ...Array.from({ length: roots }, (_, index) => ({
        id: `${id}-root-${index}`,
        name: `Root skill ${id}${index}`,
        rank: "mastered" as const,
      })),
      ...Array.from({ length: children }, (_, index) => ({
        id: `${id}-child-${index}`,
        name: `Child skill ${id}${index}`,
        rank: "learning" as const,
        requires: [`${id}-root-0`],
      })),
    ],
  };
}

describe("findSkillTreeIssues", () => {
  it("accepts a valid tree, including the real profile.json", () => {
    expect(findSkillTreeIssues([frontEnd, backEnd])).toEqual([]);
    expect(findSkillTreeIssues(profileData.skillTree as SkillTreeBranchInput[])).toEqual([]);
  });

  it("reports duplicate branch and skill ids with their paths", () => {
    const issues = findSkillTreeIssues([
      { id: "a", name: "A", skills: [{ id: "x", name: "X", rank: "mastered" }] },
      { id: "a", name: "B", skills: [{ id: "x", name: "Y", rank: "mastered" }] },
    ]);
    expect(issues).toEqual([
      { message: 'Duplicate branch id "a"', path: [1, "id"] },
      { message: 'Duplicate skill id "x"', path: [1, "skills", 0, "id"] },
    ]);
  });

  it("reports duplicate names case-insensitively, since names are quest filters", () => {
    const issues = findSkillTreeIssues([
      {
        id: "a",
        name: "A",
        skills: [
          { id: "x", name: "React", rank: "mastered" },
          { id: "y", name: " react", rank: "mastered" },
        ],
      },
    ]);
    expect(issues.map((issue) => issue.message)).toEqual(['Duplicate skill name " react"']);
  });

  it("reports unknown, self, repeated and cross-branch requires", () => {
    const issues = findSkillTreeIssues([
      {
        id: "a",
        name: "A",
        skills: [
          { id: "x", name: "X", rank: "mastered", requires: ["ghost", "x"] },
          { id: "y", name: "Y", rank: "mastered", requires: ["x", "x", "z"] },
        ],
      },
      { id: "b", name: "B", skills: [{ id: "z", name: "Z", rank: "mastered" }] },
    ]);
    expect(issues).toEqual([
      {
        message: '"x" requires unknown skill "ghost"',
        path: [0, "skills", 0, "requires", 0],
      },
      { message: '"x" requires itself', path: [0, "skills", 0, "requires", 1] },
      { message: '"y" requires "x" twice', path: [0, "skills", 1, "requires", 1] },
      {
        message: '"y" requires "z" from another branch',
        path: [0, "skills", 1, "requires", 2],
      },
    ]);
  });

  it("reports a cycle once, naming its skills", () => {
    const issues = findSkillTreeIssues([
      {
        id: "a",
        name: "A",
        skills: [
          { id: "root", name: "Root", rank: "mastered" },
          { id: "x", name: "X", rank: "mastered", requires: ["root", "z"] },
          { id: "y", name: "Y", rank: "mastered", requires: ["x"] },
          { id: "z", name: "Z", rank: "mastered", requires: ["y"] },
        ],
      },
    ]);
    expect(issues).toEqual([
      { message: "Cycle in skill tree: x -> z -> y -> x", path: [0, "skills"] },
    ]);
  });

  it("does not report a diamond (two paths to the same skill) as a cycle", () => {
    const issues = findSkillTreeIssues([
      {
        id: "a",
        name: "A",
        skills: [
          { id: "top", name: "Top", rank: "mastered" },
          { id: "left", name: "Left", rank: "mastered", requires: ["top"] },
          { id: "right", name: "Right", rank: "mastered", requires: ["top"] },
          { id: "bottom", name: "Bottom", rank: "mastered", requires: ["left", "right"] },
        ],
      },
    ]);
    expect(issues).toEqual([]);
  });
});

describe("findCycle", () => {
  it("is null for an acyclic list and ignores unknown or self references", () => {
    expect(findCycle(frontEnd.skills)).toBeNull();
    expect(
      findCycle([{ id: "a", name: "A", rank: "mastered", requires: ["a", "missing"] }]),
    ).toBeNull();
  });

  it("is null for a diamond, where a skill is reached by two paths", () => {
    expect(
      findCycle([
        { id: "top", name: "Top", rank: "mastered" },
        { id: "left", name: "Left", rank: "mastered", requires: ["top"] },
        { id: "right", name: "Right", rank: "mastered", requires: ["top"] },
        { id: "bottom", name: "Bottom", rank: "mastered", requires: ["left", "right"] },
      ]),
    ).toBeNull();
  });

  it("finds a two-node cycle", () => {
    expect(
      findCycle([
        { id: "a", name: "A", rank: "mastered", requires: ["b"] },
        { id: "b", name: "B", rank: "mastered", requires: ["a"] },
      ]),
    ).toEqual(["a", "b", "a"]);
  });
});

describe("computeDepths", () => {
  it("is the longest prerequisite chain, with roots at depth 1", () => {
    expect(Object.fromEntries(computeDepths(frontEnd.skills))).toEqual({
      "html-css": 1,
      javascript: 2,
      typescript: 3,
      react: 4,
      nextjs: 5,
      tailwind: 2,
    });
  });

  it("uses the deepest prerequisite when a skill has several", () => {
    const depths = computeDepths([
      { id: "a", name: "A", rank: "mastered" },
      { id: "b", name: "B", rank: "mastered", requires: ["a"] },
      { id: "c", name: "C", rank: "mastered", requires: ["a", "b"] },
    ]);
    expect(depths.get("c")).toBe(3);
  });
});

describe("computeOffsets", () => {
  it("centres a lone skill under its prerequisites and spreads wider rows evenly", () => {
    const offsets = computeOffsets(frontEnd.skills, computeDepths(frontEnd.skills));
    expect(Object.fromEntries(offsets)).toEqual({
      "html-css": 0.5,
      javascript: 0.25,
      tailwind: 0.75,
      typescript: 0.25,
      react: 0.25,
      nextjs: 0.25,
    });
  });

  it("orders a row by where its prerequisites sit, keeping data order for ties", () => {
    const offsets = computeOffsets(backEnd.skills, computeDepths(backEnd.skills));
    // Three skills on the hub, in data order.
    expect(offsets.get("python")).toBeCloseTo(1 / 6);
    expect(offsets.get("nodejs")).toBeCloseTo(0.5);
    expect(offsets.get("sql")).toBeCloseTo(5 / 6);
    // Row 2: FastAPI (under Python), REST APIs (between Python and Node.js), PostgreSQL (SQL).
    expect(offsets.get("fastapi")).toBeCloseTo(1 / 6);
    expect(offsets.get("rest")).toBeCloseTo(0.5);
    expect(offsets.get("postgres")).toBeCloseTo(5 / 6);
  });
});

describe("deriveSkillMap", () => {
  const map = deriveSkillMap([frontEnd, backEnd], (name) => (name === "React" ? 2 : 0));

  it("derives branches with hub ids, slots, depth and resolved icons", () => {
    expect(
      map.branches.map(({ id, nodeId, slots, depth, iconName }) => [
        id,
        nodeId,
        slots,
        depth,
        iconName,
      ]),
    ).toEqual([
      ["frontend", "@hub-frontend", 2, 5, "frontend"],
      ["backend", "@hub-backend", 3, 2, "backend"],
    ]);
  });

  it("derives each skill's prerequisites, unlocks, quest count and icon", () => {
    const html = map.skills.find((skill) => skill.id === "html-css");
    expect(html).toMatchObject({
      branchId: "frontend",
      requires: [],
      unlocks: ["javascript", "tailwind"],
      depth: 1,
      offset: 0.5,
      iconName: "html-css",
    });
    const rest = map.skills.find((skill) => skill.id === "rest");
    expect(rest).toMatchObject({ requiresNames: ["Python", "Node.js"], unlocks: [] });
    // "rest" and "tailwind" are not icon keys: they fall back to the neutral glyph.
    expect(rest?.iconName).toBeNull();
    expect(map.skills.find((skill) => skill.id === "react")?.questCount).toBe(2);
  });

  it("uses an icon override from the data and ignores unknown names", () => {
    const derived = deriveSkillMap([
      {
        id: "tools",
        name: "Tools",
        icon: "devops",
        skills: [
          { id: "a", name: "A", rank: "mastered", icon: "docker" },
          { id: "b", name: "B", rank: "mastered", icon: "nope" },
        ],
      },
    ]);
    expect(derived.branches[0].iconName).toBe("devops");
    expect(derived.skills.map((skill) => skill.iconName)).toEqual(["docker", null]);
  });

  it("links start to hubs, hubs to root skills and prerequisites to skills", () => {
    const links = skillMapLinks(map).map((link) => `${link.from}>${link.to}`);
    expect(links).toEqual([
      "@start>@hub-frontend",
      "@start>@hub-backend",
      "@hub-frontend>html-css",
      "html-css>javascript",
      "javascript>typescript",
      "typescript>react",
      "react>nextjs",
      "html-css>tailwind",
      "@hub-backend>python",
      "python>fastapi",
      "@hub-backend>nodejs",
      "python>rest",
      "nodejs>rest",
      "@hub-backend>sql",
      "sql>postgres",
    ]);
  });

  it("orders focus as start, then each hub followed by its skills", () => {
    expect(focusOrder(map)).toEqual([
      START_ID,
      "@hub-frontend",
      ...frontEnd.skills.map((skill) => skill.id),
      "@hub-backend",
      ...backEnd.skills.map((skill) => skill.id),
    ]);
  });
});

describe("connector paths", () => {
  it("draws a straight spoke from the start node", () => {
    expect(radialEdgePath({ r: 0, a: 0 }, { r: 130, a: -Math.PI / 2 })).toBe("M0,0L0,-130");
  });

  it("runs out along the parent's ray, around the mid ring, then out to the child", () => {
    const d = radialEdgePath({ r: 130, a: 0 }, { r: 224, a: Math.PI / 2 });
    // Ring radius: parent radius + half a step.
    const ring = 130 + CONSTELLATION.step / 2;
    expect(d).toBe(`M130,0L${ring},0A${ring},${ring} 0 0 1 0,${ring}L0,224`);
    // Sweeping the other way flips the sweep flag.
    expect(radialEdgePath({ r: 130, a: 0 }, { r: 224, a: -Math.PI / 2 })).toContain(" 0 0 0 ");
  });

  it("skips the arc when parent and child share an angle", () => {
    expect(radialEdgePath({ r: 130, a: 0 }, { r: 224, a: 0 })).toBe(
      `M130,0L${130 + CONSTELLATION.step / 2},0L224,0`,
    );
  });

  it("turns on a given ring, for a parent whose row is staggered over lanes", () => {
    expect(radialEdgePath({ r: 130, a: 0 }, { r: 400, a: Math.PI / 2 }, 300)).toBe(
      "M130,0L300,0A300,300 0 0 1 0,300L0,400",
    );
  });

  it("tells which points a radial connector passes", () => {
    const from = { r: 100, a: 0 };
    const to = { r: 300, a: 1 };
    const hits = (at: { r: number; a: number }) => radialEdgeHits(from, to, 200, at, 10);
    // On the first leg, the arc and the last leg.
    expect(hits({ r: 150, a: 0 })).toBe(true);
    expect(hits({ r: 195, a: 0.5 })).toBe(true);
    expect(hits({ r: 250, a: 1 })).toBe(true);
    // Inside the arc, past both ends, and off to the side.
    expect(hits({ r: 150, a: 0.5 })).toBe(false);
    expect(hits({ r: 320, a: 1 })).toBe(false);
    expect(hits({ r: 200, a: 1.2 })).toBe(false);
    // The spoke from the start node.
    expect(radialEdgeHits({ r: 0, a: 0 }, to, 0, { r: 150, a: 1 }, 10)).toBe(true);
    expect(radialEdgeHits({ r: 0, a: 0 }, to, 0, { r: 150, a: 0 }, 10)).toBe(false);
  });

  it("steps a World tree connector through its corners, dropping repeated ones", () => {
    const at = (x: number, y: number) => ({ x, y });
    expect(steppedPath([at(0, 0), at(0, 65), at(-120, 65), at(-120, 130)])).toBe(
      "M0,0V65H-120V130",
    );
    expect(steppedPath([at(40, 130), at(40, 130), at(90.04, 130)])).toBe("M40,130H90");
  });
});

describe("node sizes", () => {
  it("makes hubs read as categories: about 1.5x a skill's disc, the start node the largest", () => {
    const { radius } = SKILL_MAP_METRICS;
    expect(radius.hub / radius.skill).toBeGreaterThanOrEqual(1.35);
    expect(radius.hub / radius.skill).toBeLessThanOrEqual(1.5);
    expect(radius.start).toBeGreaterThan(radius.hub);
    expect(drawnRadius("start")).toBeGreaterThan(drawnRadius("hub"));
    expect(drawnRadius("hub")).toBeGreaterThan(drawnRadius("skill"));
    // The halo (and so the emblem reach) grows with the crest's rune ring.
    expect(haloRadius("hub")).toBe(radius.hub + SKILL_MAP_METRICS.hubCrest + 9);
    // A hub is at least 44 px across at the default scale.
    expect(radius.hub * 2).toBeGreaterThanOrEqual(44);
  });

  it("draws a pointy-topped hexagon for a hub's crest", () => {
    expect(hexagonPath(10)).toBe("M0,-10L8.7,-5L8.7,5L0,10L-8.7,5L-8.7,-5Z");
  });

  it("keeps every node clear of every other in both layouts", () => {
    const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
    for (const layout of [layoutConstellation(map), layoutWorldTree(map)]) {
      const nodes = Object.entries(layout.positions).map(([id, at]) => ({
        id,
        at,
        r: outerRadius(id === START_ID ? "start" : id.startsWith("@hub-") ? "hub" : "skill"),
      }));
      for (const a of nodes) {
        for (const b of nodes) {
          if (a.id >= b.id) continue;
          const gap = Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) - a.r - b.r;
          expect(gap, `${layout.kind}: ${a.id} / ${b.id}`).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("bounding boxes", () => {
  it("fits boxes with padding", () => {
    expect(
      fitBoxes(
        [
          { x: 0, y: 0, width: 10, height: 10 },
          { x: -5, y: 20, width: 10, height: 5 },
        ],
        2,
      ),
    ).toEqual({ x: -7, y: -2, width: 19, height: 29 });
  });

  it("includes a skill's ring and its label below, or a label above", () => {
    const { fontSize, labelGap, charWidth } = SKILL_MAP_METRICS;
    const outer = outerRadius("skill");
    const below = nodeBox("skill", { x: 0, y: 0, label: "below" }, "Prompt engineering");
    const width = 18 * charWidth.skill * fontSize.skill;
    expect(below.width).toBeCloseTo(width, 0);
    expect(below.y).toBeCloseTo(-outer, 0);
    expect(below.y + below.height).toBeCloseTo(outer + labelGap + fontSize.skill * 1.05, 0);
    const above = nodeBox("hub", { x: 10, y: 0, label: "above" }, "AI");
    // A short label never makes the box narrower than the disc.
    expect(above.width).toBeCloseTo(outerRadius("hub") * 2, 0);
    expect(above.y + above.height).toBeCloseTo(outerRadius("hub"), 0);
  });

  it("anchors side labels beside the ring, reading away from the node", () => {
    const outer = outerRadius("skill");
    const right = labelAnchor("skill", { x: 0, y: 0, label: "right" });
    expect(right).toMatchObject({ textAnchor: "start" });
    expect(right.x).toBeGreaterThan(outer);
    const left = labelBox("skill", { x: 0, y: 0, label: "left" }, "Git");
    expect(left.x + left.width).toBeLessThan(-outer);
    // Vertically centred on the node.
    expect(left.y + left.height / 2).toBeCloseTo(0, 0);
    expect(labelAnchor("skill", { x: 0, y: 0, label: "below" }).y).toBeGreaterThan(outer);
    expect(labelAnchor("hub", { x: 0, y: 0, label: "above" }).y).toBeLessThan(-outerRadius("hub"));
  });
});

describe("placeLabels", () => {
  it("takes the preferred side when it is clear", () => {
    const positions = placeLabels([
      { id: "a", kind: "skill", x: 0, y: 0, text: "Alpha", prefer: ["below"] },
      { id: "b", kind: "skill", x: 300, y: 0, text: "Beta", prefer: ["above"] },
    ]);
    expect(positions.a.label).toBe("below");
    expect(positions.b.label).toBe("above");
  });

  it("moves a label off a node that sits where it would go", () => {
    // B sits right under A, where A's label would be.
    const positions = placeLabels([
      { id: "a", kind: "skill", x: 0, y: 0, text: "Prompt engineering", prefer: ["below"] },
      { id: "b", kind: "skill", x: 0, y: 60, text: "B", prefer: ["below"] },
    ]);
    expect(positions.a.label).not.toBe("below");
    expect(positions.b.label).toBe("below");
  });

  it("lets an earlier label step aside for a later one that has only one clear side", () => {
    // Discs shut A in on the left, the right and below, and the other label wants the spot above
    // A first.
    const positions = placeLabels([
      { id: "up", kind: "skill", x: 0, y: -92, text: "Upstairs", prefer: ["below"] },
      { id: "left", kind: "skill", x: -70, y: 0, text: "L", prefer: ["below"] },
      { id: "right", kind: "skill", x: 70, y: 0, text: "R", prefer: ["below"] },
      { id: "down", kind: "skill", x: 0, y: 70, text: "D", prefer: ["below"] },
      { id: "a", kind: "skill", x: 0, y: 0, text: "A", prefer: ["below"] },
    ]);
    expect(positions.a.label).toBe("above");
    expect(positions.up.label).not.toBe("below");
  });

  it("moves a label off another label", () => {
    const positions = placeLabels([
      { id: "a", kind: "skill", x: 0, y: 0, text: "A long name", prefer: ["right"] },
      { id: "b", kind: "skill", x: 180, y: 0, text: "Other", prefer: ["left"] },
    ]);
    expect(positions.a.label).toBe("right");
    expect(positions.b.label).not.toBe("left");
  });
});

/**
 * Every collision in a layout: a label over another node's disc and ring, or two labels
 * overlapping, as "<id> label hits <id>" strings.
 */
function labelCollisions(map: ReturnType<typeof deriveSkillMap>, layout: SkillMapLayout) {
  const nodes = nodeLabels(map);
  const boxes = nodes.map((node) => labelBox(node.kind, layout.positions[node.id], node.label));
  const problems: string[] = [];
  nodes.forEach((node, i) => {
    nodes.forEach((other, j) => {
      if (i === j) return;
      if (boxHitsCircle(boxes[i], layout.positions[other.id], outerRadius(other.kind))) {
        problems.push(`${node.id} label hits ${other.id}`);
      }
      if (j > i && boxesOverlap(boxes[i], boxes[j])) {
        problems.push(`${node.id} label overlaps the ${other.id} label`);
      }
    });
  });
  return problems;
}

describe("labels never cover nodes or other labels", () => {
  const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);

  it("in the Constellation, including the diagonal AI dev chain", () => {
    const layout = layoutConstellation(map);
    expect(labelCollisions(map, layout)).toEqual([]);
  });

  it("in the Constellation, along a one-wide diagonal chain", () => {
    const chainMap = deriveSkillMap(fourBranches);
    const layout = layoutConstellation(chainMap);
    expect(labelCollisions(chainMap, layout)).toEqual([]);
  });

  it("in the World tree", () => {
    expect(labelCollisions(map, layoutWorldTree(map))).toEqual([]);
  });

  it.each([
    ["the Constellation", layoutConstellation(map)],
    ["the World tree", layoutWorldTree(map)],
  ])("would collide with every label on one side in %s, so the check is meaningful", (_, l) => {
    const allRight = Object.fromEntries(
      Object.entries(l.positions).map(([id, placement]) => [id, { ...placement, label: "right" }]),
    ) as SkillMapLayout["positions"];
    expect(labelCollisions(map, { ...l, positions: allRight })).not.toEqual([]);
  });
});

/** Distance of a node from the start node. */
function radiusIn(layout: SkillMapLayout, id: string) {
  return Math.hypot(layout.positions[id].x, layout.positions[id].y);
}

/** Angle of a node from the start node, in degrees. */
function angleIn(layout: SkillMapLayout, id: string) {
  return (Math.atan2(layout.positions[id].y, layout.positions[id].x) * 180) / Math.PI;
}

/** The angle between two directions, in degrees, the short way round. */
function angleBetween(a: number, b: number) {
  const turn = Math.abs(a - b) % 360;
  return Math.min(turn, 360 - turn);
}

/**
 * Points along a connector drawn by {@link radialEdgePath} or {@link steppedPath}, about 4 units
 * apart.
 */
function pointsAlong(d: string) {
  const [start, ...rest] = d.slice(1).split(/(?=[LAHV])/);
  const pair = (text: string) => text.split(",").map(Number) as [number, number];
  let from = pair(start);
  const points = [from];
  for (const part of rest) {
    const to: [number, number] = part.startsWith("H")
      ? [Number(part.slice(1)), from[1]]
      : part.startsWith("V")
        ? [from[0], Number(part.slice(1))]
        : pair(part.slice(1).split(" ").pop()!);
    const arc = part.startsWith("A");
    const radius = Math.hypot(...to);
    const a1 = Math.atan2(from[1], from[0]);
    // Around the origin, the short way.
    const sweep =
      ((((Math.atan2(to[1], to[0]) - a1) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const length = arc ? Math.abs(sweep) * radius : Math.hypot(to[0] - from[0], to[1] - from[1]);
    const steps = Math.max(1, Math.ceil(length / 4));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      points.push(
        arc
          ? [radius * Math.cos(a1 + sweep * t), radius * Math.sin(a1 + sweep * t)]
          : [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t],
      );
    }
    from = to;
  }
  return points;
}

/** Every connector drawn across the disc of a node it does not join, as "<from>><to> hits <id>". */
function connectorCollisions(map: ReturnType<typeof deriveSkillMap>, layout: SkillMapLayout) {
  return layout.edges.flatMap((edge) => {
    const points = pointsAlong(edge.d);
    return nodeLabels(map)
      .filter(({ id, kind }) => {
        if (id === edge.from || id === edge.to) return false;
        const { x, y } = layout.positions[id];
        return points.some(([px, py]) => Math.hypot(px - x, py - y) < drawnRadius(kind));
      })
      .map(({ id }) => `${edge.from}>${edge.to} hits ${id}`);
  });
}

/** Every problem in a layout: touching nodes, covered labels and crossed nodes. */
function problemsIn(map: ReturnType<typeof deriveSkillMap>, layout: SkillMapLayout) {
  const nodes = nodeLabels(map);
  const touching = nodes.flatMap((a, i) =>
    nodes.slice(i + 1).flatMap((b) => {
      const [p, q] = [layout.positions[a.id], layout.positions[b.id]];
      const gap = Math.hypot(p.x - q.x, p.y - q.y) - outerRadius(a.kind) - outerRadius(b.kind);
      return gap > 0 ? [] : [`${a.id} touches ${b.id}`];
    }),
  );
  return [...touching, ...labelCollisions(map, layout), ...connectorCollisions(map, layout)];
}

describe("layoutConstellation", () => {
  const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
  const layout = layoutConstellation(map);

  it("puts the start node at the origin and the hubs on one ring around it, clockwise", () => {
    expect(layout.positions[START_ID]).toMatchObject({ x: 0, y: 0 });
    const hubs = map.branches.map((branch) => branch.nodeId);
    for (const id of hubs) {
      expect(radiusIn(layout, id)).toBeCloseTo(CONSTELLATION.hubRadius, 0);
    }
    expect(angleIn(layout, hubs[0])).toBeCloseTo(CONSTELLATION.firstHubDeg, 0);
    const turns = hubs.map((id) => (angleIn(layout, id) - angleIn(layout, hubs[0]) + 360) % 360);
    expect(turns).toEqual([...turns].sort((a, b) => a - b));
  });

  it("keeps every branch in its own slice, each row further out than the one before", () => {
    for (const branch of map.branches) {
      const skills = map.skills.filter((skill) => skill.branchId === branch.id);
      const hubAngle = angleIn(layout, branch.nodeId);
      for (const skill of skills) {
        const angle = angleIn(layout, skill.id);
        // Less than a third of the circle in all, for the widest branch.
        expect(angleBetween(angle, hubAngle), skill.id).toBeLessThan(60);
        for (const other of skills.filter(({ depth }) => depth === skill.depth + 1)) {
          expect(radiusIn(layout, other.id) - radiusIn(layout, skill.id)).toBeGreaterThan(
            CONSTELLATION.step - 1,
          );
        }
      }
    }
  });

  it("puts hub labels on the side facing the start node", () => {
    for (const branch of map.branches) {
      const { y, label } = layout.positions[branch.nodeId];
      expect(label, branch.id).toBe(y > 0 ? "above" : "below");
    }
  });

  it("keeps the approved spacing for a small map of four branches", () => {
    const small = deriveSkillMap(fourBranches);
    const four = layoutConstellation(small);
    const hubs = small.branches.map((branch) => branch.nodeId);
    expect(hubs.map((id) => Math.round(angleIn(four, id)))).toEqual([-135, -45, 45, 135]);
    expect(hubs.map((id) => four.positions[id].label)).toEqual([
      "below",
      "below",
      "above",
      "above",
    ]);
    for (const id of hubs) expect(radiusIn(four, id)).toBeCloseTo(CONSTELLATION.hubRadius, 0);
    for (const skill of small.skills) {
      expect(radiusIn(four, skill.id)).toBeCloseTo(
        CONSTELLATION.hubRadius + skill.depth * CONSTELLATION.step,
        0,
      );
      const hubAngle = angleIn(four, hubNodeId(skill.branchId));
      expect(angleBetween(angleIn(four, skill.id), hubAngle)).toBeLessThanOrEqual(
        CONSTELLATION.wedgeDeg / 2 + 0.1,
      );
    }
    // A one-wide branch runs straight out along its hub's ray.
    expect(Math.round(angleIn(four, "langgraph"))).toBe(135);
  });

  it("never runs a connector through a node it does not join", () => {
    expect(connectorCollisions(map, layout)).toEqual([]);
    // The check does see a hit: the same map with a node moved onto a spoke.
    const spoke = layout.positions[map.branches[0].nodeId];
    const moved = { ...layout.positions["git"], x: spoke.x / 2, y: spoke.y / 2 };
    expect(
      connectorCollisions(map, { ...layout, positions: { ...layout.positions, git: moved } }),
    ).toContain(`@start>${map.branches[0].nodeId} hits git`);
  });

  it("is roomy: every node keeps its clearance from the others and from their connectors", () => {
    const { clearance } = CONSTELLATION;
    const nodes = nodeLabels(map).map((node) => ({
      ...node,
      at: layout.positions[node.id],
      r: outerRadius(node.kind) + clearance[node.kind],
    }));
    nodes.forEach((a, i) => {
      for (const b of nodes.slice(i + 1)) {
        const gap = Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) - a.r - b.r;
        expect(gap, `${a.id} / ${b.id}`).toBeGreaterThan(0);
      }
    });
    for (const edge of layout.edges) {
      const points = pointsAlong(edge.d);
      for (const { id, at, r } of nodes) {
        if (id === edge.from || id === edge.to) continue;
        const nearest = Math.min(...points.map(([x, y]) => Math.hypot(x - at.x, y - at.y)));
        // A hair less: the path data is rounded.
        expect(nearest, `${edge.from}>${edge.to} / ${id}`).toBeGreaterThan(r - 0.2);
      }
    }
    // The spacing the owner picked (#78): neighbouring skills at least 100 units apart.
    const skills = nodes.filter(({ kind }) => kind === "skill");
    const closest = skills.map((a) =>
      Math.min(
        ...skills.filter((b) => b !== a).map((b) => Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y)),
      ),
    );
    expect(Math.min(...closest)).toBeGreaterThan(100);
  });

  it("stays compact: every first row near its hub, no branch pushed out by another", () => {
    const { hubRadius, step, laneGap, maxLanes } = CONSTELLATION;
    for (const branch of map.branches) {
      const first = map.skills.filter((skill) => skill.branchId === branch.id && skill.depth === 1);
      const radii = first.map((skill) => radiusIn(layout, skill.id));
      // The lane nearest the hub is within half a step of the approved ring.
      expect(Math.min(...radii), branch.id).toBeLessThan(hubRadius + step * 1.5);
      expect(Math.max(...radii), branch.id).toBeLessThan(
        hubRadius + step * 1.5 + laneGap * (maxLanes - 1),
      );
    }
  });

  it("is deterministic and leaves the map alone", () => {
    const again = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
    expect(layoutConstellation(again)).toEqual(layout);
    expect(again).toEqual(map);
  });

  it("runs a connector that skips rings straight out through the rings in between", () => {
    // A child two rings out from its parent: one arc at the parent's mid ring, then a straight
    // leg; no second arc on the ring it passes.
    const d = radialEdgePath({ r: 224, a: 0 }, { r: 412, a: 0.2 });
    expect(d.match(/A/g)).toHaveLength(1);
    const lastLeg = d
      .slice(d.lastIndexOf("L") + 1)
      .split(",")
      .map(Number);
    expect(Math.hypot(lastLeg[0], lastLeg[1])).toBeCloseTo(412, 0);
  });

  it("draws one arc connector per link and fits every node in the bounds", () => {
    expect(layout.edges).toHaveLength(skillMapLinks(map).length);
    expect(layout.edges.find((edge) => edge.from === START_ID)?.d).toMatch(/^M0,0L/);
    expect(
      layout.edges.filter((edge) => edge.from !== START_ID).every((edge) => edge.d.includes("L")),
    ).toBe(true);
    const { bounds } = layout;
    for (const [id, placement] of Object.entries(layout.positions)) {
      const kind = id === START_ID ? "start" : id.startsWith("@hub-") ? "hub" : "skill";
      const r = SKILL_MAP_METRICS.radius[kind];
      expect(placement.x - r, id).toBeGreaterThan(bounds.x);
      expect(placement.x + r, id).toBeLessThan(bounds.x + bounds.width);
      expect(placement.y - r, id).toBeGreaterThan(bounds.y);
      expect(placement.y + r, id).toBeLessThan(bounds.y + bounds.height);
    }
  });

  it("narrows the wedges when there are more than four branches", () => {
    const six = deriveSkillMap(
      Array.from({ length: 6 }, (_, index) => ({
        id: `b${index}`,
        name: `B${index}`,
        skills: [
          { id: `b${index}-x`, name: `X${index}`, rank: "mastered" as const },
          { id: `b${index}-y`, name: `Y${index}`, rank: "mastered" as const },
          { id: `b${index}-z`, name: `Z${index}`, rank: "mastered" as const },
        ],
      })),
    );
    const sixLayout = layoutConstellation(six);
    const angles = ["b0-x", "b0-z"].map((id) =>
      Math.atan2(sixLayout.positions[id].y, sixLayout.positions[id].x),
    );
    // 360 / 6 = 60 degree sectors: a branch may use at most 54 degrees.
    expect(Math.abs(angles[1] - angles[0]) * (180 / Math.PI)).toBeLessThanOrEqual(54);
  });
});

describe("layoutConstellation growing to fit", () => {
  it.each([
    ["one branch", [crowdedBranch("a", 12, 9)]],
    ["two branches", [crowdedBranch("a", 1, 15), crowdedBranch("b", 8)]],
    ["four crowded branches", ["a", "b", "c", "d"].map((id) => crowdedBranch(id, 10, 10))],
    [
      "a crowded branch among sparse ones",
      [crowdedBranch("a", 14), ...["b", "c", "d", "e"].map((id) => crowdedBranch(id, 1))],
    ],
    ["more hubs than the ring holds", [..."abcdefghijkl"].map((id) => crowdedBranch(id, 2))],
  ])("finds room for %s", (_, tree) => {
    const map = deriveSkillMap(tree);
    expect(problemsIn(map, layoutConstellation(map))).toEqual([]);
  });

  it("staggers a crowded row over lanes and moves the next row past them", () => {
    const map = deriveSkillMap([crowdedBranch("a", 16, 2), ...fourBranches.slice(1)]);
    const layout = layoutConstellation(map);
    const roots = map.skills.filter(({ id }) => id.startsWith("a-root"));
    const radii = roots.map(({ id }) => radiusIn(layout, id));
    const lanes = new Set(radii.map((r) => Math.round(r / 4)));
    expect(lanes.size).toBeGreaterThan(1);
    expect(lanes.size).toBeLessThanOrEqual(CONSTELLATION.maxLanes);
    expect(radiusIn(layout, "a-child-0")).toBeGreaterThan(
      Math.max(...radii) + CONSTELLATION.step - 1,
    );
    // The sparse branches keep the approved rings.
    expect(radiusIn(layout, "git")).toBeCloseTo(CONSTELLATION.hubRadius + CONSTELLATION.step, 0);
    expect(radiusIn(layout, "langgraph")).toBeCloseTo(
      CONSTELLATION.hubRadius + CONSTELLATION.step * 4,
      0,
    );
  });

  it("gives a crowded branch a wider slice of the circle", () => {
    const tree = [
      crowdedBranch("a", 14),
      ...["b", "c", "d", "e"].map((id) => crowdedBranch(id, 1)),
    ];
    const layout = layoutConstellation(deriveSkillMap(tree));
    const at = (id: string) => angleIn(layout, hubNodeId(id));
    expect(angleBetween(at("a"), at("b"))).toBeGreaterThan(angleBetween(at("b"), at("c")) + 10);
  });

  it("pushes the hub ring out when the hubs themselves do not fit", () => {
    const layout = layoutConstellation(
      deriveSkillMap([..."abcdefghijkl"].map((id) => crowdedBranch(id, 2))),
    );
    expect(radiusIn(layout, hubNodeId("a"))).toBeGreaterThan(CONSTELLATION.hubRadius);
  });
});

describe("layoutWorldTree", () => {
  const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
  const layout = layoutWorldTree(map);
  const { row, column, firstColumn, hubY, firstRow, busY } = WORLD_TREE;

  it("puts the start node at the top, centred over a row of hubs, with their labels above", () => {
    expect(layout.positions[START_ID]).toEqual({ x: 0, y: 0, label: "above" });
    const hubs = map.branches.map((branch) => layout.positions[branch.nodeId]);
    for (const hub of hubs) expect(hub).toMatchObject({ y: hubY, label: "above" });
    // Side by side in data order, the start node midway between the first and the last.
    const xs = hubs.map((hub) => hub.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(xs[0] + xs.at(-1)!).toBeCloseTo(0, 0);
    // Every other node is below the hubs, its label below it.
    for (const skill of map.skills) {
      const at = layout.positions[skill.id];
      expect(at.y, skill.id).toBeGreaterThanOrEqual(hubY + firstRow);
      expect(at.label, skill.id).toBe("below");
    }
  });

  it("hangs each branch off its trunk to the right, one column per depth", () => {
    for (const skill of map.skills) {
      const trunk = layout.positions[hubNodeId(skill.branchId)].x;
      expect(layout.positions[skill.id].x, skill.id).toBeCloseTo(
        trunk + firstColumn + (skill.depth - 1) * column,
        0,
      );
    }
    // Data order from top to bottom, for the skills on the hub and for any skill's children.
    const siblings = [
      ...map.branches.map((branch) =>
        map.skills.filter((s) => s.branchId === branch.id && s.depth === 1).map(({ id }) => id),
      ),
      ...map.skills.map((skill) => skill.unlocks),
    ];
    for (const ids of siblings) {
      const ys = ids.map((id) => layout.positions[id].y);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));
    }
  });

  it("is tidy: leaves on consecutive rows, a parent at the mean row of its children", () => {
    for (const branch of map.branches) {
      const skills = map.skills.filter((skill) => skill.branchId === branch.id);
      const leaves = skills
        .filter((skill) => skill.unlocks.length === 0)
        .map((skill) => layout.positions[skill.id].y)
        .sort((a, b) => a - b);
      expect(leaves).toEqual(leaves.map((_, index) => hubY + firstRow + index * row));
      for (const skill of skills.filter(({ unlocks }) => unlocks.length > 0)) {
        const ys = skill.unlocks.map((id) => layout.positions[id].y);
        const mean = ys.reduce((sum, y) => sum + y, 0) / ys.length;
        expect(layout.positions[skill.id].y, skill.id).toBeCloseTo(mean, 0);
      }
    }
  });

  it("keeps the branches in separate columns, labels included", () => {
    const spans = map.branches.map((branch) =>
      fitBoxes(
        nodeLabels(map)
          .filter(({ id }) => id === branch.nodeId || branch.skillIds.includes(id))
          .map(({ id, kind, label }) => nodeBox(kind, layout.positions[id], label)),
      ),
    );
    spans.slice(1).forEach((span, i) => {
      const gap = span.x - (spans[i].x + spans[i].width);
      expect(Math.abs(gap - WORLD_TREE.branchGap)).toBeLessThan(1);
    });
  });

  it("draws the bus, the trunks and the elbows, and never through another node", () => {
    expect(layout.edges).toHaveLength(skillMapLinks(map).length);
    /** A connector's path. */
    const path = (from: string, to: string) =>
      layout.edges.find((edge) => edge.from === from && edge.to === to)?.d;
    const at = layout.positions;
    const hub = at["@hub-devops"];
    const root = at["automated-testing"];
    const parent = at["unit-testing"];
    const child = at["vitest"];
    expect(path(START_ID, "@hub-devops")).toBe(`M0,0V${busY}H${hub.x}V${hubY}`);
    expect(path("@hub-devops", "automated-testing")).toBe(`M${hub.x},${hubY}V${root.y}H${root.x}`);
    const [, turn] = path("unit-testing", "vitest")!.match(/H([-\d.]+)V/)!;
    expect(path("unit-testing", "vitest")).toBe(
      `M${parent.x},${parent.y}H${turn}V${child.y}H${child.x}`,
    );
    // It turns between the two columns, clear of both.
    expect(Number(turn)).toBeGreaterThan(parent.x + outerRadius("skill"));
    expect(Number(turn)).toBeLessThan(child.x - outerRadius("skill"));
    expect(connectorCollisions(map, layout)).toEqual([]);
    // The check does see a hit: the same map with a node moved onto the trunk.
    const moved = { ...at, git: { ...at.git, x: hub.x, y: hubY + 100 } };
    expect(connectorCollisions(map, { ...layout, positions: moved })).toContain(
      "@hub-devops>automated-testing hits git",
    );
  });

  it("places a skill with several prerequisites by the deepest one and draws all its lines", () => {
    const tree: SkillTreeBranchInput[] = [
      backEnd,
      {
        id: "long",
        name: "Long",
        skills: [
          { id: "a", name: "A", rank: "mastered" },
          { id: "b", name: "B", rank: "mastered", requires: ["a"] },
          { id: "c", name: "C", rank: "mastered", requires: ["b"] },
          { id: "c2", name: "C2", rank: "mastered", requires: ["b"] },
          { id: "z", name: "Z", rank: "mastered" },
          // From the first column past the second and third, and from the bottom row up.
          { id: "d", name: "D", rank: "mastered", requires: ["a", "z", "c"] },
        ],
      },
    ];
    const multi = deriveSkillMap(tree);
    const result = layoutWorldTree(multi);
    const at = result.positions;
    // Two prerequisites as deep: the first one listed.
    expect(at["rest"].x).toBeCloseTo(at["python"].x + column, 3);
    expect((at["fastapi"].y + at["rest"].y) / 2).toBeCloseTo(at["python"].y, 0);
    // One deeper than the others: in the next column, on its row.
    expect(at["d"].x).toBeCloseTo(at["c"].x + column, 3);
    expect(at["d"].y).toBe(at["c"].y);
    expect(result.edges.map(({ from, to }) => `${from}>${to}`)).toEqual(
      expect.arrayContaining(["python>rest", "nodejs>rest", "a>d", "z>d", "c>d"]),
    );
    for (const edge of result.edges) {
      const points = pointsAlong(edge.d);
      const { x, y } = at[edge.to];
      expect(points[0], edge.d).toEqual([at[edge.from].x, at[edge.from].y]);
      expect(points.at(-1)![0], edge.d).toBeCloseTo(x, 3);
      expect(points.at(-1)![1], edge.d).toBeCloseTo(y, 3);
    }
    expect(problemsIn(multi, result)).toEqual([]);
  });

  it.each([
    ["no skills", [{ id: "empty", name: "Empty", skills: [] }, frontEnd]],
    ["one branch", [crowdedBranch("a", 12, 9)]],
    ["many branches", [..."abcdefghijkl"].map((id) => crowdedBranch(id, 2, 1))],
    ["a small map", fourBranches],
  ])("has no collisions with %s", (_, tree: SkillTreeBranchInput[]) => {
    const other = deriveSkillMap(tree);
    expect(problemsIn(other, layoutWorldTree(other))).toEqual([]);
  });

  it("fits every node and label in its bounds, the start label at the top", () => {
    const { bounds } = layout;
    for (const { id, kind, label } of nodeLabels(map)) {
      const box = nodeBox(kind, layout.positions[id], label);
      expect(box.x, id).toBeGreaterThan(bounds.x);
      expect(box.y, id).toBeGreaterThan(bounds.y);
      expect(box.x + box.width, id).toBeLessThan(bounds.x + bounds.width);
      expect(box.y + box.height, id).toBeLessThan(bounds.y + bounds.height);
    }
    const startLabel = labelBox("start", layout.positions[START_ID], "Start");
    expect(startLabel.y - bounds.y).toBeCloseTo(SKILL_MAP_METRICS.padding, 0);
  });
});

describe("treeCardOverhang", () => {
  it("ends every card left of its node's children, labels included", () => {
    const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
    const { positions } = layoutWorldTree(map);
    const nodes = new Map(nodeLabels(map).map((node) => [node.id, node]));
    for (const { from, to } of skillMapLinks(map)) {
      const child = nodes.get(to)!;
      const box = nodeBox(child.kind, positions[to], child.label);
      const right = positions[from].x + treeCardOverhang(nodes.get(from)!.kind);
      // To the right of the card, or (a hub under the start node) past its left edge.
      const clear = box.x > right || box.x + box.width < right - 320;
      expect(clear, `${from} card over ${to}`).toBe(true);
    }
  });
});

describe("buildSkillMap", () => {
  it("counts quests and lays out both layouts without mutating the input", () => {
    const tree = structuredClone([frontEnd]);
    const data = buildSkillMap(tree, [
      makeProject({ tech: ["React", "TypeScript"] }),
      makeProject({ tech: ["react"] }),
    ]);
    expect(data.map.skills.find((skill) => skill.id === "react")?.questCount).toBe(2);
    expect(data.map.skills.find((skill) => skill.id === "nextjs")?.questCount).toBe(0);
    expect(data.layouts.constellation.kind).toBe("constellation");
    expect(data.layouts.tree.kind).toBe("tree");
    expect(tree).toEqual([frontEnd]);
  });
});

describe("pathToStart and isLinkOnPath", () => {
  const map = deriveSkillMap([frontEnd, backEnd]);

  it("follows every prerequisite back to the hub and the start node", () => {
    expect(pathToStart(map, "nextjs")).toEqual(
      new Set([
        "nextjs",
        "react",
        "typescript",
        "javascript",
        "html-css",
        "@hub-frontend",
        START_ID,
      ]),
    );
    expect(pathToStart(map, "rest")).toEqual(
      new Set(["rest", "python", "nodejs", "@hub-backend", START_ID]),
    );
  });

  it("lights a hub with the start node, the start node alone, and nothing for null", () => {
    expect(pathToStart(map, "@hub-backend")).toEqual(new Set(["@hub-backend", START_ID]));
    expect(pathToStart(map, START_ID)).toEqual(new Set([START_ID]));
    expect(pathToStart(map, null).size).toBe(0);
    expect(pathToStart(map, "ghost").size).toBe(0);
  });

  it("lights only the connectors with both ends on the path", () => {
    const path = pathToStart(map, "rest");
    const lit = skillMapLinks(map)
      .filter((link) => isLinkOnPath(link, path))
      .map((link) => `${link.from}>${link.to}`);
    expect(lit).toEqual([
      "@start>@hub-backend",
      "@hub-backend>python",
      "@hub-backend>nodejs",
      "python>rest",
      "nodejs>rest",
    ]);
  });
});

describe("labels", () => {
  it("joins names as prose", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["A"])).toBe("A");
    expect(joinNames(["A", "B"])).toBe("A and B");
    expect(joinNames(["A", "B", "C"])).toBe("A, B and C");
  });

  it("reads a node as name, rank and prerequisites", () => {
    expect(skillNodeLabel({ name: "React", rank: "mastered", requiresNames: ["TypeScript"] })).toBe(
      "React, Mastered, requires TypeScript",
    );
    expect(
      skillNodeLabel({ name: "REST APIs", rank: "mastered", requiresNames: ["Python", "Node.js"] }),
    ).toBe("REST APIs, Mastered, requires Python and Node.js");
    expect(skillNodeLabel({ name: "Git", rank: "proficient", requiresNames: [] })).toBe(
      "Git, Proficient",
    );
  });

  it("reads hubs with their skill count and the start node with its branch count", () => {
    expect(hubNodeLabel({ name: "Front end", skillIds: ["a", "b"] })).toBe(
      "Front end branch, 2 skills",
    );
    expect(hubNodeLabel({ name: "Solo", skillIds: ["a"] })).toBe("Solo branch, 1 skill");
    expect(startNodeLabel(4)).toBe("Start, 4 branches");
    expect(startNodeLabel(1)).toBe("Start, 1 branch");
  });
});

describe("rovingIndex", () => {
  it("moves with wrap-around and jumps with Home and End", () => {
    expect(rovingIndex("ArrowRight", 0, 3)).toBe(1);
    expect(rovingIndex("ArrowRight", 2, 3)).toBe(0);
    expect(rovingIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(rovingIndex("ArrowLeft", 2, 3)).toBe(1);
    expect(rovingIndex("Home", 2, 3)).toBe(0);
    expect(rovingIndex("End", 0, 3)).toBe(2);
  });

  it("treats the vertical arrows like the horizontal ones and ignores other keys", () => {
    expect(rovingIndex("ArrowDown", 0, 3)).toBe(1);
    expect(rovingIndex("ArrowUp", 0, 3)).toBe(2);
    expect(rovingIndex("Enter", 0, 3)).toBeNull();
    expect(rovingIndex("ArrowRight", 0, 0)).toBeNull();
  });

  it("treats an index outside the list as before the first item", () => {
    expect(rovingIndex("ArrowRight", -1, 3)).toBe(0);
    expect(rovingIndex("ArrowLeft", -1, 3)).toBe(2);
  });
});

describe("treeFocusTarget", () => {
  const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
  const { positions } = layoutWorldTree(map);
  /** Where a key leads from a node. */
  const go = (id: string, key: string) => treeFocusTarget(map, positions, `Arrow${key}`, id);
  const hubs = map.branches.map((branch) => branch.nodeId);

  it("goes down from the start node to the hubs, and along them", () => {
    expect(go(START_ID, "Down")).toBe(hubs[0]);
    expect(go(START_ID, "Right")).toBe(hubs[0]);
    expect(go(START_ID, "Up")).toBe(START_ID);
    expect(go(hubs[0], "Up")).toBe(START_ID);
    expect(go(hubs[0], "Right")).toBe(hubs[1]);
    expect(go(hubs[1], "Left")).toBe(hubs[0]);
    expect(go(hubs[0], "Left")).toBe(hubs[0]);
    expect(go(hubs.at(-1)!, "Right")).toBe(hubs.at(-1));
  });

  it("goes right to children, left to the parent, and up and down a column", () => {
    expect(go("@hub-devops", "Down")).toBe("cloud-infrastructure");
    expect(go("cloud-infrastructure", "Down")).toBe("delivery");
    expect(go("cloud-infrastructure", "Up")).toBe("@hub-devops");
    expect(go("automated-testing", "Down")).toBe("automated-testing");
    expect(go("automated-testing", "Right")).toBe("unit-testing");
    expect(go("unit-testing", "Right")).toBe("vitest");
    expect(go("vitest", "Right")).toBe("vitest");
    expect(go("vitest", "Left")).toBe("unit-testing");
    expect(go("automated-testing", "Left")).toBe("@hub-devops");
  });

  it("only ever moves in the direction of the arrow", () => {
    for (const id of focusOrder(map)) {
      const from = positions[id];
      const to = (key: string) => positions[go(id, key)!];
      expect(to("Down").y, id).toBeGreaterThanOrEqual(from.y);
      expect(to("Up").y, id).toBeLessThanOrEqual(from.y);
      expect(to("Left").x, id).toBeLessThanOrEqual(from.x);
      // Right from the start node is the way in, to the first hub.
      if (id !== START_ID) expect(to("Right").x, id).toBeGreaterThanOrEqual(from.x);
    }
  });

  it("reaches every node, jumps with Home and End and ignores other keys", () => {
    const reached = new Set([START_ID]);
    for (const id of reached) {
      for (const key of ["Up", "Down", "Left", "Right"]) reached.add(go(id, key)!);
    }
    expect([...reached].sort()).toEqual(focusOrder(map).sort());
    expect(treeFocusTarget(map, positions, "Home", "vitest")).toBe(START_ID);
    expect(treeFocusTarget(map, positions, "End", "vitest")).toBe(focusOrder(map).at(-1));
    expect(treeFocusTarget(map, positions, "a", "vitest")).toBeNull();
  });
});
