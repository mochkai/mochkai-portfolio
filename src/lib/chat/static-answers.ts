/**
 * The built-in static chatbot's answers (#59): simple, deterministic keyword and intent matching
 * over the site's own content (profile, skill tree, projects, experience).
 *
 * When the LLM agent cannot answer (no agent configured, an outage, an error or timeout before
 * any text, or the visitor is over the soft rate limit), `/api/chat` answers with this instead.
 * Answers are written in the first person as mochk.ai, the owner's own AI assistant (it speaks
 * for the site and about the owner, never as the owner or as a character of its own), in plain,
 * short wording, and always say they come from the site. They never include an email address,
 * phone number or location (the content schemas have no such fields, and the contact answer only
 * points to the contact page) and never mention dates, tenure or age. Every answer lists related
 * pages of the site as sources.
 *
 * Pure and free of I/O: `static-bot.ts` loads the content and streams the answer.
 */
import type { Experience, Profile, Project, SkillRank } from "@/lib/schemas";
import { questAnchorId } from "@/lib/experience";
import { toNameKey } from "@/lib/names";
import { skillMapHref } from "@/lib/skill-links";
import { SKILLS_HREF } from "@/lib/skill-preview";
import { CHAT_ASSISTANT_NAME } from "./assistant";
import { sanitizeChatSources, type ChatSource } from "./sources";

/** The site content the static chatbot answers from. Never includes contact details. */
export interface StaticBotContent {
  profile: Pick<Profile, "name" | "title" | "bio" | "skillTree" | "currentlyLearning">;
  projects: readonly Pick<Project, "slug" | "title" | "summary" | "tech" | "featured">[];
  experience: readonly Pick<
    Experience,
    "id" | "role" | "company" | "summary" | "featured" | "tech"
  >[];
}

/** What a question was understood to be about. */
export type StaticIntent =
  | "contact"
  | "project"
  | "role"
  | "tech"
  | "identity"
  | "projects"
  | "experience"
  | "skills"
  | "about"
  | "greeting"
  | "thanks"
  | "unknown";

/** One static answer: the intent it matched, its text and its related pages. */
export interface StaticAnswer {
  intent: StaticIntent;
  text: string;
  sources: ChatSource[];
}

/** The assistant's name, as it introduces itself. */
export const STATIC_BOT_NAME = CHAT_ASSISTANT_NAME;

/** Related links to the site's main pages, used when an answer has no more specific page. */
export const STATIC_NAV_SOURCES = {
  projects: { kind: "source", title: "All projects", href: "/projects" },
  experience: { kind: "source", title: "Experience", href: "/experience" },
  skills: { kind: "source", title: "Skill map", href: SKILLS_HREF },
  about: { kind: "source", title: "About", href: "/about" },
  contact: { kind: "source", title: "Contact", href: "/contact" },
} as const satisfies Record<string, ChatSource>;

/** Most projects listed in a general "what have you built" answer. */
const MAX_LISTED_PROJECTS = 3;
/** Most roles listed in a general experience answer. */
const MAX_LISTED_ROLES = 4;
/** Most technologies answered about in one reply. */
const MAX_MATCHED_TECH = 2;
/** Most projects named for one technology. */
const MAX_PROJECTS_PER_TECH = 3;
/** Most proficient skills named in the general skills answer. */
const MAX_LISTED_PROFICIENT = 6;

/**
 * Words too common to stand alone as a technology or project alias (for example "rest" from
 * "REST & OAuth" or "next" from "Next.js"); they still match as part of a longer name.
 */
const COMMON_WORDS = new Set([
  "next",
  "rest",
  "go",
  "code",
  "data",
  "cloud",
  "solution",
  "schema",
  "custom",
  "this",
  "the",
  "and",
  "independent",
]);

/**
 * Everyday words a visitor may use for a technology named differently in the content. When the
 * first appears in a question, the second is matched too (technology lookups only).
 */
const TECH_SYNONYMS: readonly (readonly [string, string])[] = [
  ["ai", "llm"],
  ["artificial intelligence", "llm"],
  ["genai", "llm"],
  ["agents", "agentic"],
  ["ai agents", "agentic"],
  ["lambda", "serverless"],
  ["amazon web services", "aws"],
  ["infrastructure as code", "iac"],
];

