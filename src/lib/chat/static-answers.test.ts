// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { JsonRepository } from "@/lib/data/json-repository";
import { QUEST_ANCHOR_PREFIX } from "@/lib/experience";
import { CHAT_MAX_SOURCES, sanitizeChatSources } from "./sources";
import {
  STATIC_NAV_SOURCES,
  answerStatically,
  hasPhrase,
  nameAliases,
  normalize,
  unknownAnswer,
  type StaticBotContent,
  type StaticIntent,
} from "./static-answers";
import { chunkStaticReply } from "./static-bot";

/** Unit tests for the static chatbot's answers (#59), against the site's real content. */

let content: StaticBotContent;

beforeAll(async () => {
  const repository = new JsonRepository();
  content = {
    profile: await repository.getProfile(),
    projects: await repository.getProjects(),
    experience: await repository.getExperience(),
  };
});

/** Common questions and the intent each must match. */
const QUESTIONS: [string, StaticIntent][] = [
  ["Hi!", "greeting"],
  ["hello there", "greeting"],
  ["Good morning", "greeting"],
  ["Who are you?", "identity"],
  ["What can you do?", "identity"],
  ["Are you an AI?", "identity"],
  ["help", "identity"],
  ["What projects has he built?", "projects"],
  ["Show me some case studies", "projects"],
  ["Tell me about code-factory", "project"],
  ["What's the integration builder?", "project"],
  ["Tell me about this portfolio", "project"],
  ["What skills does he have?", "skills"],
  ["What's his tech stack?", "skills"],
  ["Does he know React?", "tech"],
  ["Has he used AWS and Terraform?", "tech"],
  ["What AI work has he done?", "tech"],
  ["Can he do Python?", "tech"],
  ["node.js?", "tech"],
  ["Tell me about his experience", "experience"],
  ["Where has he worked?", "experience"],
  ["What did he do at BigPanda?", "role"],
  ["Gigya", "role"],
  ["How can I contact him?", "contact"],
  ["What's his email?", "contact"],
  ["Can I get his phone number?", "contact"],
  ["Where is he based?", "contact"],
  ["Is he available for hire?", "contact"],
  ["Who is Thiago?", "about"],
  ["Thanks!", "thanks"],
  ["What's the weather like on Mars?", "unknown"],
  ["asdf qwerty", "unknown"],
];

/** Email, phone and location patterns; none may appear in an answer. */
const PII_PATTERNS = [
  /@/,
  /\+?\d[\d\s().-]{6,}\d/,
  /\b(?:located|lives?) in\b/i,
  /\bbased (?:in|out of)\b/i,
];

/** Date, tenure and age signals; none may appear in an answer. */
const TIME_PATTERNS = [
  /\b(?:19|20)\d{2}\b/,
  /\b\d+\+?\s*(?:years?|yrs?)\b/i,
  /\byears? (?:of|old)\b/i,
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d/i,
  /\bsince\b/i,
];

