import { describe, expect, it } from "vitest";
import profileData from "@/data/profile.json";
import { makeExperience, makeProject } from "../../tests/fixtures";
import {
  CONSTELLATION,
  SKILL_MAP_METRICS,
  START_ID,
  TREE_CARD_OVERHANG,
  TREE_CARD_WIDTH,
  WORLD_TREE,
  buildSkillMap,
  computeDepths,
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
  reachFromStart,
  radialEdgePath,
  rovingIndex,
  skillMapLinks,
  skillNodeLabel,
  startNodeLabel,
  steppedPath,
  withoutBranches,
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

/** Two branches with skills that have several prerequisites, some far back in the chain. */
const multiBranches: SkillTreeBranchInput[] = [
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
      // From the first step past the second and third, and from another skill on the hub.
      { id: "d", name: "D", rank: "mastered", requires: ["a", "z", "c"] },
    ],
  },
];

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

describe("deriveSkillMap", () => {
  const map = deriveSkillMap(
    [frontEnd, backEnd],
    (name) => (name === "React" ? 2 : 0),
    (name) => (name === "React" ? 3 : 0),
  );

  it("derives branches with hub ids, depth and resolved icons", () => {
    expect(
      map.branches.map(({ id, nodeId, depth, iconName }) => [id, nodeId, depth, iconName]),
    ).toEqual([
      ["frontend", "@hub-frontend", 5, "frontend"],
      ["backend", "@hub-backend", 2, "backend"],
    ]);
  });

  it("derives each skill's prerequisites, unlocks, usage counts and icon", () => {
    const html = map.skills.find((skill) => skill.id === "html-css");
    expect(html).toMatchObject({
      branchId: "frontend",
      requires: [],
      unlocks: ["javascript", "tailwind"],
      depth: 1,
      iconName: "html-css",
    });
    const rest = map.skills.find((skill) => skill.id === "rest");
    expect(rest).toMatchObject({ requiresNames: ["Python", "Node.js"], unlocks: [] });
    // "rest" and "tailwind" are not icon keys: they fall back to the neutral glyph.
    expect(rest?.iconName).toBeNull();
    expect(map.skills.find((skill) => skill.id === "react")).toMatchObject({
      projectCount: 2,
      companyCount: 3,
    });
    expect(map.skills.find((skill) => skill.id === "html-css")).toMatchObject({
      projectCount: 0,
      companyCount: 0,
    });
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
    // Ring radius: a fixed distance out from the parent.
    const ring = 130 + CONSTELLATION.turn;
    expect(d).toBe(`M130,0L${ring},0A${ring},${ring} 0 0 1 0,${ring}L0,224`);
    // Sweeping the other way flips the sweep flag.
    expect(radialEdgePath({ r: 130, a: 0 }, { r: 224, a: -Math.PI / 2 })).toContain(" 0 0 0 ");
  });

  it("skips the arc when parent and child share an angle", () => {
    expect(radialEdgePath({ r: 130, a: 0 }, { r: 224, a: 0 })).toBe(
      `M130,0L${130 + CONSTELLATION.turn},0L224,0`,
    );
  });

  it("turns as often as told, to go around the skills in between", () => {
    const turns = [
      { ring: 200, a: Math.PI / 2 },
      { ring: 300, a: 0 },
    ];
    expect(radialEdgePath({ r: 130, a: 0 }, { r: 400, a: 0 }, turns)).toBe(
      "M130,0L200,0A200,200 0 0 1 0,200L0,300A300,300 0 0 0 300,0L400,0",
    );
    const past = (at: { r: number; a: number }) =>
      radialEdgeHits({ r: 130, a: 0 }, { r: 400, a: 0 }, turns, at, 10);
    expect(past({ r: 250, a: 0 })).toBe(false);
    expect(past({ r: 250, a: Math.PI / 2 })).toBe(true);
    expect(past({ r: 300, a: 0.5 })).toBe(true);
  });

  it("tells which points a radial connector passes", () => {
    const from = { r: 100, a: 0 };
    const to = { r: 300, a: 1 };
    const hits = (at: { r: number; a: number }) =>
      radialEdgeHits(from, to, [{ ring: 200, a: to.a }], at, 10);
    // On the first leg, the arc and the last leg.
    expect(hits({ r: 150, a: 0 })).toBe(true);
    expect(hits({ r: 195, a: 0.5 })).toBe(true);
    expect(hits({ r: 250, a: 1 })).toBe(true);
    // Inside the arc, past both ends, and off to the side.
    expect(hits({ r: 150, a: 0.5 })).toBe(false);
    expect(hits({ r: 320, a: 1 })).toBe(false);
    expect(hits({ r: 200, a: 1.2 })).toBe(false);
    // The spoke from the start node.
    expect(radialEdgeHits({ r: 0, a: 0 }, to, [], { r: 150, a: 1 }, 10)).toBe(true);
    expect(radialEdgeHits({ r: 0, a: 0 }, to, [], { r: 150, a: 0 }, 10)).toBe(false);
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
  it("makes hubs read as categories: about 1.8x a skill's disc, the start node the largest", () => {
    const { radius } = SKILL_MAP_METRICS;
    expect(radius.hub / radius.skill).toBeGreaterThanOrEqual(1.7);
    expect(radius.hub / radius.skill).toBeLessThanOrEqual(1.9);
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

/** Every pair of connectors that share no node but cross or run over each other. */
function edgeCrossings(layout: SkillMapLayout) {
  // Points are at most about 4 units apart, so where two lines meet each has a point within 3 of
  // the other's. A grid of 3-unit cells finds those without comparing every pair of points.
  const cell = 3;
  const seen = new Map<string, { edge: number; point: number[] }[]>();
  const meetings = new Set<string>();
  layout.edges.forEach((edge, index) => {
    const points = pointsAlong(edge.d);
    const cells = points.map(([x, y]) => [Math.floor(x / cell), Math.floor(y / cell)]);
    points.forEach(([x, y], i) => {
      for (const dx of [-1, 0, 1]) {
        for (const dy of [-1, 0, 1]) {
          for (const near of seen.get(`${cells[i][0] + dx},${cells[i][1] + dy}`) ?? []) {
            const other = layout.edges[near.edge];
            if (new Set([edge.from, edge.to, other.from, other.to]).size < 4) continue;
            if (Math.hypot(near.point[0] - x, near.point[1] - y) < cell) {
              meetings.add(`${other.from}>${other.to} x ${edge.from}>${edge.to}`);
            }
          }
        }
      }
    });
    points.forEach((point, i) => {
      const key = cells[i].join(",");
      seen.set(key, [...(seen.get(key) ?? []), { edge: index, point }]);
    });
  });
  return [...meetings];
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
  const { hubRadius, firstRing, step, laneGap, lanes } = CONSTELLATION;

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

  it("keeps the approved rings, each row further out than the one before", () => {
    for (const branch of map.branches) {
      const skills = map.skills.filter((skill) => skill.branchId === branch.id);
      for (const skill of skills) {
        const out = radiusIn(layout, skill.id) - (firstRing + (skill.depth - 1) * step);
        const leaf = skill.depth > 1 && skill.unlocks.length === 0;
        // On its ring, or for a skill nothing branches off, on one of its lanes.
        expect(out, skill.id).toBeGreaterThan(-0.2);
        expect(out, skill.id).toBeLessThan(leaf ? laneGap * (lanes - 1) + 0.2 : 0.2);
        for (const other of skills.filter(({ depth }) => depth === skill.depth + 1)) {
          const gap = radiusIn(layout, other.id) - radiusIn(layout, skill.id);
          expect(gap).toBeGreaterThan(
            (other.requires.includes(skill.id) ? step : step - laneGap * (lanes - 1)) - 1,
          );
        }
      }
    }
  });

  it("gives every skill on a hub at least rootArc along the first ring, however big the map (#84)", () => {
    const roots = map.skills
      .filter(({ depth }) => depth === 1)
      .map(({ id }) => angleIn(layout, id))
      .sort((a, b) => a - b);
    // Neighbours on the first ring, the last one wrapping round to the first.
    const gaps = roots.map((angle, i) => angleBetween(angle, roots[(i + 1) % roots.length]));
    for (const gap of gaps) {
      expect((gap * Math.PI * firstRing) / 180).toBeGreaterThanOrEqual(CONSTELLATION.rootArc - 0.5);
    }
  });

  it("keeps groups together: children side by side in their parent's slice, in data order", () => {
    /** Angle clockwise from a direction, between -180 and 180 degrees. */
    const from = (middle: number, id: string) => ((angleIn(layout, id) - middle + 540) % 360) - 180;
    /** A skill and everything that branches off it. */
    const family = (id: string): string[] => [
      id,
      ...map.skills.find((skill) => skill.id === id)!.unlocks.flatMap(family),
    ];
    for (const branch of map.branches) {
      const middle = angleIn(layout, branch.nodeId);
      const roots = map.skills.filter((s) => s.branchId === branch.id && s.depth === 1);
      for (const group of [roots.map(({ id }) => id), ...map.skills.map((s) => s.unlocks)]) {
        if (!group.some((id) => branch.skillIds.includes(id))) continue;
        // Each sibling's whole family comes before the next sibling's, clockwise.
        const spans = group.map((id) => family(id).map((member) => from(middle, member)));
        spans.slice(1).forEach((span, i) => {
          expect(Math.min(...span), group[i + 1]).toBeGreaterThan(Math.max(...spans[i]));
        });
      }
      for (const skill of map.skills.filter((s) => s.branchId === branch.id && s.unlocks.length)) {
        // The parent is in the middle of its children when they fill its slice.
        const angles = skill.unlocks.map((id) => from(middle, id));
        const at = from(middle, skill.id);
        expect(at, skill.id).toBeGreaterThanOrEqual(Math.min(...angles) - 0.1);
        expect(at, skill.id).toBeLessThanOrEqual(Math.max(...angles) + 0.1);
      }
      // All of it within the branch's own slice.
      const widest = Math.max(...branch.skillIds.map((id) => Math.abs(from(middle, id))));
      expect(widest, branch.id).toBeLessThan(60);
    }
  });

  it.each([
    ["the Constellation", layout],
    ["the World tree", layoutWorldTree(map)],
  ])("never crosses or overlaps two connectors that share no node in %s", (_, drawn) => {
    expect(edgeCrossings(drawn)).toEqual([]);
    // The check does see both: a connector laid over an unrelated one, and one across others.
    const [first] = drawn.edges.filter(
      ({ from, to }) => from === "unit-testing" && to === "vitest",
    );
    const other = drawn.edges.find(({ to }) => to === "react")!;
    expect(edgeCrossings({ ...drawn, edges: [first, { ...other, d: first.d }] })).toHaveLength(1);
    const { x, y } = drawn.positions["vitest"];
    const { x: px, y: py } = drawn.positions["unit-testing"];
    const [mx, my] = pointsAlong(first.d)[10];
    const across = `M${mx - (y - py)},${my + (x - px)}L${mx + (y - py)},${my - (x - px)}`;
    expect(edgeCrossings({ ...drawn, edges: [first, { ...other, d: across }] })).toHaveLength(1);
  });

  it("puts hub labels on the side facing the start node", () => {
    for (const branch of map.branches) {
      const { y, label } = layout.positions[branch.nodeId];
      expect(label, branch.id).toBe(y > 0 ? "above" : "below");
    }
  });

  it("keeps the approved rings and stays grouped for a small map", () => {
    const small = deriveSkillMap(fourBranches);
    const four = layoutConstellation(small);
    const hubs = small.branches.map((branch) => branch.nodeId);
    expect(Math.round(angleIn(four, hubs[0]))).toBe(-135);
    for (const id of hubs) expect(radiusIn(four, id)).toBeCloseTo(hubRadius, 0);
    const leaves = new Set(small.skills.filter((s) => !s.unlocks.length).map(({ id }) => id));
    for (const skill of small.skills) {
      const ring = firstRing + (skill.depth - 1) * step;
      const out = radiusIn(four, skill.id) - ring;
      expect(out, skill.id).toBeGreaterThan(-0.2);
      expect(out, skill.id).toBeLessThan(
        skill.depth > 1 && leaves.has(skill.id) ? laneGap + 0.2 : 0.2,
      );
      // No skill strays far from its hub, however much room there is.
      const hubAngle = angleIn(four, hubNodeId(skill.branchId));
      const slots = small.skills.filter((s) => s.branchId === skill.branchId && s.depth === 1);
      expect(angleBetween(angleIn(four, skill.id), hubAngle)).toBeLessThanOrEqual(
        slots.length * CONSTELLATION.maxSlotDeg,
      );
    }
    // A one-wide branch runs straight out along its hub's ray.
    expect(angleIn(four, "langgraph")).toBeCloseTo(angleIn(four, "@hub-ai-dev"), 0);
    expect(edgeCrossings(four)).toEqual([]);
  });

  it("places a skill with several prerequisites by the deepest one and draws all its lines", () => {
    const multi = deriveSkillMap(multiBranches);
    const drawn = layoutConstellation(multi);
    // Straight out from "c", its deepest prerequisite, on its own ring.
    expect(angleBetween(angleIn(drawn, "d"), angleIn(drawn, "c"))).toBeLessThan(0.5);
    expect(drawn.edges.map(({ from, to }) => `${from}>${to}`)).toEqual(
      skillMapLinks(multi).map(({ from, to }) => `${from}>${to}`),
    );
    for (const edge of drawn.edges) {
      const points = pointsAlong(edge.d);
      const [from, to] = [drawn.positions[edge.from], drawn.positions[edge.to]];
      expect(Math.hypot(points[0][0] - from.x, points[0][1] - from.y)).toBeLessThan(0.2);
      expect(Math.hypot(points.at(-1)![0] - to.x, points.at(-1)![1] - to.y)).toBeLessThan(0.2);
    }
    expect(problemsIn(multi, drawn)).toEqual([]);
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

  it("keeps clear space between neighbouring skills", () => {
    const at = map.skills.map(({ id }) => layout.positions[id]);
    const closest = at.map((a) =>
      Math.min(...at.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y))),
    );
    // Discs with their rings are 56 units across.
    expect(Math.min(...closest)).toBeGreaterThan(70);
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

  it("keeps every branch inside its share of the circle", () => {
    const six = deriveSkillMap([..."abcdef"].map((id) => crowdedBranch(id, 3)));
    const sixLayout = layoutConstellation(six);
    for (const id of "abcdef") {
      const hub = angleIn(sixLayout, hubNodeId(id));
      for (const index of [0, 1, 2]) {
        const angle = angleIn(sixLayout, `${id}-root-${index}`);
        // 360 / 6 = 60 degree slices: at most 30 to each side.
        expect(angleBetween(angle, hub)).toBeLessThanOrEqual(30);
      }
    }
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
    const layout = layoutConstellation(map);
    expect(problemsIn(map, layout)).toEqual([]);
    expect(edgeCrossings(layout)).toEqual([]);
  });

  it("staggers a crowded row of leaves over lanes", () => {
    const layout = layoutConstellation(deriveSkillMap([crowdedBranch("a", 2, 8), frontEnd]));
    const { firstRing, step, laneGap } = CONSTELLATION;
    const radii = Array.from({ length: 8 }, (_, i) => radiusIn(layout, `a-child-${i}`));
    radii.forEach((r, i) => expect(r).toBeCloseTo(firstRing + step + (i % 2) * laneGap, 0));
  });

  it("puts a leaf on the other lane from its neighbour on the ring, across branches too", () => {
    const { firstRing, step, laneGap } = CONSTELLATION;
    /** How many lanes out of its ring a skill sits. */
    const laneOf = (drawn: SkillMapLayout, id: string, depth: number) =>
      Math.round((radiusIn(drawn, id) - (firstRing + (depth - 1) * step)) / laneGap);
    // Two neighbouring branches of leaves: the second continues where the first left off.
    const pair = layoutConstellation(
      deriveSkillMap([crowdedBranch("a", 1, 3), crowdedBranch("b", 1, 3)]),
    );
    expect(
      ["a-child-0", "a-child-1", "a-child-2", "b-child-0", "b-child-1", "b-child-2"].map((id) =>
        laneOf(pair, id, 2),
      ),
    ).toEqual([0, 1, 0, 1, 0, 1]);
    // A leaf right after a skill with children (which stays on the ring) takes the outer lane,
    // whatever leaves came before it further out.
    const mixed = deriveSkillMap([
      {
        id: "m",
        name: "Mixed",
        skills: [
          { id: "root", name: "Root", rank: "mastered" },
          { id: "leaf", name: "Leaf", rank: "learning", requires: ["root"] },
          { id: "parent", name: "Parent", rank: "learning", requires: ["root"] },
          { id: "grandchild", name: "Grandchild", rank: "learning", requires: ["parent"] },
          { id: "after", name: "After", rank: "learning", requires: ["root"] },
        ],
      },
    ]);
    const drawn = layoutConstellation(mixed);
    expect(["leaf", "parent", "after"].map((id) => laneOf(drawn, id, 2))).toEqual([0, 0, 1]);
  });

  it("moves only the crowded branch's rings out", () => {
    const { hubRadius, firstRing, step } = CONSTELLATION;
    // Names too long for the approved spacing, in one branch.
    const crowded = crowdedBranch("a", 2, 16);
    const long = {
      ...crowded,
      skills: crowded.skills.map((skill) => ({
        ...skill,
        name: skill.name.padEnd(70, "x"),
      })),
    };
    const layout = layoutConstellation(deriveSkillMap([long, ...fourBranches.slice(1)]));
    // The narrow slices may move the hubs, which share one ring, a little further out.
    const hubs = radiusIn(layout, "@hub-devops") - hubRadius;
    expect(hubs).toBeLessThan(50);
    expect(radiusIn(layout, "a-child-0")).toBeGreaterThan(hubs + firstRing + step + 10);
    // The sparse branches keep the approved rings.
    expect(radiusIn(layout, "git")).toBeCloseTo(hubs + firstRing, 0);
    expect(radiusIn(layout, "ai-agents")).toBeCloseTo(hubs + firstRing + step * 2, 0);
  });

  it("stops growing for a map that cannot fit", () => {
    // A name longer than the way around any ring always covers something.
    const map = deriveSkillMap(
      [crowdedBranch("a", 3), crowdedBranch("b", 3)].map((branch) => ({
        ...branch,
        skills: branch.skills.map((skill) => ({ ...skill, name: skill.name.repeat(800) })),
      })),
    );
    const layout = layoutConstellation(map);
    expect(radiusIn(layout, "a-root-0")).toBeCloseTo(CONSTELLATION.firstRing, 0);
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
      deriveSkillMap([..."abcdefghijklmnop"].map((id) => crowdedBranch(id, 2))),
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
    // Side by side in data order, the start node midway between the first and the last, or
    // (when its open card would cover a hub there) less than a card's width off midway.
    const xs = hubs.map((hub) => hub.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(Math.abs(xs[0] + xs.at(-1)!) / 2).toBeLessThan(TREE_CARD_WIDTH);
    // Off midway only to keep the start node's card off the hubs: for this map and a small one,
    // the card clears every hub, and the start node stays near midway.
    for (const tree of [profileData.skillTree as SkillTreeBranchInput[], fourBranches]) {
      const drawn = deriveSkillMap(tree);
      const { positions } = layoutWorldTree(drawn);
      const boxes = nodeLabels(drawn)
        .filter(({ kind }) => kind === "hub")
        .map(({ id, label }) => nodeBox("hub", positions[id], label));
      const clearAt = (x: number) =>
        boxes.every(
          (box) =>
            box.x > x + TREE_CARD_OVERHANG ||
            box.x + box.width < x + TREE_CARD_OVERHANG - TREE_CARD_WIDTH,
        );
      expect(clearAt(0)).toBe(true);
      const hubXs = boxes.map((box) => box.x + box.width / 2);
      expect(Math.abs(hubXs[0] + hubXs.at(-1)!) / 2).toBeLessThan(TREE_CARD_WIDTH);
    }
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
    const multi = deriveSkillMap(multiBranches);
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

describe("TREE_CARD_OVERHANG", () => {
  it("ends every card left of its node's children, labels included", () => {
    const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
    const { positions } = layoutWorldTree(map);
    const nodes = new Map(nodeLabels(map).map((node) => [node.id, node]));
    for (const { from, to } of skillMapLinks(map)) {
      // A hub has no card.
      if (nodes.get(from)!.kind === "hub") continue;
      const child = nodes.get(to)!;
      const box = nodeBox(child.kind, positions[to], child.label);
      const right = positions[from].x + TREE_CARD_OVERHANG;
      // To the right of the card, or (a hub under the start node) past its left edge.
      const clear = box.x > right || box.x + box.width < right - TREE_CARD_WIDTH;
      expect(clear, `${from} card over ${to}`).toBe(true);
    }
  });
});

describe("buildSkillMap", () => {
  it("counts no companies when no experience is given", () => {
    const data = buildSkillMap([frontEnd], [makeProject({ tech: ["React"] })]);
    expect(data.map.skills.find((skill) => skill.id === "react")?.companyCount).toBe(0);
  });

  it("counts projects and companies and lays out both layouts without mutating the input", () => {
    const tree = structuredClone([frontEnd]);
    const data = buildSkillMap(
      tree,
      [makeProject({ tech: ["React", "TypeScript"] }), makeProject({ tech: ["react"] })],
      [makeExperience({ id: "a", tech: [" REACT "] }), makeExperience({ id: "b", tech: ["Go"] })],
    );
    expect(data.map.skills.find((skill) => skill.id === "react")).toMatchObject({
      projectCount: 2,
      companyCount: 1,
    });
    expect(data.map.skills.find((skill) => skill.id === "nextjs")).toMatchObject({
      projectCount: 0,
      companyCount: 0,
    });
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

describe("withoutBranches", () => {
  const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
  const { positions } = layoutWorldTree(map);
  const last = map.branches.at(-1)!;
  const visible = withoutBranches(map, new Set(["devops", last.id]));

  it("keeps every hub and drops the collapsed branches' skills, leaving the map alone", () => {
    const order = focusOrder(visible);
    const hidden = map.branches
      .filter(({ id }) => id === "devops" || id === last.id)
      .flatMap(({ skillIds }) => skillIds);
    expect(hidden.length).toBeGreaterThan(20);
    expect(order).toEqual(focusOrder(map).filter((id) => !hidden.includes(id)));
    expect(withoutBranches(map, new Set())).toEqual(map);
  });

  it("gives the World tree arrows no hidden target and no trap", () => {
    const order = focusOrder(visible);
    for (const id of order) {
      for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]) {
        expect(order, `${id} ${key}`).toContain(treeFocusTarget(visible, positions, key, id));
      }
    }
    expect(treeFocusTarget(visible, positions, "ArrowDown", "@hub-devops")).toBe("@hub-devops");
    expect(treeFocusTarget(visible, positions, "ArrowRight", "@hub-devops")).toBe("@hub-ai-dev");
    expect(treeFocusTarget(visible, positions, "End", START_ID)).toBe(last.nodeId);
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
    // Up from the top of a deeper column: back to the skill it branches off.
    expect(go("mocha-chai", "Up")).toBe("vitest");
    expect(go("aws", "Up")).toBe("cloud-infrastructure");
    expect(go("automated-testing", "Left")).toBe("@hub-devops");
  });

  it("only ever moves in the direction of the arrow", () => {
    for (const id of focusOrder(map)) {
      const from = positions[id];
      const to = (key: string) => positions[go(id, key)!];
      expect(to("Down").y, id).toBeGreaterThanOrEqual(from.y);
      // Up from the top of a column leads back to the parent, beside it, when there is one.
      if (
        map.skills.every((skill) => !skill.unlocks.includes(id)) ||
        go(id, "Up") !== go(id, "Left")
      ) {
        expect(to("Up").y, id).toBeLessThanOrEqual(from.y);
      }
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

describe("reachFromStart", () => {
  it("measures the hubs alone, then the first ring too, without labels", () => {
    const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
    const layout = layoutConstellation(map);
    const hubs = reachFromStart(map, layout, 0);
    const ring = reachFromStart(map, layout, 1);
    const { hubRadius, firstRing } = CONSTELLATION;
    for (const axis of ["x", "y"] as const) {
      expect(hubs[axis]).toBeLessThanOrEqual(hubRadius + outerRadius("hub") + 0.1);
      expect(ring[axis]).toBeLessThanOrEqual(firstRing + outerRadius("skill") + 0.1);
      expect(ring[axis]).toBeGreaterThan(hubs[axis]);
      for (const skill of map.skills.filter(({ depth }) => depth === 1)) {
        expect(Math.abs(layout.positions[skill.id][axis])).toBeLessThan(ring[axis]);
      }
    }
  });
});
