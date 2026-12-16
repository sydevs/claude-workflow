# CLAUDE.md

This file gives Claude Code guidance for this workspace.

## This directory is a workspace, not a repository

`WeMeditate/` is a VS Code multi-root workspace (`WeMeditate.code-workspace`) with six
independent git repositories, all under the `sydevs` GitHub org. This level has no git repo, no
package manager, and no build. Every command runs inside one project. This file, the workspace file
and `.mcp.json` are links into `claude-workflow/workspace/`, so change them by a PR there.

**Each project's own `CLAUDE.md` is its authority.** This file covers only two things: which
project is which, and the contracts between them. Read a project's own guide before you edit it.

| Project | Role | Stack | Deploys to | Guide |
| --- | --- | --- | --- | --- |
| [SahajCloud/](SahajCloud/) | Headless CMS — the source of truth for all content | Next.js 16 + PayloadCMS 3 + PostgreSQL, pnpm | Railway (`cloud.sydevelopers.com`) | [CLAUDE.md](SahajCloud/CLAUDE.md) (symlink to `AGENTS.md`) |
| [WeMeditateWeb/](WeMeditateWeb/) | We Meditate public site, SSR | Vike + React 19 + Hono + Tailwind, pnpm | Cloudflare Workers | [CLAUDE.md](WeMeditateWeb/CLAUDE.md) |
| [WeMeditateApp/](WeMeditateApp/) | We Meditate mobile app (private repo) | Flutter 3.35 via FVM, Bloc/Cubit, Hive cache | App Store / Play Store releases | [CLAUDE.md](WeMeditateApp/CLAUDE.md) (a separate file from `AGENTS.md`, not a symlink) |
| [SahajAtlasWeb/](SahajAtlasWeb/) | Sahaj Atlas — a map of meditation classes, embeddable as `<sahaj-atlas>` | Vite + React 19 + Radix + Mapbox GL, pnpm | Cloudflare Workers static assets (`sahajatlas.com`) | [CLAUDE.md](SahajAtlasWeb/CLAUDE.md) |
| [SahajAtlasWordpress/](SahajAtlasWordpress/) | WordPress plugin for the atlas widget on self-hosted sites | Plain PHP, **no build step**, pnpm only for the test harness | GitHub Releases zip | [CLAUDE.md](SahajAtlasWordpress/CLAUDE.md) |
| [claude-workflow/](claude-workflow/) | Shared Claude Code workflow plugin, plus the autonomous loop that runs it across the web repos and the plugin | Markdown skills + node hooks, **no package manager** | Consumed live from `main` — merging is the deploy | [CLAUDE.md](claude-workflow/CLAUDE.md) (symlink to `AGENTS.md`; [README.md](claude-workflow/README.md) says what the plugin is) |

## How they fit together

```
                 SahajCloud  (PayloadCMS — Events, Regions, Pages, Meditations, Clients, …)
                  ▲       ▲
   Payload SDK /  │       │  REST + Payload SDK (server-side, SAHAJCLOUD_API_KEY)
   REST, per-key  │       │
            SahajAtlasWeb  WeMeditateWeb  ──renders──►  <sahaj-atlas> on /map/*
                  ▲                                            │
                  └── auto.js loader ◄─────────────────────────┘
                  ▲
            SahajAtlasWordpress  (prints <sahaj-atlas> + enqueues auto.js on 13 client sites)
```

SahajCloud is upstream of everything. Two atlas hosts — WeMeditateWeb's `/map` routes and the
WordPress plugin — skip the CMS for the map's data (WeMeditateWeb still reads SahajCloud's atlas
SEO and sitemap endpoints). Both load `https://sahajatlas.com/auto.js?key=…`.
The widget itself reads the data.

## Which site is which

`wemeditate.com` is still the legacy Rails site. The new WeMeditateWeb runs at
`wemeditate-web.contact-c66.workers.dev` until launch. SahajCloud's `WEMEDITATE_WEB_URL` names the
first (public links, canonicals) and `WEMEDITATE_PREVIEW_URL` the second (live preview). Nothing a
visitor can have saved points at the new site yet.

## Cross-repo contracts

These are the couplings that break silently. None of them is visible from inside one repo.