/**
 * Other names a project is asked about by, keyed by its slug, in the normalized form produced by
 * {@link normalize}. A merged project keeps the names of the one folded into it: the JSON-driven
 * configuration framework is now the second chapter of the serverless integration platform (#87).
 */
const PROJECT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "serverless-integration-platform": [
    "json driven configuration framework",
    "configuration framework",
    "config framework",
    "integration config framework",
  ],
};

/** Words ignored when comparing a question with project titles. */
const TITLE_STOP_WORDS = new Set(["this", "with", "from", "that", "for", "the", "and"]);

/** Phrases for each keyword intent, in the normalized form produced by {@link normalize}. */
const INTENT_PHRASES = {
  contact: [
    "contact",
    "get in touch",
    "reach",
    "email",
    "e mail",
    "mail",
    "phone",
    "call",
    "hire",
    "hiring",
    "available",
    "availability",
    "work together",
    "work with him",
    "talk to",
    "message him",
    "location",
    "located",
    "where is he",
    "where does he live",
    "where is he based",
    "based in",
    "address",
  ],
  identity: [
    "who are you",
    "what are you",
    "what can you do",
    "what do you do",
    "your name",
    "are you a bot",
    "are you ai",
    "are you an ai",
    "are you real",
    "are you human",
    "what can i ask",
    "how do you work",
    // "mochk.ai", as visitors type it with or without the dot. Not plain "mochkai": that is the
    // owner's own alias, so a question about it is about him.
    normalize(STATIC_BOT_NAME),
  ],
  projects: [
    "project",
    "built",
    "build",
    "building",
    "made",
    "shipped",
    "portfolio",
    "case study",
    "case studies",
    "work samples",
    "side project",
  ],
  experience: [
    "experience",
    "career",
    "job",
    "role",
    "worked",
    "work history",
    "company",
    "companies",
    "employer",
    "background",
    "resume",
    "cv",
  ],
  skills: [
    "skill",
    "stack",
    "tech",
    "technology",
    "technologies",
    "tool",
    "language",
    "framework",
    "good at",
    "strength",
    "expertise",
    "specialise",
    "specialize",
    "know",
  ],
  help: ["help", "options", "menu"],
  about: [
    "who is",
    "about him",
    "about the owner",
    "whose site",
    "whose portfolio",
    "introduce",
    "bio",
    "tell me about",
  ],
  greeting: [
    "hi",
    "hello",
    "hey",
    "hiya",
    "howdy",
    "greetings",
    "yo",
    "good morning",
    "good afternoon",
    "good evening",
    "hola",
    "oi",
    "ola",
  ],
  thanks: ["thanks", "thank you", "thx", "cheers", "appreciate it"],
} as const;

/**
 * Normalizes text for matching: lowercase, accents removed, anything that is not a letter or
 * digit turned into a space, spaces collapsed.
 *
 * @param text - Any text (a question or a name from the content).
 * @returns The normalized text, e.g. `"Node.js & AWS!"` → `"node js aws"`.
 */
export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Tells whether a normalized question contains a phrase as whole words (a plain `s` plural of
 * the phrase also counts, so "project" matches "projects").
 *
 * @param question - The normalized question.
 * @param phrase - A normalized phrase.
 * @returns Whether the phrase appears.
 */
export function hasPhrase(question: string, phrase: string): boolean {
  if (phrase === "") return false;
  const padded = ` ${question} `;
  return padded.includes(` ${phrase} `) || padded.includes(` ${phrase}s `);
}

/**
 * Tells whether a normalized question contains any of the phrases.
 *
 * @param question - The normalized question.
 * @param phrases - Normalized phrases.
 * @returns Whether at least one appears.
 */
function hasAny(question: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasPhrase(question, phrase));
}

/**
 * The aliases a technology or company name can be asked about by: the whole name, each part of
 * a compound name (`"Terraform & IaC"` → `terraform`, `iac`), the part in brackets
 * (`"SAP (Gigya)"` → `gigya`), `.js` names with and without the suffix (`"Node.js"` → `node js`,
 * `nodejs`, `node`) and the first word of a multi-word name (`"LLM integration"` → `llm`).
 * Aliases in {@link COMMON_WORDS} or shorter than two characters are left out.
 *
 * @param name - The name as written in the content data.
 * @returns Normalized, unique aliases.
 */