describe("answerStatically", () => {
  it.each(QUESTIONS)("answers %j with the %s intent", (question, intent) => {
    expect(answerStatically(question, content).intent).toBe(intent);
  });

  it.each(QUESTIONS)("answers %j as mochk.ai, from the site, without PII or dates", (question) => {
    const { text } = answerStatically(question, content);
    expect(text.length).toBeGreaterThan(20);
    expect(text.length).toBeLessThan(900);
    // It must be clear that the answer comes from the site.
    expect(text).toMatch(/\b(?:site|page|pages|skill map)\b/i);
    for (const pattern of [...PII_PATTERNS, ...TIME_PATTERNS]) expect(text).not.toMatch(pattern);
    // Written as the assistant, never as the owner speaking ("I built", "my projects").
    expect(text).not.toMatch(
      /\bI (?:built|worked|led|designed)\b|\bmy (?:projects|skills|work)\b/i,
    );
  });

  it.each(QUESTIONS)("lists valid, real related pages for %j", (question) => {
    const { sources } = answerStatically(question, content);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.length).toBeLessThanOrEqual(CHAT_MAX_SOURCES);
    expect(sanitizeChatSources(sources)).toEqual(sources);

    const skillIds = new Set(
      content.profile.skillTree.flatMap((branch) => branch.skills.map((skill) => skill.id)),
    );
    const navHrefs = new Set<string>(Object.values(STATIC_NAV_SOURCES).map((s) => s.href));
    for (const source of sources) {
      if (source.kind === "project") {
        const slug = /^\/projects\/([a-z0-9-]+)$/.exec(source.href)?.[1];
        const project = content.projects.find((p) => p.slug === slug);
        expect(project, source.href).toBeDefined();
        expect(source.title).toBe(project!.title);
      } else if (source.kind === "experience") {
        const id = new RegExp(`^/experience#${QUEST_ANCHOR_PREFIX}([a-z0-9-]+)$`).exec(
          source.href,
        )?.[1];
        expect(
          content.experience.some((role) => role.id === id),
          source.href,
        ).toBe(true);
      } else {
        const skill = /^\/about\?skill=([a-z0-9-]+)#skills$/.exec(source.href)?.[1];
        if (skill) expect(skillIds.has(skill), source.href).toBe(true);
        else expect(navHrefs.has(source.href), source.href).toBe(true);
      }
    }
  });

  it("points contact questions only to the contact page", () => {
    const answer = answerStatically("What's his email address and phone?", content);
    expect(answer.sources).toEqual([STATIC_NAV_SOURCES.contact]);
    expect(answer.text).toContain("Contact page");
  });

  it("introduces itself as mochk.ai, the owner's own AI assistant, not as the owner", () => {
    expect(answerStatically("Who are you?", content).text).toMatch(
      /^I'm mochk\.ai, \w+'s AI assistant on this site\./,
    );
    expect(answerStatically("hey", content).text).toMatch(
      /^Hi! I'm mochk\.ai, \w+'s AI assistant\./,
    );
    // Asked by its name, with or without the dot, it explains itself.
    expect(answerStatically("What is mochk.ai?", content).intent).toBe("identity");
    expect(answerStatically("what is mochk ai", content).intent).toBe("identity");
  });

  it("names the matched project and its page", () => {
    const answer = answerStatically("tell me about code-factory please", content);
    expect(answer.text).toContain('"code-factory"');
    expect(answer.sources[0]).toEqual({
      kind: "project",
      title: "code-factory",
      href: "/projects/code-factory",
    });
  });

  it("links a matched skill to its card on the skill map", () => {
    const answer = answerStatically("Does he know React?", content);
    expect(answer.sources[0]).toEqual({
      kind: "source",
      title: "React on the skill map",
      href: "/about?skill=react#skills",
    });
    expect(answer.text).toMatch(/React is ranked (?:mastered|proficient|learning)/);
  });

  it("matches Node.js without also matching JavaScript", () => {
    const answer = answerStatically("node.js?", content);
    expect(answer.text).toContain("Node.js");
    expect(answer.text).not.toContain("JavaScript");
  });

  it("is deterministic", () => {
    for (const [question] of QUESTIONS) {
      expect(answerStatically(question, content)).toEqual(answerStatically(question, content));
    }
  });

  it("still answers when the content is sparse", () => {
    const sparse: StaticBotContent = {
      profile: { ...content.profile, currentlyLearning: undefined },
      projects: content.projects.map((project) => ({ ...project, featured: false })),
      experience: content.experience.map((role) => ({ ...role, featured: false })),
    };
    expect(answerStatically("What projects?", sparse).sources.length).toBeGreaterThan(1);
    expect(answerStatically("What experience?", sparse).sources.length).toBeGreaterThan(1);
    expect(answerStatically("What skills?", sparse).text).not.toContain("learning");
  });
});

describe("answerStatically for merged projects (#87)", () => {
  it.each([
    "Tell me about the configuration framework",
    "What was the config framework?",
    "JSON-driven configuration framework",
    "integration-config-framework",
  ])("answers %j with the serverless integration platform", (question) => {
    const answer = answerStatically(question, content);
    expect(answer.intent).toBe("project");
    expect(answer.sources[0]).toEqual({
      kind: "project",
      title: "Serverless integration platform",
      href: "/projects/serverless-integration-platform",
    });
  });
});

describe("unknownAnswer", () => {
  it("works without any content", () => {
    const answer = unknownAnswer();
    expect(answer.text).toContain("this site");
    expect(answer.sources.map((s) => s.href)).toEqual([
      "/projects",
      "/experience",
      "/about#skills",
      "/contact",
    ]);
  });
});

describe("matching helpers", () => {
  it("normalizes case, accents and punctuation", () => {
    expect(normalize("  Node.js & AWS! ")).toBe("node js aws");
    expect(normalize("Comunicação")).toBe("comunicacao");
  });

  it("matches whole words and simple plurals only", () => {
    expect(hasPhrase("what projects", "project")).toBe(true);
    expect(hasPhrase("this is a hit", "hi")).toBe(false);
    expect(hasPhrase("get in touch now", "get in touch")).toBe(true);
  });

  it("derives aliases from compound and .js names", () => {
    expect(nameAliases("Terraform & IaC")).toEqual(
      expect.arrayContaining(["terraform iac", "terraform", "iac"]),
    );
    expect(nameAliases("Node.js")).toEqual(expect.arrayContaining(["node js", "nodejs", "node"]));
    expect(nameAliases("Next.js")).not.toContain("next");
    expect(nameAliases("REST & OAuth")).not.toContain("rest");
    expect(nameAliases("LLM integration")).toContain("llm");
  });
});

describe("chunkStaticReply", () => {
  it("splits a reply into chunks that join back into the exact text", () => {
    const text = "Line one has words.\n- item: two\n\nEnd.";
    const chunks = chunkStaticReply(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(text);
  });
});