**Generated Payload types are copied, not published.** `SahajAtlasWeb` and `WeMeditateWeb` each
run `pnpm types:cms`. It fetches SahajCloud's `src/payload-types.ts` (SahajAtlasWeb also fetches
the Events response types, and records the source commit in `provenance.json`) from **`main`**
on raw.githubusercontent, then strips the module augmentation. A schema change needs three
steps: `pnpm generate:types` in SahajCloud, merge to `main`, then `pnpm types:cms` in each
consumer. A consumer pinned to an unmerged branch silently keeps the old shape. Other files are
copied the same way (the atlas URL contract, the translation-preview module). The full list,
and the re-sync the loop runs for it, is `contractSync` in `claude-workflow/loop-config.json`.

**API access uses per-client records with roles.** SahajCloud's `Clients` collection issues the
keys both frontends use, gated by roles such as `sahaj-atlas-client`. Production and local clients
hold different roles: WeMeditateWeb's local client lacks the atlas role, so `/api/atlas/seo`
returns 403 locally but works on the deploy. Atlas reads must degrade, never fail with a 500 — a
local 403 is usually a configuration gap, not a bug (see `WeMeditateWeb/server/sahajcloud/atlas.ts` and
`WeMeditateWeb/docs/local-environment.md`).

**The mobile app reads SahajCloud as raw Payload REST, and an installed release cannot be
updated.** WeMeditateApp sends `Authorization: clients API-Key` with an explicit `select` for every
read (`lib/data/*/datasources/`), and keeps reading whatever shape it shipped with until users
update. So a field the app reads is removed in two steps: SahajCloud keeps a compatible copy, the
app ships a release reading the new shape, and only then does a follow-up drop the copy. A select
key naming a field that no longer exists is ignored, not refused. Live example (SahajCloud #1016):
a Path Step's subtitles moved onto the files it uses — `introAudio.subtitles` and
`panels[].media.subtitles` — and `lessons.introSubtitles` stays as a computed copy until the app
release reading `introAudio.subtitles` is out.

**The embed contract lives in `SahajAtlasWeb/docs/embedding.md`** — the only documentation a host
site reads, with two in-tree consumers: WeMeditateWeb's `lib/atlas/embed.ts` and the WordPress
plugin's templates. A host can observe script-URL parameters, the CSP and Permissions-Policy
requirements, sizing rules, and the URL shape. Change any of these in the guide and in
`CHANGELOG.md`, in the same PR as the code, then check both hosts. Sizing and routing have each
broken once: `routing=path` needs the client record's canonical embed (without it the widget
falls back to query routing), and the widget sizes itself inline, so a host never gives it a
height.

## Commands

Every web project uses **pnpm**, never `npm` or `yarn`. The `workflow` plugin's `block-wrong-bash`
hook blocks them wherever the plugin is enabled. WeMeditateApp uses `fvm flutter` and `make`
instead. Each JS repo pins Node in `.node-version` (there is no `.nvmrc`), and the pins differ
between repos: read the file in the project you are in. The WordPress plugin uses pnpm only for
its `wp-playground-cli` test harness.

Each repo's guide describes its own targeted-validation policy. Follow that policy. Do not run
full test suites by default.

## Starting work

Type `/workflow-help` for the commands. `/workflow:start-change` for a small change or a bug,
`/workflow:start-feature` for anything larger, `/workflow:continue-pr` for an open pull request.
Without a command, work by `shared-local-session`'s rules in the `workflow` plugin all the same.

## Working across repos

- **Always work in a git worktree, never in a project's main checkout.** Each project directory
  listed above is the main checkout and stays on `main`. Do not edit files, switch branches,
  commit or run dev servers there unless the user specifically tells you to. For any change,
  create a worktree first (`EnterWorktree`, or `git worktree add` under the project's
  `.claude/worktrees/`) and do all work inside it. Reading files and running read-only `git`
  commands in the main checkout is fine.
- **Run `git` from inside the project directory.** The `workflow` plugin's `block-wrong-bash` hook
  blocks `git -C <path>` and `cd <path> && git …` for a path inside the current repo. Branches
  diverge per repo. Check which branch you are on.
- Commit trailers, PR workflow, and MCP server preferences are set **per repo**. Take them from
  that repo's own guide, never from a sibling repo.
- A change that spans repos needs one PR per repo. No commit spans repos atomically. Ship the
  producer first (SahajCloud schema, then the atlas widget), and ship the consumers after.