export function nameAliases(name: string): string[] {
  const aliases = new Set<string>();
  /** Adds a normalized alias unless it is too short or too common. */
  const add = (value: string) => {
    const alias = normalize(value);
    if (alias.length >= 2 && !COMMON_WORDS.has(alias)) aliases.add(alias);
  };
  add(name);
  for (const part of name.split(/[&/,()]/)) {
    add(part);
    const jsMatch = /^\s*([\p{L}\p{N}]+)\.js\s*$/iu.exec(part);
    if (jsMatch?.[1]) {
      add(`${jsMatch[1]}js`);
      add(jsMatch[1]);
    }
    const words = normalize(part).split(" ");
    if (words.length > 1 && words[0] && words[0].length >= 3) add(words[0]);
  }
  return [...aliases];
}

/**
 * The aliases of a company name: the whole name and the parts in and outside brackets, but not
 * single first words (so "Independent contractor" is not matched by "independent").
 *
 * @param company - The company as written in the content data.
 * @returns Normalized, unique aliases.
 */
function companyAliases(company: string): string[] {
  const aliases = new Set<string>();
  for (const value of [company, ...company.split(/[()]/)]) {
    const alias = normalize(value);
    if (alias.length >= 2 && !COMMON_WORDS.has(alias)) aliases.add(alias);
  }
  return [...aliases];
}

/**
 * The owner's first name, for answers ("Thiago's projects").
 *
 * @param name - The profile name.
 * @returns The first word of the name.
 */
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * Joins names into a readable list: `A`, `A and B`, `A, B and C`.
 *
 * @param items - The names.
 * @returns The joined list.
 */
function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * Ends a sentence with a full stop unless it already ends with punctuation.
 *
 * @param text - The sentence.
 * @returns The sentence with final punctuation.
 */
function sentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** The related-page link for a project. */
function projectSource(project: StaticBotContent["projects"][number]): ChatSource {
  return { kind: "project", title: project.title, href: `/projects/${project.slug}` };
}

/** The related-page link for a role on the Experience page. */
function roleSource(role: StaticBotContent["experience"][number]): ChatSource {
  return {
    kind: "experience",
    title: `${role.role}, ${role.company}`,
    href: `/experience#${questAnchorId(role.id)}`,
  };
}

/**
 * Finds the project a question names: by its title, slug or one of its {@link PROJECT_ALIASES},
 * or by at least two distinctive words of its title ("the integration builder").
 *
 * @param question - The normalized question.
 * @param projects - The projects, in display order (the first wins a tie).
 * @returns The project, or `undefined`.
 */
function findProject(
  question: string,
  projects: StaticBotContent["projects"],
): StaticBotContent["projects"][number] | undefined {
  let best: { project: StaticBotContent["projects"][number]; score: number } | undefined;
  const words = new Set(question.split(" "));
  for (const project of projects) {
    const title = normalize(project.title);
    const slug = normalize(project.slug);
    let score = 0;
    const aliases = PROJECT_ALIASES[project.slug] ?? [];
    if (
      hasPhrase(question, title) ||
      hasPhrase(question, slug) ||
      aliases.some((alias) => hasPhrase(question, alias))
    ) {
      score = 100;
    } else {
      const titleWords = title
        .split(" ")
        .filter((word) => word.length >= 4 && !TITLE_STOP_WORDS.has(word));
      score = titleWords.filter((word) => words.has(word)).length;
    }
    if (score >= 2 && (!best || score > best.score)) best = { project, score };
  }
  return best?.project;
}

/**
 * Finds the role whose company a question names.
 *
 * @param question - The normalized question.
 * @param experience - The roles, in display order (the first match wins).
 * @returns The role, or `undefined`.
 */
function findRole(
  question: string,
  experience: StaticBotContent["experience"],
): StaticBotContent["experience"][number] | undefined {
  return experience.find((role) => hasAny(question, companyAliases(role.company)));
}

/** A technology the site knows about: its display name and its skill, if it is on the map. */
interface KnownTech {
  name: string;
  skill?: { id: string; rank: SkillRank };
}

/**
 * Lists every technology named in the content: the skill map's skills, then any other tech tag
 * of a project or role, one entry per name (compared with {@link toNameKey}).
 *
 * @param content - The site content.
 * @returns The technologies, skills first.
 */
