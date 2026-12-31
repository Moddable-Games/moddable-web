# moddable-web

Static site generator for [moddable.games](https://moddable.games) — replaces the current client-rendered `moddable-website` repo with server-side built HTML.

## Architecture

### Four-repo model

| Repo | Domain | Hosting | Role |
|------|--------|---------|------|
| **moddable-engine** | engine.moddable.games | GitHub Pages (static) | Game logic SDK (play modules, AI, validation) + asset galleries (pieces, boards, tiles) |
| **moddable-rules** | rules.moddable.games | GitHub Pages (static) | Rulebooks (markdown → HTML) + JSON API (metadata, oracles, entities) |
| **moddable-web** (this) | moddable.games | Cloudflare Workers (static assets) | Marketing site (Python SSG) + JSON API (mods, news, team, stats) |
| **moddable-tools** | tools.moddable.games | Cloudflare Worker (private) | MCP server, REST API, game sessions, Discord bot — the ONLY compute |

### Data flow

```
moddable-engine (static: SDK modules + gallery JSON)
moddable-rules  (static: markdown + metadata JSON API)
moddable-web    (static: marketing JSON API)
       │  │  │
       ▼  ▼  ▼
moddable-tools (Worker: imports engine SDK at bundle time,
                fetches rules + web + engine APIs at runtime,
                runs all compute, serves MCP + REST + game sessions)
```

### Key principles

1. **Tools is the only compute** — the single Cloudflare Worker, the only private repo; imports engine SDK, fetches from all three static APIs at runtime
2. **Engine is a public library, not a service** — publishes importable JS modules (move gen, AI, validation, rendering, play modules for local/pass-and-play); tools bundles them at deploy time; engine's static site serves galleries and enables local play without sessions
3. **Every other repo serves static JSON APIs** — predictable URLs at their domains, no Workers needed, consumable by tools or any external client
4. **Web is the marketing site** — moddable.games; all content JSON-driven so tools, Discord bot, and agents can consume the same material
5. **Rules stays separate** — rules.moddable.games renders its own markdown; also exposes structured JSON (game metadata, oracle tables, entity indexes) for tools to fetch at runtime
6. **moddable-website deprecated** — this repo replaces it; the old site is being archived
7. **Tools is private** — holds secrets, Durable Objects for multiplayer sessions, player state, PvP logic; the only repo that needs to be private. Engine handles local play (vs AI, pass-and-play) publicly; tools adds the networked/session layer on top

### Agent-readiness by design

The SSG produces real HTML content (not JS-rendered shells), making pages natively consumable by AI agents. Discovery files (robots.txt, llms.txt, .well-known/mcp.json, agent-skills) are generated as part of the build.

## SSG: Custom Python (zero dependencies)

A single `build/build.py` script using only Python standard library. No pip, no venv, no node_modules.

### Template engine

- `{{variable}}` — substitution
- `{{{raw}}}` — unescaped HTML
- `{{>partial}}` — includes
- `{{#each items}}...{{/each}}` — loops
- `{{#if value}}...{{/if}}` — conditionals

### Data sources

All content is JSON-driven so that multiple consumers (website, Discord bot, API clients, AI agents) can access the same material.

| Source | Method | Content |
|--------|--------|---------|
| Universal stats API | `tools.moddable.games/api/stats` fetched at build time | Live counts from all 4 projects → `data/counts.json` |
| Local JSON | `data/*.json` with `{{counts.X}}` substitution | Marketing content: page copy, descriptions, features, hero configs, nav, team, news, meta |

**Universal stats** = the build fetches `tools.moddable.games/api/stats` which aggregates live counts from engine, rules, tools, and web. These are written to `data/counts.json` and substituted into all data files via `{{counts.X}}` placeholders. Falls back gracefully if offline.

**Local JSON** = authored marketing content for the site. Structured as JSON (not markdown) so the same data can be served via API to other consumers (Discord bot, AI agents, partner integrations). Numbers in these files ALWAYS use `{{counts.X}}` — never hardcode stats.

**Web's own stats** = the build generates `.well-known/stats.json` with page count, news articles, mods listed, etc. This feeds back into the universal endpoint.

Rules content lives at rules.moddable.games — this site links to it but does not import or render it.

### Build process

```
python build/build.py
```

1. Fetches universal stats from `tools.moddable.games/api/stats` → refreshes `data/counts.json`
2. Loads all data JSON (with `{{counts.X}}` substitution applied)
3. Renders all templates → writes static HTML
4. Generates `.well-known/stats.json` (Web's contribution to universal endpoint)
5. Generates discovery files (sitemap.xml, llms.txt, .well-known/*)
6. Bundles CSS per page

Output goes directly to repo root. Cloudflare Pages deploys from `main`.

## Universal stats

All stats across the ecosystem are dynamically derived — zero hardcoded numbers.

```
engine.moddable.games/api/stats.json  ─┐
rules.moddable.games/api/stats.json   ─┤
tools (local stats)                    ─┼─→ tools.moddable.games/api/stats (universal)
moddable.games/.well-known/stats.json  ─┘
                                            │
                                            ▼
                              build.py fetches → data/counts.json → {{counts.X}} in templates
```

## JavaScript philosophy

JS is for interface/UX only — never for content rendering or data fetching at runtime.

**JS does:**
- Hamburger menu toggle
- Dropdown hover interactions
- Scroll-reveal animations
- Hero parallax effects
- Cmd+K search overlay
- Mobile nav behaviour

**JS does NOT:**
- Render cards, lists, or page content
- Fetch data from APIs at runtime
- Build navigation or footer
- Inject text, stats, or descriptions

Everything the user reads is baked into HTML at build time. If a page has no JS enabled, all content is still visible and readable.

## Directory structure (target)

```
/
├── build/
│   ├── build.py              ← main build script
│   └── templates/
│       ├── _base.html        ← document shell (head, body open/close)
│       ├── _navbar.html      ← static navbar partial
│       ├── _footer.html      ← static footer partial
│       ├── _hero.html        ← hero section partial
│       ├── _card-mod.html    ← mod card partial
│       ├── _card-game.html   ← game card partial
│       ├── about.html
│       ├── community.html
│       ├── mods-index.html
│       ├── mod-detail.html
│       └── ...
├── data/
│   ├── nav.json              ← navigation structure
│   ├── heroes.json           ← hero configs per page
│   └── meta.json             ← OG tags, page titles, descriptions
├── css/
│   └── _mg.css               ← shared design system (carried from current site)
├── js/
│   └── mg-enhance.js         ← thin UX-only JS (hamburger, parallax, reveal, search)
├── img/                       ← static assets
├── .well-known/               ← agent discovery files (generated by build)
├── robots.txt                 ← generated by build
├── sitemap.xml                ← generated by build
├── llms.txt                   ← generated by build
├── version.txt
├── bump.sh
└── index.html                 ← built output (committed, serves via GitHub Pages)
```

## What this is NOT

- **Not a redesign** — all pages look identical to the current site
- **Not a rewrite** — same content, same copy, same styles; the only changes are structural (templates instead of JS rendering)
- **Not a restyling** — CSS is carried over as-is, not refactored or rewritten
- **Not a content refresh** — all text, descriptions, and copy stay exactly as they are
- **Not a framework migration** — no React, no Astro, no Next
- **Not blocking on engine migration** — can start now with direct data file reads

The goal is to move from client-rendered to server-built while changing as little as possible. If a page looks different after migration, that's a bug.

## Changelog

#### 2026-12-31
- Plans page at `/plans/` (with `/pricing/` redirecting): a large Free block, then Supporter and Creator side by side, promises, questions and a call to play. Prices, limits and perks come from the tools plans feed at build time (cached in `data/plans-api.json`); a perk that isn't live yet is listed as coming, never as included
- Each paid plan has Pay monthly and Pay yearly buttons to the tools account page, which signs people in and takes payment through Revolut. They show only while the plans feed says billing is open, and read "Coming soon" otherwise
- Plans is linked under About in the menu and as "Free to play" in the footer, and is in the sitemap, search and llms.txt, with its own sharing image priced from the feed
- Free-plan limits are quotable in any copy as counts, taken from the plans feed
- Scroll-reveal staggers cards within their own grid instead of across the whole page, so cards far down a long page no longer wait seconds to appear
- Two-column icon cards (`columns: "2"`)

#### 2026-12-28
- Rebuilt against the latest engine, rules and tools: the Oracles page gains cards for three new RPG hubs (Masks: A New Generation, the Black Flag Reference Document and the System Reference Document 5.2.1), and every count fed by the stats API is current

#### 2026-12-18
- Rebuilt against the latest engine, rules and tools: 18 RPG systems, 58 rulebook games, 745 oracle tables, and four new engine families on the developers page (Italian 40-card, French 32-card, Russian 36-card and Tarot 78-card games)
- Oracles page counts only the RPG systems that have oracle tables (9 of 18), read from the stats feed as `oracle_systems`, instead of a hand-kept list of ten
- Oracles page: a card for each of the 18 RPG hubs under the widget, built from the rules catalogue (cached in `data/rpg-hubs.json`), showing oracle tables or rules pages and linking to the hub, then a call to the engine's Generate page for characters, hex maps and tables
- Tools hub: the Oracles card reads its system and entity counts from the stats feed instead of "10 systems, 3000+ entities"
- Developers pages: Code Mode scripts need a free account, which an MCP client can sign into at `/mcp/account`; the "no rate limits" claim is gone

#### 2026-12-15
- No inline styles: the colours, gradients and background images the templates take from the data now leave the build as classes named from a hash of their declarations, written once into `css/generated-styles.css` (106 rules) and loaded on every page; computed styles were checked identical on all 56 pages. The news results bar uses `hidden` instead of a style toggle
- Footer: ForgeHorde in the Developers column, matching the top nav
- Play page: a bar across the top of the board names the game and says whose move it is; when a game ends it turns cyan with the result and a New game button, and it stays with the board in fullscreen, so a finished game never looks frozen
- Play page: Rules and Fullscreen buttons side by side in the sidebar; Fullscreen shows only the table (the browser's own fullscreen, or a full-window panel where a browser has none), with an exit button and Esc
- Play has its own colour, cyan, shared by its nav highlight, hero, eyebrow and New game button, and a full top-level hero like its neighbours: left-aligned two-line title with "games" in cyan and an animated board on the right
- Play sits between Developers and About in the main nav
- Play page: a new game loads out of sight and replaces the current board when it is ready, so switching never shows a half-loaded page
- Every page declares its share image size (1200×630) with alt text and the @ModdableGames handle, so link previews can show the large card instead of a cropped thumbnail
- Play page: choosing another game loads its board straight away (the engine embed changes variant in place but not family, so the board now reloads for a new family), and families without a standard variant open on the one most people mean: English draughts, Kalah, Nine Men's Morris
- The variant count beside the 46 rulebooks is now the rules site's own headline figure (336: rule variants plus component games), so the homepage, games page and rules site agree
- Play page (`/play/`), first item in the main nav, linked first in the footer's Games column and listed in the sitemap and search: every engine family and variant against the computer in the site's own design, with the board from the engine embed, a link to each variant's rules, and routes on to rooms, embeds, the MCP tools and the engine. The address carries the game (`?family=chess&variant=almost-chess`), and the retired chess.moddable.games sends its players here. Its share card shows real chess, xiangqi and shogi boards from the engine
- Chess links in news articles and the chess detail page open the new play page instead of the engine's
- The chess page's Play and Docs buttons, its GitHub link and the chess links in four news articles now open the engine (`engine.moddable.games/play/?family=chess`, chess docs) instead of the retired chess.moddable.games, which now redirects there; the stale MCE version stat is replaced by the live family count

#### 2026-12-08
- ForgeHorde page at `/forgehorde/`, listed in the Developers menu and as a card on the Developers page: what it makes (pictures, music and voices, video), its Design, Video, Audio and Sprite editors with screenshots, and links to forge.moddable.games and the MIT-licensed repository
- Heroes with a side graphic keep their buttons aligned with the text instead of centred
- Icon card sections can set `columns` (4 lays out in one row on desktop, two on tablets); an odd last card on the Developers page spans the full row
- Press-kit and ForgeHorde screenshot captions are no longer underlined
- Hex map links (Generate Map buttons, Colony, news figures) open the engine's play page (`engine.moddable.games/play/?game=X`) instead of the legacy hex.moddable.games generator
- Tools API page lists the Skills, Code Mode and Feedback namespaces, with tool counts from the universal stats
- Engine page's topology count comes from engine stats instead of being written by hand
- `/engines/moddable-chess/` redirects to the engine page; production had been serving a stale build of the old page with broken asset paths. News articles link to `/developers/engine/` directly
- Markdown links to other sites open in a new tab, and so does the Live Server menu link

#### 2026-09-30
- Search rule results use the deep link returned by the rules search API instead of building a stale `dist/` URL, and no longer show "undefined" after the game title
- Search results for games link to the right pages and carry their descriptions
- Linked cards (such as the Augmented Mods cards on game pages) are no longer underlined

#### 2026-09-29
- Engine page lists every playable family from the engine's own stats, named and described from the rules catalogue, each linking to its showcase page on engine.moddable.games; cached in `data/engine-families.json` for offline builds
- Engine architecture cards corrected: eight topologies, MCTS alongside minimax, no stale package count; CTA links to the SDK capabilities table
- Fixed empty "passing tests" stat and "+ tests" card title on the engine page, and a raw `{{counts.ai_tools}}` placeholder on the homepage
- Tools "namespaces" count now derives from the tools namespace list, since the tools `families` figure now means engine game families
- Build warns when a data file references a `{{counts.X}}` key that counts.json lacks
- Hexmaps engine card links to the engine's hex maps docs rather than the Hex connection game
- Developers, API and search copy no longer name only the original six families

#### 2026-08-19
- Removed `dist/` prefix from all rules.moddable.games URLs in news articles, home.json, and search widget
- Fixed stale `moddable-chess` slug → `chess` in rules links

#### 2026-08-17
- Fix chess puzzle board rendering for non-8x8 variants (closes #17): pass variantSlug to renderer, use pre-computed position field, delete all hand-rolled FEN mutators and delegate move application to tools API

#### 2026-08-16
- Fix mobile overflow on tool pages: added overflow:hidden to .tool-card preventing iframe embeds from blowing out viewport width
- Chess embed uses aspect-ratio:1 on mobile so the board scales proportionally instead of fixed 560px height

#### 2026-08-09
- Universal stats system: build fetches `tools.moddable.games/api/stats` at start, refreshes all counts dynamically
- Web generates `.well-known/stats.json` (page count, news, mods, tools showcased) — feeds into universal endpoint
- All data JSON files converted to `{{counts.X}}` — zero hardcoded stats remaining
- Added counts keys: rules_variants, rules_families, rpg_systems, oracle_tables, entities, engine_board_families
- Removed duplicate counts (chess_variants vs engine_variants clarified: chess=family-specific playable, engine=total playable)
- Fixed stale values across site: pieces 96→115, tools 81→84, puzzles 1557→1876, games 3→46, variants 147→296
- Agent-readiness: build now generates full discovery layer (sitemap.xml, robots.txt, llms.txt, auth.md, .well-known/mcp.json, .well-known/mcp/server-card.json, .well-known/api-catalog, .well-known/agent-skills/index.json)
- Added _headers file for Cloudflare Pages Link response headers (RFC 8288 agent discovery)
- MCP server card updated to SEP-1649 format (serverInfo.name, serverInfo.version, transport, capabilities)
- API catalog added per RFC 9727 (linkset+json pointing to REST API and MCP endpoints)
- Content-Signal directives in robots.txt (ai-train=yes, search=yes, ai-input=yes)
- Created issues for agent-readiness across all repos: moddable-tools #24/#25, moddable-engine #104, moddable-rules #251

#### 2026-08-14
- chess_variants now derived from engine.playableByFamily.chess API (was hardcoded to 100, now 136)
- Community page bot commands fetched dynamically from tools.moddable.games/api/bot-commands at build time
- Removed stale commands (/validate, /openings, /moves, /analyze), added 12 new ones (32 total across 10 groups)
- Added User-Agent header to all API fetches (Cloudflare was blocking Python's default UA, causing silent fallback)
- Stats refreshed: engine_variants 133→169, chess_variants 100→136, tool_count 84→85

#### 2026-08-11
- Switched to hosted SDK from tools.moddable.games/sdk.js (deleted local copy)
- Tools index page now embeds live rules widget and tabbed gamenight widget
- Fixed single-tab widgets showing unnecessary tab bar (source fix in moddable-tools)
- API page namespace cards now deep-link to anchored sections on tools.moddable.games
- Decks page supports hash-based tab selection (#custom deep-links to custom builder)
- Embedded interactive API explorer widget on /developers/api/ page (dark theme, inside CTA card)
- Added embed section type and js_files support to page template
- Added SDK explorer() method + theme param to moddable-tools SDK
- Fixed explorer embed infinite resize loop (100vh → fixed height)
- Added predeploy sync script to eliminate SDK source drift in moddable-tools
- Closed #10, #11, #12, #13, #14

#### 2026-08-07
- PRODUCTION LAUNCH — moddable.games now served by this repo via Cloudflare Workers
- Wired oracles, talisman, and nukes embed widgets (all three now live from tools.moddable.games)
- All 7 tool pages fully functional with production embeds — zero remaining stub pages
- Added wrangler.jsonc + .assetsignore for Cloudflare Pages Worker deployment
- Created dev branch (local development); main = production deploys
- moddable-website archived
- Closed final open issue (#1 Visual QA)
- All API URLs switched from staging to production (tools.moddable.games is live with 81 tools)
- New unified Engine page at /developers/engine/ (133 variants, 6 families, assets, SDK)
- New /developers/api/ page (8 namespaces, connection methods, CTA to live explorer)
- New /developers/examples/ page (6 build ideas)
- Cmd+K universal search overlay (local index + rules API search)
- Engines removed from top-level nav, consolidated under Developers
- Legacy /engines/* URLs meta-redirect to /developers/engine/
- Updated tool/variant counts (all derived from universal stats API)
- Added icon-card style to section-cards partial (accent borders, 3-col grid)
- Developers index now 2x2 grid with 4 cards
- Version bumped to 2.1.0

#### 2026-07-27
- Integrated @moddable/tools-sdk (v0.2.0) for all tool page embeds and API calls
- All tool pages now use SDK embed helpers instead of manual iframe creation
- Chess puzzles use tools.chess.renderSvg() instead of raw fetch
- Dice, decks, oracles: full-width tabbed layout (embed provides own chrome)
- TI4, nukes, talisman: hex map card + embed section below (awaiting tools-side deploy for tools embeds)
- Hexmap controls reclassed to proper hexmap-embed CSS (no longer borrowing chess styles)
- Removed redundant jumpnavs where embed widgets provide internal navigation
- Template extended with embed_id section for bare embed containers below cards
- Closed #2 (superseded by SDK approach), closed #4 (SDK integration complete)
- Created moddable-tools #19 (chess SVG missing pieces), #20 (embed card mode)

#### 2026-07-25
- Tool sub-pages: 7 per-game tool page shells built (ti, talisman, nukes, dice, decks, chess, oracles)
- New template: tools-page.html handles 3 layout variants (card-based, tabbed, duo) via data flags
- tools-pages.json: per-page config (slug, CSS/JS, jumpnav, tool cards, engine bands)
- Per-game CSS copied from original site (9 files)
- Heroes + meta entries for all 7 tool sub-pages
- 52 pages total, 12 templates
- GitHub issue #2: complete inventory of 48 interactive mount points awaiting moddable-tools JS
- Phase 3 complete: detail pages (7 mods, 3 games, 2 engines, 4 team members)
- News articles: 14 pages from markdown with HTML passthrough (callouts, figures, video embeds)
- Markdown converter with lede detection, HTML block passthrough, heading ID generation
- counts.json: single-source dynamic numbers (tool count, variant count, etc.) substituted at build time
- Image consolidation: all assets under img/ (press, team, news, og, tools)
- OG image generation scripts (Pillow-based, data-driven from heroes.json/meta.json)
- Subscribe/submit pages fixed to match original (3-step form, benefits section, correct class prefixes)
- Article template: 3-column layout with author card, TOC, share buttons, related posts
- Detail template: fully section-driven (each page declares its own section order, types, headings)

#### 2026-07-24
- Phase 0-2 complete: SSG infrastructure, 15 pages built
- Custom Python template engine with nested block support
- Per-page CSS bundling (build-time concatenation)
- --base flag for local development under subdirectories
- 7 templates producing all pages (page.html handles 8 via data-driven sections)
- Homepage built with all sections (hero, gallery, featured, dev band, nukes, news, community)
- All CSS and fonts carried from moddable-website
- UX-only JS (hamburger, dropdown, parallax, scroll-reveal)

#### 2026-07-23
- Repository created
- Architecture plan documented
- Parallel workstream model established
