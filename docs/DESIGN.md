# Design Guidelines for this project

## Visual design

### Audience

Recruiters and people at any tech company. The site has a personal feel, but the content is clean, scannable and professional: someone skimming for 30 seconds should find the role, skills, projects and contact without decoding a game.

### Concept: Arcane Tech

A dark slate background lit by glowing blue, rune-like circuit lines, with white highlights. Picture glowing blue ancient technology on dark stone, the energy of a high-speed arcade sports game, and the journey structure of a fantasy RPG. These are inspiration only: no names, logos, characters, art, fonts, sounds or assets from any game.

The colors come from the mochkai logo (`public/images/logo.svg`): blues `#0071bc` and `#0000ff`, plus `#1a1a1a`, `#4d4d4d` and white. `#0000ff` is too dark to read on the dark background, so it is reserved for decorative gradients.

**Gaminess 5/10.** Game touches live in the frame and the details (HUD labels, rune lines, glow, journey naming, the boost meter), never in the content. Headings, job titles, project summaries and skills read like a normal professional portfolio.

### Journey structure

| Page       | Framing                                                     |
| ---------- | ----------------------------------------------------------- |
| Home       | Title screen                                                |
| About      | Character sheet                                             |
| Experience | Quest log                                                   |
| Projects   | Completed quests                                            |
| Contact    | "Join the party" (the `/contact` page, plus a band on Home) |

### Home layout (title screen)

Home is the title screen and the hub that links every section, top to bottom:

1. **Intro** (no panel, floating on the page; #67): the logo boots up (from `lg` with a faint rune circuit halo around it, faded at its edges by a radial mask, never under text), a `Player 1` HUD label, the name (`h1`), the title (once, under the name) and bio, the glowing "Press Start" CTA to `/projects` plus secondary "Read experience" and ghost "About me". Same unboxed intro and order on phones.
2. **Ask mochk.ai** (one `Card`, the first boxed thing on the page): the inline AI chat panel, a left/right chat with mochk.ai, the owner's own AI assistant (see Chat below). It glows more than any other panel (`shadow-glow-lg` and a `neon/40` ring), and at 1920x1080 the whole panel, composer included, is on the first screen, also after a long conversation. On shorter desktops (for example a maximized browser on a 1080p monitor, about 940 px) the composer is on the first screen at load, and when the visitor sends from it the page follows the composer as the reply grows, so it and the newest text stay in view (see "Composer always in view" under Chat; checked in `e2e/chat.spec.ts` at 1920x1080, 1920x940, 1440x900 and 1280x720).
3. **Achievements unlocked**: the key resume metrics from `profile.achievements`, unboxed: a large glowing value over a short muted caption, each grouped by a 2 px `neon/45` rune line on its left (2 columns, 4 from `lg`). No location, no scoreboard of counts.
4. **World map**: a `World map` HUD divider, then one portal per section (`HomePortal`: an interactive `Card` labelled by its `h2`, a HUD label naming the framing, a teaser and one link stretched over the whole panel, so the panel is a single target with a panel-wide focus ring). From `lg` the Skills portal (3/5) and Experience portal (2/5) share a row; below `lg` they stack.
   - **Skills** → `/about#skills`: a miniature of the real skill map (`SkillConstellationPreview`, the Constellation layout from the same data with the same chat-avatar centre, without labels, panning or zoom; decorative, `aria-hidden`, no element ids), the skill and branch counts and one chip per branch. Its skill nodes twinkle (opacity, staggered) and its connectors brighten on portal hover or focus, both under `motion-safe:` only.
   - **Experience** → `/experience`: the four newest roles and employers on a small rune rail, then "Earlier experience" (the same heading as the Experience page): the remaining employers on one line at the bottom of the panel. No dates, durations or counts of roles.
   - **Featured projects** → `/projects`: a `Quest board` label, the featured quest cards and an "All N quests" button.
5. **Join the party** band → `/contact`, unboxed under a fading rune line.

Every id on Home is unique site-wide (Next keeps Home mounted, hidden, after client navigation). The About skills section keeps the stable anchor `id="skills"` with a scroll margin for the sticky header; the command palette lists it as "Skills".

Navigation is a HUD-style bar (Projects, Experience, About, Contact; Contact links to `/contact`); the world-map node markers and dashed paths between links appear from `lg` up. A "Fast travel" button at the end of the bar (a magnifier, with a `Ctrl K` / `⌘ K` chip from `lg`) opens the Ctrl+K / Cmd+K command palette for jumping to any page, project or contact action. A thin scroll "boost meter" shows reading progress. The framing shows in labels and layout, not in renamed content: an Experience entry still says "Senior Developer, Company", not "Level 40 Wizard".

### Experience layout (quest log)

Information-heavy, so keep it calm: no chapter numbers, few mono labels, muted secondary text.

- **Key achievements**: between the page intro and the log, an unboxed section floating on the page (`KeyAchievements`, `h2` HUD label; #67) listing `profile.achievements` as unlocked achievements: a lit check badge, the glowing value inline with what it measured, and an "Earned at <company>" link (44 px, sans, `neon`) that opens and scrolls to that role when the achievement has an `experienceId`. One column on phones, two from `sm`. Distinct from Home's tiles (rows, not big-number tiles).
- **Main roles**: the `featured` roles, newest first, each an open `<details>` card on a glowing rune line. The header holds the role title as the heading (`h2`), the company on its own line in the quest-log mono accent (`font-mono text-glow`, as on Home's teaser) and the muted company description ("AI observability startup · ~300 people"). The body opens with the role summary ("my main role there", the resume's line under the company) as a muted paragraph at body size, then, below a dashed rune line, the bullets and the tech tags.
- **Dates** (only `showDates` roles): small muted mono text (`text-muted`, never the accent, no glow), top right of the card header (level with the title) from `sm`; on phones directly under the company line, above the company description. One element, moved with grid placement, so there is one copy in the markup and the accessibility tree. An ongoing role adds a small "Current" tag beside it.
- **Earlier experience**: after the main roles, a plain divider (an `h2` "Earlier experience" in muted sans with a hairline), then every other role on the same rune line with a smaller node. The main and earlier roles are two `<ol>`s under one rail wrapper (`[data-quest-log]`); the heading sits between them and names the earlier list, so each list holds only roles. Each is a compact card, always visible: title (`h3`), company and its one-line summary in the header, collapsed by default; expanding shows its bullets and tags. A role with nothing more to show is a plain card with no chevron (its list item takes programmatic focus for jumps). No count of roles or years.
- **Skill tags**: a tag that names a skill on the About map is a link (neon border, a small node diamond, a 44 px row) to `/about?skill=<id>#skills`, which opens that skill's card on load, centred, with focus in the card. Other tags stay plain chips.
- **Class progression**: a sticky `nav` labelled "Class progression" listing every role title as a level-up track (newest on top, up chevrons on the line; no dates, companies or level numbers). A step is an in-page link; with JavaScript it opens the role, scrolls to it (instantly under reduced motion) and focuses it. A `#quest-role-<id>` hash opens that role on load. Placement: hidden below `lg`; from `lg` a 13 rem right-hand column inside the content width; from `3xl` (a custom breakpoint, 110 rem = 1760 px: the first width where the margin beside the 80 rem page fits 13 rem plus a 2 rem gap, with room for a classic scrollbar) it moves out into the right page margin, so the log takes the full content width. So at 1280, 1440 and 1536 px it sits inside the content, at 1760 and 1920 px in the margin.
- Role anchors are `quest-role-<id>`, unique site-wide. `revealQuest` only looks roles up inside the log (`[data-quest-log]`).

### About layout (character sheet)

From `lg` the identity panel and "Backstory" are two equal columns of the content width (#67), stacked (panel first) below `lg`. The panel holds the portrait (80 px, 96 px from `sm`), the name (`text-3xl` from `sm`) and title with the hidden rune shard at the end of that row, then the character stats on a 6-column grid from `sm` (each value sits at the bottom of its tile, so the values in a row line up when a label wraps): the count tiles (Quests completed, Skills unlocked, Guilds joined) share one row, and the two text tiles (Class, Currently learning) sit side by side where the panel is wide (`sm` to `lg`, and from `xl`), full width in the narrower `lg` column and 2 columns of counts on phones. Backstory keeps `max-w-prose`. The skill map follows at full width.

### Content and privacy

**No age signals anywhere on the site.** No total years of experience, no "years coding" stat, no years-per-skill stat, no career start year, no graduation years, no birth date. They are never rendered or exposed in pages, API responses, JSON-LD, metadata, alt text or stats. Every later issue must follow this rule.

- **Experience dates only where the owner chose them (#41).** A role's month range ("Nov 2022 – Jun 2026", "Present" when ongoing) is shown on the Experience page and returned by `/api/experience` only when its entry sets `showDates: true` (today the four main roles, as on the resume). Every other role's dates stay on the server: `toPublicExperience` in `src/lib/experience.ts` omits both date keys, and every experience output (the page, `/api/experience`, Home, any future metadata or feed) goes through it. Still never: tenure, durations, "N years" or counts of roles or years. An "Earlier experience" heading is allowed (the owner's choice, #41; it replaced "Other guilds"), as on the resume. An ongoing role may be labelled "Current". Home's quest-log teaser shows no dates. Everywhere else, no dates (dates, date ranges or durations) are rendered or exposed: pages, API responses, metadata, JSON-LD.
- Project dates are also redacted from pages and API (see #7).
- **Only real dates in the data, never invented ones** (the repository is public). Dates are optional: set `startDate` and `endDate` together only when they are real (today only the four main roles), otherwise leave both out. Undated entries are placed by an explicit `order` (1 first) and follow the dated ones; projects are all undated and ordered by `order`. Dates, `order` and the raw `status` never leave the server.
- **No personal contact details or whereabouts anywhere.** No email address, phone number, postal address or location (city, country, region) on any page, in the content JSON, API responses (`/api/profile` has no `email` or `location`), metadata, Open Graph tags, JSON-LD or the command palette. No `mailto:` or `tel:` links and no copy-email button. Visitors get in touch only through the `/contact` form; its inbox lives in server-only env vars and is never rendered.
- Employers may be named; their customers are described generically (for example "a global sightseeing tour operator", "enterprise retailers"), never by name. Work case studies have no code or live links.
- Stat tiles use values derived from the content data (for example projects completed, distinct technologies, class/role, currently learning), never invented numbers. Home's "Achievements unlocked" and the Experience page's "Key achievements" (both `profile.achievements`) come straight from the resume, name no customer and carry no date or age signal.
- Skills are an RPG skill map (`profile.skillTree`): a start node (the chat avatar's emblem, `public/images/chat-avatar.svg` via `CHAT_AVATAR_SRC`, the same file as `ChatAvatar` so they stay one source; it has its own neon ring, so the node draws no second rim, and it keeps the node's size, glow, START label and focus and hover rings) with one hub per branch (Front end, Back end, DevOps, AI dev, Design) and round skill nodes with icons. Hubs read as categories, not skills: a hexagonal crest about 1.5x a skill's disc (34 vs 23 map units) inside a double rune ring (a solid and a dashed hexagon outline in `neon`), with a bold uppercase display label a size up from skill names; the start node (44 units) stays the largest. The map comes in two visitor-selectable layouts (Constellation, the default, and World tree, read from the top: the start node, a horizontal bus to the hubs side by side below it, and under each hub a vertical trunk whose skills branch off to the right, one column per depth, with stepped connectors) that pan and zoom. The Constellation is grouped (#78, `layoutConstellation`), a tidy radial tree: the circle is shared out by how many skills need room side by side, the first branch centred at the top left and the rest clockwise; a hub (200 units out) sits in the middle of its branch, each skill in the middle of its own slice and its children fanned out behind it in data order. Skill rings are 400 units out, then 190 apart; skills with no children (past the first ring) alternate over two lanes 75 apart. Connectors run straight out from the parent, along an arc and straight out to the child, so those of different groups never cross. Rings move out, per branch, only when content would not fit. In the World tree (`layoutWorldTree`) rows are 86 units and columns 176 apart; the skills on the hub run down the trunk in data order, a parent sits at the mean row of its children, and a branch is as wide as its labels. Its arrow keys follow the picture (`treeFocusTarget`): along the hubs, down a column, right to a child, left to the parent; in the Constellation they step through the nodes in reading order. A World tree card hangs to the left of its node, with its X button in the left corner, so the children to the right and their names stay visible; on frames under 656 px it is centred under the node, as in the Constellation. Owner-set ranks **Mastered / Proficient / Learning** show as a ring of 3 arc segments around each node (and as text in its accessible name), and as 3 pips with a text label plus "Used in N quests" (counted from the projects) in the skill card a click opens. Every skill name is always visible. The map opens at a fixed default scale (`DEFAULT_SCALE` in `src/lib/map-view.ts`, 1 CSS px per map unit, so skill names are 13 px) whatever the number of skills: in the Constellation with the start node exactly in the middle of the frame, in the World tree with the start node horizontally centred and its label's top 12 px below the top toolbar band, so the tree fills the frame below it. On a phone (a frame too narrow for the hubs side by side) the Constellation opens zoomed out instead, just enough to show all hubs and the first ring of skills clear of the toolbars, never below 0.35 (`startScale`): names are then too small to read (about 5 px at 375 px) until the visitor zooms in or opens a skill, which returns to the default scale. The rest is a pan away; Centre, the 0 key and a double tap return there, and Full view zooms out until every node shows. Panning is never constrained (the whole map may be dragged out of view; Centre brings it back); only the zoom has limits. With a hovering mouse or pen, nodes near the pointer magnify dock-style (up to 1.25x, back to 1x at 120 px, about their own centre; off under reduced motion, on touch, while dragging, for the open node, and while the pointer is over the card or a toolbar; it follows the map when it moves under a still pointer). Never percentage bars.

### Responsive design

The interface must always take into account phone, tablet and monitor screen sizes and adapt accordingly. Check every change at 375 px, 768 px and 1280 px: no horizontal scrolling, nothing clipped or overlapping.

**Page width** (#67): every page, the header, the footer, the About skill map's toolbars and `global-error.tsx` share one content width, `max-w-7xl` (80 rem, 1280 px, including the 16/24 px side padding); change them together. The wider page never means longer lines: paragraphs keep their own measure (`max-w-prose` / `max-w-2xl`), and chat lines keep theirs (see Chat).

### Panels and open layout

A box (`Card`) is kept only around things you click, expand or type into, plus the chat and the About character sheet (#67): project cards, Home's skills and experience portals, job entries, the contact form, the chat and the identity panel. Everything else floats on the page: Home's intro, its achievements, the "Join the party" band, the Experience key achievements and Contact's "Find me elsewhere". Unboxed content is grouped by its HUD label heading, spacing and, where it helps, a rune line (a left rule per achievement, a fading divider above the band); its text sits straight on the background, where the arcane canvas keeps every text token at AA (`arcane-field.test.ts`).

### Typography

Loaded with `next/font/google` in `src/app/layout.tsx` (self-hosted, no requests to Google).

| Role                       | Font           | CSS variable          | Utility        |
| -------------------------- | -------------- | --------------------- | -------------- |
| Headings, display, buttons | Space Grotesk  | `--font-display-face` | `font-display` |
| Body text                  | Inter          | `--font-body`         | `font-sans`    |
| HUD labels, tags, stats    | JetBrains Mono | `--font-code`         | `font-mono`    |

`h1` to `h6` get `font-display` from the base layer. Keep mono for short labels and data, never paragraphs. Body copy stays under about 75 characters per line (`max-w-prose` / `max-w-2xl`).

### Color palette

One dark scheme, no light mode and no theme toggle. `color-scheme: dark` is set on `html`. Tokens are CSS variables in `src/app/globals.css`, exposed as Tailwind utilities through `@theme inline` (`bg-surface`, `text-neon`, `border-line`, ...). Components use the utilities, never raw colors.

| Token               | Value          | Role                                                                                     |
| ------------------- | -------------- | ---------------------------------------------------------------------------------------- |
| `background`        | `#07090f`      | Page background (dark stone).                                                            |
| `surface`           | `#0e1420`      | Slate panels: cards, header and footer.                                                  |
| `surface-raised`    | `#141c2c`      | Panels on panels, ghost button hover.                                                    |
| `line`              | `#12304d`      | Thin rune-line borders and dividers. Decorative only, never the only cue for a control.  |
| `foreground`        | `#eef6ff`      | Primary text and headings (white highlight).                                             |
| `muted`             | `#8aa3bd`      | Secondary text: intros, summaries, metadata.                                             |
| `brand`             | `#0071bc`      | Logo blue. Fills, borders, glow sources and large text (24 px+, or 18.66 px+ bold) only. |
| `neon`              | `#39a8ff`      | Links, HUD labels, focus ring, primary button border and glow source.                    |
| `glow`              | `#7cc7ff`      | Glowing highlights: tag text, stat values, secondary button text.                        |
| `accent`            | = `neon`       | Legacy name kept for existing components (links, solid buttons).                         |
| `accent-foreground` | = `background` | Text on a solid `accent` fill.                                                           |
| `accent-soft`       | `#0b2440`      | Tinted blue panel fill.                                                                  |
| `danger`            | `#ff8f8f`      | Form error text and the border of an invalid field. Always paired with a text message.   |

Measured WCAG 2.2 contrast ratios (AA: 4.5:1 body text, 3:1 large text and UI parts):

| Text / part                     | on `background` | on `surface` | on `surface-raised` | on `accent-soft` |
| ------------------------------- | --------------- | ------------ | ------------------- | ---------------- |
| `foreground`                    | 18.26           | 16.90        | 15.63               | 14.37            |
| `muted`                         | 7.63            | 7.07         | 6.54                | 6.01             |
| `neon` (also the focus ring)    | 7.79            | 7.21         | 6.67                | 6.13             |
| `glow`                          | 10.87           | 10.07        | 9.31                | 8.56             |
| `brand` (large text / UI only)  | 3.88            | 3.59         | 3.32                | 3.05             |
| `line` (decorative, no minimum) | 1.47            | 1.37         | 1.26                | 1.16             |
| `danger`                        | 9.08            | 8.40         | 7.77                | 7.14             |

Other pairs in use:

- `accent-foreground` on solid `accent`: 7.79.
- `foreground` on `brand` fill: 4.71.
- Primary button, `foreground` on `neon` at 15% over `background` / `surface`: 15.00 / 13.40; at 25% (hover): 12.26 / 10.90.
- Secondary button hover, `glow` on `neon` at 10% over `background` / `surface`: 9.69 / 8.69.
- Form control border, `muted` at 70% against the `background` well / the `surface` panel: 4.20 / 4.06.

Do not use `brand` for small text: it fails 4.5:1 on every background.

### Glow and surfaces

Glow helpers are theme values in `globals.css`, so nobody hand-rolls a box-shadow:

- `shadow-glow-sm`, `shadow-glow`, `shadow-glow-lg`: outer neon halo (small details, buttons and focused cards, hover emphasis).
- `inset-shadow-rune`: faint inner light on panels.
- `text-shadow-glow` (headlines) and `text-shadow-glow-sm` (stat values): glowing text. Use on large text only.

Glow marks what matters: the primary call to action, the hovered or focused card, the headline and key numbers. If everything glows, nothing does.

### Skill map edges (About)

The skill map has no window: no border, panel fill, rounded box or dashed rune frame. It draws straight onto the page background (the arcane canvas shows through) and bleeds to the full viewport width (`mx-[calc(50%-50vw)]`). The `body` has `overflow-x-clip`, which propagates to the viewport, so the viewport clips the few pixels of sideways overflow a classic scrollbar adds and never scrolls sideways. The map area keeps a fixed height and clips its content.

- **Edge treatment: both a fade and a divider.** The pan surface fades the map into the page over its top and bottom 4.5 rem with a `mask-image` linear gradient that holds at 35 % across the toolbar bands (so a label passing under a control reads as behind it), and a 1 px `neon/45` rune line with `shadow-glow-sm` marks each edge, fading out towards the sides (`bg-linear-to-r from-transparent via-neon/45 to-transparent`). The fade keeps constellation lines and nodes from ever sitting hard against the content above or below; the line says where the map ends without drawing a box.
- **Toolbars** float in those faded bands, aligned to the content column (the bottom one steps 6 rem left of the floating chat bubble where the two would meet, below 88 rem): the layout switch top left, the zoom, Full view and Centre buttons bottom right, on a near-opaque `bg-background/85` with `backdrop-blur-sm`. No header bar. The toolbars sit above everything else in the map (z-40, over the skill card and the open node's emblem). Every toolbar control is a square 44 px icon button (`MAP_SQUARE_BUTTON`) with an `aria-label` and a matching `title` tooltip: Zoom out (−), Zoom in (+), Full view (four corners pointing outward, after Lucide Maximize) and Centre (a locate crosshair, after Lucide LocateFixed). The layout switch pictures the layout it switches **to** (a tree branching down from its start node on the Constellation, a constellation on the World tree), named and titled by the action ("Switch to world tree layout").
- **Skill card**: no permanent details panel. A click, tap, Enter or Space on a node opens a non-modal dialog card (slate panel, `shadow-glow-lg`, at most `min(20rem, 90vw)` wide) whose top edge sits on the node's centre. **The node is the card's emblem**: it is drawn above the card (an emblem layer over the card with the same `viewBox`, below the toolbars), fully visible and half overlapping the top edge, so the card has no icon of its own; its heading (HUD label and name) is centred under the emblem, and the node's map label is hidden while it is the emblem. The map eases to the default scale (instantly under reduced motion) with the node horizontally centred and the emblem and card together centred vertically between the 64 px toolbar bands; a block too tall for that keeps the emblem's top just below the top band. If that block would end up off screen (a node clicked near the bottom of the screen, a keyboard open, a `?skill=` link), the page scrolls just enough to show it, 16 px clear of the sticky header and the bottom edge (smooth, instant under reduced motion; `revealScrollDelta` in `map-view.ts`, #67); a block already on screen never moves the page. **Any pan or zoom closes the card and goes ahead in the same gesture**: a drag once it crosses the threshold, a pinch, Ctrl or ⌘ + wheel (anywhere over the map frame, never zooming the page), the zoom buttons and keys, Full view, Centre and a double tap. It continues from the view on screen, with no snap. Focus that was inside the card goes back to its node (without a reveal pan fighting the gesture); focus elsewhere, such as on a pressed toolbar button, stays put. Nothing eases or snaps back when the card closes. X, Escape and a click or tap outside also close it, and the layout switch does. Not outside: clicks in the command palette or another `<dialog>`. Escape belongs to an open command palette first, and closes only the card when a toast is also showing. It powers up with `motion-safe:animate-palette-in` (opacity and glow only).

### Chat

mochk.ai (always lowercase, always with the dot) is the owner's own AI assistant: it answers questions about what is on the site (#48). It speaks as his assistant ("I'm mochk.ai, Thiago's AI assistant"), never as the owner and never as a character with an identity of its own. The dotted name keeps it apart from "mochkai", the owner's own alias (repo, URLs, main logo), which is never renamed. The name lives in one place, `src/lib/chat/assistant.ts`. The chat is a plain left/right chat built on the site's tokens (the owner's choice, "concept C", recorded on #51). Copy stays plain: no game lore (cast, mana, quest, spell) and no "guide" in visible text.

- **Panel** (`ChatPanel`, a client component): a header, the conversation and the composer docked right under it, separated by `line` rules. The header has mochk.ai's avatar (`ChatAvatar`, decorative), the title "Ask mochk.ai", an `AI assistant` label (the HUD `Label` with a thin `neon/50` border) and a one-line muted disclosure naming whose assistant it is: "Thiago's AI assistant. It only knows what is on this site and can be wrong." (the owner's first name from the profile).
- **Avatar** (`ChatAvatar`, `public/images/chat-avatar.svg`): mochk.ai's own logo, derived from the main logo (`logo.svg`, unchanged) so the assistant is never mistaken for the owner's mark. It uses only black and the site's blues and reads mostly as an outline: a black face like the controller, a thin `neon` ring around it and a thin `neon` line around the controller (each about 1 px at 28 px, so neither breaks up), and `neon` and `brand` buttons and d-pad; no white or grey. It is shown on its own, with no badge, border, background or glow, at 36 px in the header and 28 px beside each reply. The AI label and disclosure are always visible, never behind a tooltip.
- **Messages** (`ChatLine`): mochk.ai's replies sit on the left as open text, not boxed: the small avatar, a mono `neon` "mochk.ai" name with a soft text glow, then the reply (at most 72 ch). The visitor's messages sit on the right (`self-end`, at most 75 % wide, 85 % on phones, and never wider than 44 rem, so lines keep their length in the wide Home panel) under a small mono "you" label, in a softly filled panel: a navy gradient (`brand/30` to `accent-soft`), a thin `neon/30` edge, a faint top highlight, rounded with one notched corner (bottom right). Text keeps line breaks and wraps long words, so a message never widens the page. The conversation opens with a fixed greeting that is never sent to the agent: "Hi, I'm mochk.ai, Thiago's AI assistant. Ask me about his work, skills and projects on this site."
- **Related** (`ChatRelated`): when a reply has related pages (the stream's `sources` event), a compact strip follows it (aligned with the reply text from `sm` up, full width on phones so titles have room): a muted "Related" caption naming a list of link rows on `surface/75` inside a `line` border, divided by `line` rules. Each row is a 44 px `next/link` with a mono kind label (`project`, `experience` or `source`, `glow` on a `neon/30` outline), the page title (wraps, never cut off) and a small `neon` arrow; hover tints the row `neon/10`. Each link is named "kind: title". Links are site-relative only (checked twice, see README "Chat").
- **States**: while a reply streams it ends with a small `glow` block cursor; before its first words it shows three dots and a visually hidden "mochk.ai is replying". The cursor and dots pulse only under `motion-safe:`.
- **Stop** (#52): while a reply streams, a "Stop" icon button (a filled rounded square) sits in the composer well before Send. It halts the reply at once: what arrived stays, followed by a muted "You stopped this reply." (alone when nothing had arrived), and the visitor can send again straight away. If Stop has focus when it goes away (pressed, or the reply ended), focus moves to the message field without scrolling the page (`preventScroll`, as for every programmatic focus in the chat).
- **Error and retry** (#52): a failed reply (agent failure, a refused request such as the hard-ceiling `429`, or a dropped connection) keeps the text that arrived and adds a `danger` line with a "!" glyph and a short readable message ("... Please try again."), then a "Try again" icon button (circular arrows, after Lucide RefreshCw) under it, aligned with the reply text; its tooltip opens to the right. Only the newest reply offers it. Try again replaces the failed reply with a new one to the same question (the question is not repeated) and focuses the field. The messages are inside the live region, so they are announced.
- **No limit UI**: there are no shortcut (chip) buttons above the field and no messages-left meter. When the LLM is unavailable or the visitor is over the soft rate limit, the backend answers with the static chatbot on its own (README "Static chatbot fallback"), so the panel never shows a limit. Only at the hard ceiling does the route refuse (`429`), and the panel shows its short message like any failed reply.
- **Composer** (`ChatComposer`): one compact row with the visible "Your question" label and the hint ("Enter to send, Shift+Enter for a new line", linked with `aria-describedby`), then one rounded well (`background`, `neon/55` edge) holding the textarea and a "Send" icon button (the Enter key arrow, after Lucide CornerDownLeft). From `sm` up the buttons sit inline at the end of the field; on phones they never share a line with the text: they take their own row under it, right-aligned inside the same well (as if the field had an extra empty line), so the textarea spans the full width. The well draws the focus ring (neon border, glow and outline) while the textarea has keyboard focus. The textarea grows with its text up to 6 rem on phones and 8 rem from `sm` up (`field-sizing-content`) and has no hard cap, so a long paste is never cut off silently. Enter sends, Shift+Enter adds a line, and input-method composition is respected. While a reply streams, Send is `aria-disabled` (not `disabled`, so it keeps focus and its tab stop) and sending is a no-op. After a send the field is cleared and keeps focus.
- **Icon buttons** (`ChatIconButton` with `ChatIcon` and `ChatTooltip`, #52): Send, Stop and Try again are icon-only, borderless 44 px square buttons in `glow`, so Send and Stop read as part of the input box. Hover tints them `neon/10` (text `foreground`); keyboard focus draws the neon outline (offset 0, inside the well's padding); Send while `aria-disabled` turns `muted/60` with no hover tint and a not-allowed cursor. Each keeps its accessible name ("Send", "Stop", "Try again") as `aria-label`, and shows the same word as a small tooltip (`surface-raised` with a `line` edge and `shadow-glow-sm`, `text-xs`, no wrapping) on hover and on keyboard focus. The tooltip is `aria-hidden`, opens towards the inside of the panel (above and right-aligned for the composer's buttons, to the right for Try again) so it is never clipped and adds no sideways scroll, fades only under `motion-safe:` and follows WCAG 1.4.13: Escape dismisses it until the pointer or focus leaves (also while it is only hovered and focus is elsewhere), and the pointer can move onto it without it closing (an invisible bridge covers the gap to the button).
- **Length counter** (#52): from 800 characters a small counter appears under the well, right-aligned and `muted`: "200 characters left". Past the route's 1000 it turns `danger` with a "!" glyph and reads from the left: "12 characters too many. Messages can be up to 1000 characters, so shorten this one to send it."; the field is `aria-invalid`, the well takes the `danger` border, Send is `aria-disabled` and sending is refused. It counts exactly as the route validates (trimmed, in Unicode code points; `src/lib/chat/message-length.ts`). The counter is part of the field's description, and a visually hidden polite live region repeats it once typing pauses (750 ms), so screen readers are not interrupted on every keystroke.
- **Composer always in view**: only the conversation scrolls. Its height is bounded (`clamp(12rem, 100svh - 21rem, 30rem)` on Home; from `lg` on screens at least 61 rem tall, `clamp(12rem, 100svh - 49rem, 30rem)`, which also leaves room for the header, the intro and the gap above the card, so the whole panel stays on the first screen there (#67); a host such as the floating widget can pass its own bound with `logClassName`), so with the panel scrolled into view the composer sits right under the newest message, inside the viewport at 1280x800 and 375x667 (checked in `e2e/chat.spec.ts`). With that default bound, and only where the viewport is tall enough (at least 41 rem on phones, 44 rem from `sm` up), the panel itself is also capped (`100svh - 4rem`, `9rem` from `sm` up, for the card padding and scroll margin) and the conversation shrinks when the composer grows (a tall draft with the length counter), so the composer stays in view then too. On shorter screens (a phone in landscape) there is no cap: the conversation keeps its 12 rem floor, the composer stays inside the card and the page scrolls (checked at 667x375, 844x390, 640x360 and 360x640). The conversation follows the newest message while the visitor is at the bottom (also when it shrinks for a taller composer) and stays put when they scroll up; the scroll is instant, so nothing moves under reduced motion.
  - **The page follows the composer** (Home, `ChatPanel`'s `inPage`, #67): when the visitor sends or presses Try again while the composer is at least partly on screen, the page scrolls instantly, by just as much as needed, to keep the composer 16 px above the bottom of the visible area (the visual viewport, so not under an on-screen keyboard) while the reply streams and the Related strip arrives; the newest text sits right above it. Because the conversation is bounded as above, the whole panel then fits below the sticky header. The page never scrolls for a send made while the composer was off screen, and it stops following as soon as the page is scrolled by anything else, so a visitor who scrolls away during a reply is never pulled back.
- **Accessibility**: the conversation is a `role="log"` polite live region named "Conversation with mochk.ai" and described by the disclosure; each streamed chunk is its own `<span>`, so screen readers hear the words as they arrive. It is keyboard focusable. **Scrolling**: the conversation scrolls first while it can; on Home (`ChatPanel`'s `inPage`, #67) wheel or touch scrolling past its top or bottom, or over a conversation too short to scroll (and over the header or the message field), moves the page by native scroll chaining, so the page never feels stuck under the pointer. The floating widget keeps `overscroll-contain`, so the page behind it stays put. Names are followed by a visually hidden colon ("mochk.ai:", "you:"). Ids come from an `idPrefix` (`home-chat-...` on Home, `widget-chat-...` in the floating widget), unique site-wide.
- **State and privacy**: the conversation lives in one in-memory store per tab (`chatStore` in `src/lib/chat/conversation.ts`, read with `useChatConversation`), shared by every chat surface and kept across client-side navigation. Each reply keeps its related pages on the message for display; requests send only `role` and `content` of completed messages, trimmed to the route's limits (newest kept), never `sources`, and leave failed replies out. Nothing is written to `localStorage`, `sessionStorage` or cookies; a reload starts afresh. The panel never asks for or shows contact details or a location.
- **Placement**: on Home, a `Card` section (`p-4`, `sm:p-6`, `shadow-glow-lg` and a `neon/40` ring) between the intro and the achievements. On every other page, the floating widget below. Only one chat is ever visible: the widget is hidden on Home.
- **Floating widget** (`ChatWidget`, #53, rendered once in the root layout): a bubble in the bottom-right corner that opens the same `ChatPanel` (ids `widget-chat-...`, so it has Stop, Try again, the counter and the Related strip) and closes it again. Same store, so the conversation carries over between pages and to and from Home's panel; in memory only. The open chat has two layouts, picked from the measured visible height (`chooseChatLayout` in `src/lib/chat/dock-layout.ts`):
  - **Bubble** (`ChatBubble`): a 56 px round button, 16 px from the edges on phones and 24 px from `sm` up. Closed, it is mochk.ai's avatar on its own (`ChatAvatar` at 56 px, no badge, border or background: the black face and neon ring are the button), named "Ask mochk.ai"; hover brightens it. With the docked panel open it turns into an X (`ChatIcon` "close") in the composer's well style (`background`, `neon/55` edge, `neon` on hover), named "Close chat". `aria-expanded` and `aria-controls` tie it to the panel. Its name shows as a `ChatTooltip` to its left on hover and keyboard focus (dismissible with Escape, as for the icon buttons). It presses down 1 px under `motion-safe:` only.
  - **Docked panel** (from `sm` up, when the panel gets at least 22 rem): a non-modal `role="dialog"` named by its heading, a 24 rem wide card (`CARD_PANEL`, `shadow-glow-lg`, `p-4`) above the bubble, up to 38 rem tall and taking whatever height is left, so the composer is always in view without scrolling the page; only the conversation scrolls. The panel does not close on a click outside it, so the visitor can read the page while chatting.
  - **Full sheet** (below `sm`, and whenever the docked panel would get less than 22 rem: a short screen, the on-screen keyboard, the achievement toast in the corner): the panel fills the visible area edge to edge (`bg-surface`, `p-3`, content at most 42 rem wide and centred), covering the header and the toasts (`z-55`, under the skip link). It follows the visual viewport, so with the keyboard up it ends just above it; while the page is pinch-zoomed (scale above 1) the layout viewport is used instead. The bubble is hidden; a 44 px "Close chat" icon button (an X, tooltip below it) ends the panel's header row. The sheet is modal: `aria-modal`, everything else in the body is `inert` and the page does not scroll behind it.
  - **Compact** (`ChatPanel`'s `compact` prop, whenever the panel's measured height is under 34 rem, in either layout): a 28 px header avatar, a `text-base` title, the disclosure in `text-xs`, less padding, a message field of at most 4 rem and the composer hint visually hidden (it stays the field's description). With that, the conversation keeps at least about 4.5 rem (2.5 rem with an over-long draft and its counter) down to 375x380 and 568x320, and the composer and Close stay inside the panel and the visible area.
  - **Focus and keys**: opening moves focus to the message field. Every close (the bubble, the sheet's Close button, Escape, a link in the sheet) focuses the bubble explicitly (Safari does not focus clicked buttons). Every programmatic focus uses `preventScroll`, so the page never jumps. Escape, while focus is in the widget, closes the panel; only the topmost thing closes: the widget listens on `window` in the capture phase and claims the press, so the achievement and Easter egg toasts and the About skill card behind it stay open; a tooltip shown by keyboard focus takes the first Escape (the next closes the panel); a modal dialog (the command palette, the image viewer) keeps its own Escape. While closed the panel stays mounted (hidden), so a draft survives closing and reopening. It powers up with `animate-palette-in` (opacity and glow, no movement) under `motion-safe:` only.
  - **Navigation**: the docked panel stays open across client-side navigation (a Related link keeps the chat beside the new page). The sheet closes on any link followed inside it, also one to the page already shown (same path, hash or query), and on any navigation. Going to Home closes either. If a navigation hides the panel while it holds focus, focus moves to the bubble (on Home, to Home's message field), never to the page body.
  - **Placement and collisions** (`useChatDockLayout`, `computeChatDockLayout`): the dock (bubble and docked panel) is `fixed` at `z-40` and re-measured on scroll, resize, visual-viewport changes and DOM changes. Its top stays 12 px below the header (or the top of the screen once the phone header has scrolled away); its bottom stays above the on-screen keyboard. Toasts marked `data-chat-dock-avoid` (`CHAT_DOCK_AVOID_ATTRIBUTE`) in its column push it: the achievement toast (bottom corner) lifts the bubble and panel above it, the Easter egg toast at the top on phones keeps the panel below it. The command palette and image viewer are modal and sit above everything. Below 88 rem (1408 px, where the 80 rem content column reaches the bubble, #67), pages with the bubble give the footer 3.5 rem of bottom padding, so at the end of the page the closed bubble never covers the footer's text or links, and the About skill map's bottom toolbar 6 rem of right padding, so the bubble never covers its Centre button; the open panel floats over the page, footer included, until it is closed. Checked in `e2e/chat-widget.spec.ts`: no overlap at 375, 768, 1280 and 1440 px; the composer, Send and Close inside the panel and the visible area at 1280x800, 768x1024, 375x667, 667x375, 375x380, 375x420, 375x553, 568x320, 667x375 with the achievement toast, and 375x667 and 1280x720 with a simulated keyboard, with and without an over-long draft.

### Motion

- No 3D scenes, models or WebGL. The only perspective effect allowed is the subtle hover tilt on project cards (at most 6 degrees, fine pointer only, off under reduced motion).
- Hovers and focus effects are snappy (about 150 ms, `ease-out`): border and glow changes, a 1 px press on buttons.
- Use movement to draw attention, not as a constant: at most one orchestrated page-load moment and subtle background parallax, no fade-in on every section.
- The backdrop is `ArcaneBackground` (in the root layout): a faint 2D-canvas rune circuit behind every page, drawn only in `neon` at 26 % opacity so text on the bare background keeps AA. It pulses slowly, scrolls with a 6 % parallax and, on a fine pointer, brightens near the cursor; it pauses when the tab is hidden or off-screen and is one static frame under reduced motion. Other parallax goes through `ParallaxLayer` (at most 16 px) with decorative content such as `RuneCircuit`.
- Put every animation, transition and movement under `motion-safe:` (for example `motion-safe:animate-boot`, `motion-safe:transition-colors motion-safe:duration-150`, `motion-safe:active:translate-y-px`). Never add a base animation and rely on `motion-reduce:` to win: a higher-specificity variant such as `group-open:` beats it. `e2e/reduced-motion.spec.ts` audits every page with computed styles.
- Under `prefers-reduced-motion: reduce` every animation is off or minimal (no movement, at most a short fade). `globals.css` has a baseline that makes every transition and animation finish instantly and turns off smooth scrolling; components put their animations and transitions under `motion-safe:`; JS-driven effects check `usePrefersReducedMotion()` from `src/lib/hooks/use-prefers-reduced-motion.ts` (it returns `true` on the server, so effects never flash on before the preference is known).

### Project media

Project pages may end with a "Media" section (`ProjectMedia`, from a project's optional `media` list): diagrams, interactive documents and screenshots. It is content-agnostic: each item renders by its type (`embed` or `image`), never by what it shows.

- **Neutral frame, not the Arcane theme.** Media sit on a light "paper" mat (`media-paper`) with a thin grey edge (`media-edge`) and a 6 px radius: no neon border, glow, rune line or tint, so they read as real documentation and screenshots. Text and controls on the paper use `media-ink` (14.35:1) and `media-ink-muted` (5.56:1); `media-grid` is decorative only. These tokens are for media frames only.
- **Every item is a `<figure>` named by its caption.** The `<figcaption>` below the frame (in the site's own type and colors) holds the caption and one compact secondary action: "View full size" (opens the image viewer) for an image, "Open in Lucid" (new tab) for an embed, which also gets a muted "Interactive viewer provided by Lucid." line. Images always have alt text that summarises what they show. An optional explanation (`description`, plain-text paragraphs) follows the figure as `muted` body text at `max-w-prose` and describes it (`aria-describedby`). Ids come from the slug and position (`project-media-<slug>-<n>-caption` / `-description`), never `useId()` in a Server Component.
- **Images fit the content width**, with very tall diagrams capped at `min(80svh, 52rem)` (`object-contain`, top-aligned on the paper mat, never cropped) so the page stays skimmable, and open a **full-screen viewer** on click, tap or "View full size": a native modal `<dialog>` (page inert and scroll-locked, `overscroll-contain`; Escape and Close close it, focus returns to the button) named by its own `<h2>` copy of the caption (`<caption id>-viewer`, so no id repeats). It reuses the skill map's viewport (`useMapViewport` with `startAtFit`, `doubleTap: "zoom"`, `wheelZoom: "always"`): it opens fitted; drag or a finger pans, the wheel, a pinch, + / − (buttons and keys) zoom, a double click or tap zooms in two steps there (at full zoom, back to fit), the arrow keys pan and 0 or Fit refits. The image sits on `media-paper`; the header (caption, Close) and the bottom toolbar (−, +, Fit, Full screen where the Fullscreen API exists) are site chrome with 44 px controls. Full screen targets the panel inside the dialog (browsers refuse a `<dialog>`). Under reduced motion every zoom and pan is instant and drags do not glide.
- **Embeds are click-to-load.** No third-party frame or request until the visitor presses "Load interactive diagram" (a native 44 px button with an ink fill and an ink focus outline). The facade is a graph-paper placeholder with a small diagram pictogram and one line saying where it loads from. After the click the iframe (titled from the data, sandboxed) replaces the facade in the same frame and takes focus. Frames are 4:5 on phones (room to pan the diagram) and 16:10 from 640 px; "Open in Lucid" is the full-screen option.
- The only motion is the buttons' 150 ms hover changes and the viewer's eased zooms and drag glide, all off under reduced motion (`motion-safe:` classes, `usePrefersReducedMotion`). The CSP's `frame-src` allows only the embed origins in `src/lib/embed-origins.ts` (today `https://lucid.app`, kept while the `embed` type is supported even though no project uses one now); `frame-ancestors 'none'` stays.

### Base primitives

In `src/components/ui/`, server components, each with a co-located test. Build pages from these instead of one-off styles.

| Primitive               | Use it for                                                                                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Card`                  | Grouped content (a project, a role, a stat block): slate panel, thin `line` border, inner dashed rune line. `as` picks the element (`div`, `article`, `section`, `li`). Add `interactive` only when it contains a link or button: it glows on hover and focus-within. |
| `Button`                | Actions that do not navigate. Native `<button>`, `type="button"` by default.                                                                                                                                                                                          |
| `ButtonLink`            | Calls to action that navigate (wraps `next/link`). Same variants as `Button`.                                                                                                                                                                                         |
| `Tag`                   | A technology or skill chip (JetBrains Mono, `glow` text). For lists use `TechList`, which renders `Tag`s inside a labelled `<ul>`.                                                                                                                                    |
| `Label`                 | Small uppercase mono HUD label (`Player 1`, `Quest 02`). Write normal case, the uppercase is CSS. `rune` adds a decorative diamond. Not a form label.                                                                                                                 |
| `StatTile` / `StatGrid` | Scoreboard values: `StatGrid` is a labelled `<dl>`, each `StatTile` a `dt` (mono label) and `dd` (large glowing value). Values come from content data.                                                                                                                |

Form controls (inputs, selects, textareas) use `fieldControlClasses(invalid)` from `src/components/ui/fieldStyles.ts`: a dark `background` well, a `muted/70` border (`danger` when invalid), 44 px minimum height and a neon border on focus. Every control has a visible `<label>`; hints and errors are linked with `aria-describedby`. `ContactFormField` in `src/components/` lays out one labelled field.

Button variants: `primary` is the glowing blue CTA, one per view; `secondary` is outlined for alternatives; `ghost` is text-only for low-emphasis actions. Join class names with `cx()` from `src/lib/cx.ts`.

## Development

### Stack

- Next.js 16.4.6, App Router, with Cache Components (`cacheComponents: true`) and partial prefetching. Configured in `next.config.ts`.
- React and React DOM 19.3.0.
- TypeScript 5 with `strict` on, `moduleResolution: bundler`, `isolatedModules`, and the `@/*` alias for `src/*` (`tsconfig.json`).
- Tailwind CSS 4.3.3. Design tokens are CSS variables in `src/app/globals.css`; components use token utilities such as `bg-surface` and `text-muted`, not raw colors.
- zod 4 for all content and environment validation.
- npm only. Commit `package-lock.json` and install with `npm ci` or `npm install` (never another package manager).
- Node.js 24, pinned to 24.22.3 in `.node-version` and `.nvmrc`, with `engines` `>=24 <25`. fnm reads either file (auto-switching on `cd` needs fnm's `--use-on-cd` shell setup); nvm users run `nvm use`, which reads `.nvmrc`. Docker images pin `node:24.22.3-alpine3.24`. When upgrading Node, change all of these together: `.node-version`, `.nvmrc`, `engines` in `package.json`, the `@types/node` major, both `FROM` lines in `Dockerfile` and the one in `Dockerfile.dev`, the pin comment in `Dockerfile`, and the Docker pin line in `README.md`.

### Next.js rule

This Next.js version has breaking changes from what you may remember. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code, as described in `AGENTS.md`.

### Project structure

- `src/app/`: pages (`/`, `/about`, `/contact` with its server action in `actions.ts`, `/projects`, `/projects/[slug]`, `/experience`), `error.tsx`, `global-error.tsx`, `not-found.tsx`, and API routes under `api/`.
- `src/components/`: UI components. Co-locate the component's `*.test.tsx`. Base primitives (`Card`, `Button`, `ButtonLink`, `Tag`, `Label`, `StatTile`, `StatGrid`) live in `src/components/ui/`.
- `src/data/`: JSON content (`profile.json`, `projects.json`, `experience.json`).
- `src/lib/schemas/`: zod schemas that validate the content and URLs.
- `src/lib/data/`: `PortfolioRepository` interface and the JSON implementation. Pages and routes call `getRepository()`, never read JSON directly.
- `src/lib/config/`: validated environment (`server.ts` is `server-only`, `public.ts` is for `NEXT_PUBLIC_*`).
- `src/lib/contact/`: the contact form (#32). `schema.ts` (the zod schema, limits and form state, shared by the browser and the server), `spam.ts` (honeypot check), `form-token.ts` (`server-only`, the signed time-to-submit token), `rate-limit.ts` (in-memory per-IP limiter), `email.ts` (the plain-text email), and the `server-only` `submit.ts` (the action's logic), `resend-sender.ts` and `limiter.ts` (per-IP, no-token and global limits). `/contact` stays fully static so the form works without JavaScript.
- `src/lib/chat/`: the chat (#48). `limits.ts` (shared limits), `schema.ts` (request validation), `sse.ts` (SSE encoding and a browser-safe parser), the `server-only` `agent.ts` (the agent adapter and mock agent), `static-answers.ts`, `static-bot.ts` and `reply.ts` (the static chatbot fallback, #59), `conversation.ts` (the browser's in-memory conversation store, `chatStore`), `message-length.ts` (the composer's length counter, counting exactly as the route validates, #52) and `dock-layout.ts` (the floating widget's placement, #53). The UI is `ChatPanel`, `ChatLine`, `ChatComposer`, `ChatIconButton`, `ChatTooltip`, `ChatIcon`, `ChatAvatar`, `ChatRelated`, and the floating `ChatWidget` with its `ChatBubble`, in `src/components/`; the hooks `useDismissibleTooltip` and `useChatDockLayout` are in `src/lib/hooks/`.
- `src/lib/http/`: API helpers (JSON responses, CORS, error wrapper).
- `src/lib/routing/`, `src/lib/images.ts`, `src/lib/format.ts`, `src/lib/cx.ts`, `src/lib/stats.ts`: shared helpers. `src/lib/projects.ts` and `src/lib/experience.ts`: the redaction helpers every project and experience output goes through. `src/lib/skills.ts`: skill ranks, "Used in N quests" counts and the `/projects?tech=` matching. `src/lib/skill-tree.ts`: the About skill map's validation (`findSkillTreeIssues`), derivation and both layouts (`buildSkillMap`, `layoutConstellation`, `layoutWorldTree`) and path highlighting helpers; `src/lib/map-view.ts` (its pan and zoom maths, used by `useMapViewport`), `src/lib/skill-map-layout.ts` (the remembered layout, read with `useSkillMapLayout`) and `src/lib/skill-icons.ts` (the inlined Simple Icons and Lucide icons); the `skillTree` data format is documented in the README. `src/lib/names.ts`: `toNameKey`, the trimmed, lowercased comparison key for technology, skill and company names. `src/lib/hooks/`: client hooks (`usePrefersReducedMotion`, `useMediaQuery`, `FINE_POINTER_QUERY`). `src/lib/arcane-field.ts` and `src/lib/parallax.ts`: the backdrop and parallax geometry and frame loops. `src/lib/collectibles.ts` (the hidden rune shards: id, page, hint) and `src/lib/collectible-progress.ts` (their SSR-safe `localStorage` progress store, read with `useCollectibleProgress`). `src/lib/konami.ts` (the secret-input key-sequence matcher and listener guards for the `EasterEggs` component) and `src/lib/overdrive.ts` (the short "overdrive" effect store, read with `useOverdrive`). `src/lib/command-palette.ts` (the Ctrl+K palette's commands, built on the server from the repository, its filter, shortcut and key handling, and the `paletteStore` shared by `CommandPalette` and the header's `CommandPaletteButton`).
- `src/proxy.ts`: runs for `/projects/:slug` only and answers unknown slugs with a real 404.
- `src/instrumentation.ts` and `src/instrumentation-node.ts`: validate server config at startup.
- `public/`: static assets, including `public/images/`.
- `tests/`: Vitest tests for API routes and pages, plus `setup.ts` and fixtures. `e2e/`: Playwright tests.
- `scripts/`: build helpers (`prepare-standalone.mjs`).

Put new content in `src/data/` and its schema in `src/lib/schemas/`. A new data source needs a repository file, an entry in `DATA_SOURCES` and a `case` in `getRepository()`.

### Quality gates

Every change must pass these before a PR is opened:

- `npm run lint` (ESLint 9 flat config: `eslint-config-next` core web vitals and TypeScript).
- `npm run typecheck` (`next typegen` then `tsc --noEmit`).
- `npm test` (Vitest).
- `npm run format:check` (Prettier). Run `npm run format` to fix. Prettier uses `printWidth: 100` and `prettier-plugin-tailwindcss`, which sorts Tailwind classes.
- `npm run build` (standalone output plus `postbuild`).
- `npm run test:e2e` for any UI or route change.

### Testing

- Unit and component tests: Vitest with jsdom and Testing Library (`@testing-library/react`, `dom`, `jest-dom`, `user-event`). Setup lives in `tests/setup.ts`.
- Test files are `*.test.ts(x)`, either next to the code in `src/` or under `tests/`.
- End-to-end tests: Playwright, Chromium only. They build the app and run the standalone server on port 3100 (`E2E_PORT` overrides it).
- New behavior needs tests.

### Configuration and secrets

- Environment variables are validated with zod at startup. Empty values count as unset.
- Build-time variables (inlined or baked into the build): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CHATBOT_URL`, `DATA_SOURCE`. Changing them requires a rebuild.
- Runtime variables: `CORS_ALLOWED_ORIGINS`, `CONTENT_API_URL`, `CONTENT_API_TOKEN`, and the contact form's `RESEND_API_KEY`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL`, `CONTACT_TRUSTED_PROXY_HOPS` (server-only; the recipient address never reaches the client).
- The full list with defaults is in `.env.example` and the README.
- `.env*` is git-ignored. Only `.env.example` is committed. Never commit secrets.

### Docker

- `npm run docker:dev`: `web` service on port 3000, `next dev` with hot reload, source bind-mounted, polling enabled for WSL.
- `npm run docker:prod`: `prod` profile on port 3001, multi-stage standalone image as a non-root user, with a `/api/health` healthcheck.
- Both Dockerfiles pin the base image. Change both `FROM` lines together.

### Accessibility and performance

Current code evidence only:

- Semantic landmarks and labels: `aria-label` on the main nav and social links, `aria-current="page"` on the active nav link, `aria-labelledby` on page sections.
- Decorative images use `alt=""`. Meaningful images have descriptive alt text.
- Hero and project detail images use `loading="eager"` and `fetchPriority="high"`. Other images use the `next/image` defaults.

Required for new work: all motion (parallax, scroll and hover animations) is reduced or turned off under `prefers-reduced-motion: reduce`. The global baseline in `globals.css`, the `motion-reduce:` utilities and `usePrefersReducedMotion()` do this (see Motion above).

### Hosting and deploy previews

**Decision:** the site is hosted on **Netlify**, connected to the GitHub repository (`mochkai/mochkai-portfolio`). `master` deploys to production, and every pull request builds as a **Deploy Preview** (the link appears on the PR), so changes can be reviewed on a real URL, including on a phone. The Docker image (`Dockerfile`) stays supported as a self-hosting fallback and is what local container previews use.

How it is wired:

- `netlify.toml` holds the build config: `npm run build`, `NEXT_TELEMETRY_DISABLED=1`, and for Deploy Previews and branch deploys `NEXT_PUBLIC_SITE_URL=$DEPLOY_PRIME_URL`, so links and social metadata use the preview's own address. Netlify detects Next.js itself, so no plugin is listed, and the Node version comes from `.nvmrc`.
- Netlify sends `X-Robots-Tag: noindex` on previews and branch deploys by itself, so previews are not indexed.
- **Secrets live only in Netlify, never in the repo.** Under Site configuration → Environment variables, set `RESEND_API_KEY`, `CONTACT_TO_EMAIL` and `CONTACT_FROM_EMAIL` for the **Production** context only. Previews have no keys: the contact form still validates but reports that sending isn't configured, so a test submission can never send email. Set `NEXT_PUBLIC_SITE_URL` to the production URL for Production.
- `NEXT_PUBLIC_*` variables are baked in at build time, so changing one needs a new deploy.

Setting it up or checking it:

1. In Netlify, import the repository from GitHub (Add new project → Import an existing project).
2. Site configuration → Build & deploy → confirm the repository is linked, the production branch is `master`, and **Deploy Previews** are enabled for pull requests.
3. Add the environment variables above, scoped to Production.
4. Open a pull request and wait for the "Deploy Preview" check; the preview URL is in the PR's checks.

If a preview build fails, read the deploy log first: the site relies on Cache Components (PPR) and `output: "standalone"` (used for Docker), the most likely places for Netlify's Next.js runtime to differ from a local build.

### Workflow

- One branch per change, named `<type>/<issue#>-<slug>` (or `<type>/<slug>` when there is no GitHub issue), where `<type>` is a Conventional Commits type (`feat`, `fix`, `chore`, `docs`, ...).
- Every change adds an entry to `changelog.md` under `## [Unreleased]`.
- Open a pull request for review. The human merges into `master`. Do not merge your own PR.