function knownTech(content: StaticBotContent): KnownTech[] {
  const byKey = new Map<string, KnownTech>();
  for (const branch of content.profile.skillTree) {
    for (const skill of branch.skills) {
      byKey.set(toNameKey(skill.name), {
        name: skill.name.trim(),
        skill: { id: skill.id, rank: skill.rank },
      });
    }
  }
  for (const item of [...content.projects, ...content.experience]) {
    for (const tech of item.tech) {
      if (!byKey.has(toNameKey(tech))) byKey.set(toNameKey(tech), { name: tech.trim() });
    }
  }
  return [...byKey.values()];
}

/**
 * Finds the technologies a question names, longest alias first so "SAP Customer Data Cloud"
 * wins over "SAP".
 *
 * @param question - The normalized question; {@link TECH_SYNONYMS} are matched as well.
 * @param content - The site content.
 * @returns Up to {@link MAX_MATCHED_TECH} technologies, in the order of the site's data.
 */
function findTech(question: string, content: StaticBotContent): KnownTech[] {
  const expanded = TECH_SYNONYMS.reduce(
    (text, [from, to]) => (hasPhrase(question, from) ? `${text} ${to}` : text),
    question,
  );
  const matches: { tech: KnownTech; length: number; index: number }[] = [];
  knownTech(content).forEach((tech, index) => {
    const hits = nameAliases(tech.name).filter((alias) => hasPhrase(expanded, alias));
    if (hits.length > 0) {
      matches.push({ tech, length: Math.max(...hits.map((hit) => hit.length)), index });
    }
  });
  return matches
    .sort((a, b) => b.length - a.length || a.index - b.index)
    .slice(0, MAX_MATCHED_TECH)
    .sort((a, b) => a.index - b.index)
    .map((match) => match.tech);
}

/**
 * Builds the answer for a question about one or two technologies: the skill's rank on the skill
 * map (when it is a skill), the projects that use it and a role where it was used.
 *
 * @param techs - The matched technologies.
 * @param content - The site content.
 * @returns The answer.
 */
function answerTech(techs: readonly KnownTech[], content: StaticBotContent): StaticAnswer {
  const owner = firstName(content.profile.name);
  const lines: string[] = [];
  const sources: ChatSource[] = [];
  for (const tech of techs) {
    const key = toNameKey(tech.name);
    const projects = content.projects.filter((project) =>
      project.tech.some((name) => toNameKey(name) === key),
    );
    const role = content.experience.find((entry) =>
      entry.tech.some((name) => toNameKey(name) === key),
    );
    const parts: string[] = [];
    if (tech.skill) {
      parts.push(
        `On ${owner}'s skill map on this site, ${tech.name} is ranked ${tech.skill.rank}.`,
      );
      sources.push({
        kind: "source",
        title: `${tech.name} on the skill map`,
        href: skillMapHref(tech.skill.id),
      });
    } else {
      parts.push(`${tech.name} comes up in ${owner}'s work on this site.`);
    }
    const named = projects.slice(0, MAX_PROJECTS_PER_TECH);
    if (named.length > 0) {
      const noun = projects.length === 1 ? "this project" : "these projects";
      parts.push(`It's used in ${noun}: ${joinList(named.map((project) => project.title))}.`);
      sources.push(...named.map(projectSource));
    }
    if (role) {
      parts.push(`It was also part of his work as ${role.role} at ${role.company}.`);
      sources.push(roleSource(role));
    }
    lines.push(parts.join(" "));
  }
  lines.push("The pages below have the details.");
  return { intent: "tech", text: lines.join("\n\n"), sources };
}

/**
 * Builds the answer to "who are you / what can you do".
 *
 * @param owner - The owner's first name.
 * @returns The answer.
 */
function answerIdentity(owner: string): StaticAnswer {
  return {
    intent: "identity",
    text:
      `I'm ${STATIC_BOT_NAME}, ${owner}'s AI assistant on this site. I answer questions about ` +
      `his projects, skills and experience from what the site's pages say, and I link ` +
      `the pages I used so you can read more. To reach ${owner} directly, use the Contact page.`,
    sources: [
      STATIC_NAV_SOURCES.projects,
      STATIC_NAV_SOURCES.experience,
      STATIC_NAV_SOURCES.skills,
      STATIC_NAV_SOURCES.contact,
    ],
  };
}

/**
 * Builds the answer for a question about one project.
 *
 * @param project - The project.
 * @param owner - The owner's first name.
 * @returns The answer.
 */
function answerProject(project: StaticBotContent["projects"][number], owner: string): StaticAnswer {
  const tech = project.tech.length > 0 ? ` It uses ${joinList(project.tech)}.` : "";
  return {
    intent: "project",
    text:
      `"${project.title}" is one of ${owner}'s projects on this site. ` +
      `${sentence(project.summary)}${tech} Its project page has the full write-up.`,
    sources: [projectSource(project), STATIC_NAV_SOURCES.projects],
  };
}

/**
 * Builds the answer for a question about one role (a company the question named).
 *
 * @param role - The role.
 * @param owner - The owner's first name.
 * @returns The answer.
 */
function answerRole(role: StaticBotContent["experience"][number], owner: string): StaticAnswer {
  const summary = role.summary ? ` From the Experience page: "${sentence(role.summary)}"` : "";
  return {
    intent: "role",
    text:
      `At ${role.company}, ${owner} worked as ${role.role}.${summary} ` +
      "The role's entry on the Experience page lists what he did there.",
    sources: [roleSource(role), STATIC_NAV_SOURCES.experience],
  };
}

/**
 * Builds the answer listing a few projects, featured ones first.
 *
 * @param content - The site content.
 * @returns The answer.
 */
function answerProjects(content: StaticBotContent): StaticAnswer {
  const owner = firstName(content.profile.name);
  const listed = [
    ...content.projects.filter((project) => project.featured),
    ...content.projects.filter((project) => !project.featured),
  ].slice(0, MAX_LISTED_PROJECTS);
  const lines = listed.map((project) => `- ${project.title}: ${sentence(project.summary)}`);
  return {
    intent: "projects",
    text:
      `Here are some of ${owner}'s projects from this site:\n${lines.join("\n")}\n\n` +
      "Each one has its own page, and the Projects page lists them all.",
    sources: [...listed.map(projectSource), STATIC_NAV_SOURCES.projects],
  };
}

/**
 * Builds the answer listing the main roles (without dates).
 *
 * @param content - The site content.
 * @returns The answer.
 */
function answerExperience(content: StaticBotContent): StaticAnswer {
  const owner = firstName(content.profile.name);
  const featured = content.experience.filter((role) => role.featured);
  const listed = (featured.length > 0 ? featured : content.experience).slice(0, MAX_LISTED_ROLES);
  const lines = listed.map((role) => `- ${role.role} at ${role.company}`);
  return {
    intent: "experience",
    text:
      `Here are ${owner}'s main roles, from the Experience page:\n${lines.join("\n")}\n\n` +
      "Open a role there to see what he worked on.",
    sources: [...listed.map(roleSource), STATIC_NAV_SOURCES.experience],
  };
}

/**
 * Builds the answer summarising the skill map: every mastered skill and some proficient ones.
 *
 * @param content - The site content.
 * @returns The answer.
 */
function answerSkills(content: StaticBotContent): StaticAnswer {
  const owner = firstName(content.profile.name);
  const skills = content.profile.skillTree.flatMap((branch) => branch.skills);
  const named = (rank: SkillRank) =>
    skills.filter((skill) => skill.rank === rank).map((skill) => skill.name.trim());
  const mastered = named("mastered");
  const proficient = named("proficient");
  const parts = [`From the skill map on this site, ${owner}'s strongest skills are:`];
  parts.push(`${joinList(mastered)}.`);
  if (proficient.length > 0) {
    const more = proficient.length > MAX_LISTED_PROFICIENT ? ", among others" : "";
    parts.push(
      `He's also proficient in ${joinList(proficient.slice(0, MAX_LISTED_PROFICIENT))}${more}.`,
    );
  }
  const learning = content.profile.currentlyLearning ?? [];
  if (learning.length > 0) parts.push(`Right now he's learning ${joinList(learning)}.`);
  parts.push("The skill map shows how they connect, with links to the projects that use them.");
  return {
    intent: "skills",
    text: parts.join(" "),
    sources: [STATIC_NAV_SOURCES.skills, STATIC_NAV_SOURCES.projects],
  };
}

/**
 * Builds the answer introducing the site's owner from the profile.
 *
 * @param content - The site content.
 * @returns The answer.
 */
function answerAbout(content: StaticBotContent): StaticAnswer {
  const { name, title, bio } = content.profile;
  const article = /^[aeiou]/i.test(title) ? "an" : "a";
  return {
    intent: "about",
    text:
      `This is ${name}'s site. He's ${article} ${title}. ` +
      `In his own words, from the site: "${bio.trim()}"`,
    sources: [STATIC_NAV_SOURCES.about, STATIC_NAV_SOURCES.projects, STATIC_NAV_SOURCES.experience],
  };
}

/**
 * The answer for questions the static chatbot cannot match, and for any question when the
 * site's content cannot be read: a friendly pointer to the main pages.
 *
 * @param owner - The owner's first name, when known.
 * @returns The answer.
 */
export function unknownAnswer(owner?: string): StaticAnswer {
  const whose = owner ? `${owner}'s` : "the site owner's";
  return {
    intent: "unknown",
    text:
      "I'm not sure about that one. I can only answer from what's on this site: " +
      `${whose} projects, skills, experience and how to get in touch. ` +
      "These pages are a good place to start.",
    sources: [
      STATIC_NAV_SOURCES.projects,
      STATIC_NAV_SOURCES.experience,
      STATIC_NAV_SOURCES.skills,
      STATIC_NAV_SOURCES.contact,
    ],
  };
}

/**
 * Answers a visitor's question from the site's content, deterministically.
 *
 * Intents are checked in a fixed order, the first match wins: contact (and any request for
 * contact details or whereabouts), a named project, who the assistant is, a named company, a
 * named technology, projects, experience, skills, who the owner is, a plain "help", greetings,
 * thanks; anything else gets {@link unknownAnswer}.
 *
 * @param question - The visitor's latest message.
 * @param content - The site content.
 * @returns The answer, with its related pages already passed through {@link sanitizeChatSources}.
 */
export function answerStatically(question: string, content: StaticBotContent): StaticAnswer {
  const answer = matchAnswer(normalize(question), content);
  return { ...answer, sources: sanitizeChatSources(answer.sources) };
}

/**
 * Picks the answer for a normalized question (see {@link answerStatically} for the order).
 *
 * @param q - The normalized question.
 * @param content - The site content.
 * @returns The answer, before its sources are sanitized.
 */
function matchAnswer(q: string, content: StaticBotContent): StaticAnswer {
  const owner = firstName(content.profile.name);

  if (hasAny(q, INTENT_PHRASES.contact)) {
    return {
      intent: "contact",
      text:
        `The best way to reach ${owner} is the form on the Contact page of this site; ` +
        "it goes straight to him. I don't share email addresses, phone numbers or locations " +
        "here.",
      sources: [STATIC_NAV_SOURCES.contact],
    };
  }

  const project = findProject(q, content.projects);
  if (project) return answerProject(project, owner);

  if (hasAny(q, INTENT_PHRASES.identity)) return answerIdentity(owner);

  const role = findRole(q, content.experience);
  if (role) return answerRole(role, owner);

  const techs = findTech(q, content);
  if (techs.length > 0) return answerTech(techs, content);

  if (hasAny(q, INTENT_PHRASES.projects)) return answerProjects(content);
  if (hasAny(q, INTENT_PHRASES.experience)) return answerExperience(content);
  if (hasAny(q, INTENT_PHRASES.skills)) return answerSkills(content);
  if (hasAny(q, [...INTENT_PHRASES.about, normalize(owner)])) return answerAbout(content);
  if (hasAny(q, INTENT_PHRASES.help)) return answerIdentity(owner);

  if (hasAny(q, INTENT_PHRASES.greeting)) {
    return {
      intent: "greeting",
      text:
        `Hi! I'm ${STATIC_BOT_NAME}, ${owner}'s AI assistant. I can tell you about his ` +
        "projects, skills and experience, using what's on these pages. What would you like to know?",
      sources: [
        STATIC_NAV_SOURCES.projects,
        STATIC_NAV_SOURCES.experience,
        STATIC_NAV_SOURCES.skills,
      ],
    };
  }

  if (hasAny(q, INTENT_PHRASES.thanks)) {
    return {
      intent: "thanks",
      text:
        `You're welcome! Ask me anything else about ${owner}'s projects, skills or experience ` +
        "on this site.",
      sources: [STATIC_NAV_SOURCES.projects, STATIC_NAV_SOURCES.experience],
    };
  }

  return unknownAnswer(owner);
}
