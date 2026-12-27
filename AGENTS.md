# AGENTS.md — rules for AI agents working on AYRA

## Project
**AYRA** is the umbrella brand and one long-term ecosystem (digital products, AI agents, analytics, communities, content, learning, later virtual worlds). This repository is its **Trading** direction: trading journal, analytics, market center and economic calendar, plan and discipline, quests, XP and achievements, living RPG-style character with wardrobe, Academy; community is planned. Web is the main platform; a Telegram Mini App may reuse the same Next.js app later.
- The company organization is **AYRA UNIVERSE** (OWNER decision 2026-12-26); the umbrella brand is AYRA. The in-app Trading product remains "AYRA Trading".
- Never rename technical names on your own: repo `ayra_trading`, package, API routes, domains, env variables, storage keys (`ayra_*`), DB identifiers.
- Do not describe planned features as implemented. Use the status legend of `docs/ayra/README.md`; real readiness lives in `docs/ayra/roadmap.md`.

Owner: Givi (no coding experience, reads Russian). **Write PR titles/descriptions and questions in Russian. Code, identifiers and commit messages in English.**

## Sources of truth (read before any task)
1. The owner's decisions in the current request / PR — newest wins.
2. `docs/ayra-pack-v1.0.md` — product decisions D-01…D-27 for Trading (highest priority among docs)
3. `docs/ayra-spec-v1.1-quests-community.md`, `v1.2-economy-safety-social.md`, `v1.3-living-character-navigation.md`, `v1.4`, `v1.6`, `v1.7` (later versions override earlier ones), then the stage docs `docs/<area>-*.md`
4. `docs/ayra/` — ecosystem vision, architecture, AI agents, tool registry, roadmap. On a Trading product conflict the Pack/spec wins; report the conflict.
5. `docs/reference/ayra-nav-prototype.html` — behavior and look reference (port to React, do not copy as-is)
6. `docs/TASKS.md` — historical task queue T0–T14 (status not maintained). The current task comes from the owner. Work on ONE task per PR.

## Stack
Next.js 14 (App Router) + TypeScript (strict) + Tailwind CSS + lucide-react; Supabase (Postgres/Auth/Storage/RLS, migrations in `supabase/migrations`); Vercel hosting. No other major dependencies without asking.

## Hard rules
- No blockchain, tokens, NFTs, crypto-wallet code, real-money payments, or real-money economy. The in-game currency (Coins) is earned only, never bought, sold, or withdrawn.
- No financial advice, trading signals, or guaranteed-profit wording. Analysis content carries the disclaimer "Не является финансовой рекомендацией".
- Do not invent business numbers (prices, limits, KPIs). Use clearly marked placeholders and list them in the PR.
- Never commit secrets (keys, tokens, `.env`). Use environment variables and `.env.example`.
- Never run destructive or irreversible operations (deleting data, force-push, production migrations, dropping tables) without explicit owner approval in the PR discussion.
- Economy/XP rules (when backend exists): server-authoritative, append-only ledger, idempotent rewards, daily caps (see v1.2 spec). Never trust client-calculated rewards.
- Age 16+. 16–17 mode restrictions are defined in the Pack (section 15.3).
- No punishments for missed quests, no body-shape changes of the character from activity, no guilt-driven mechanics (see v1.1, v1.3).

## Code & UX conventions
- All user-visible text goes through an i18n dictionary (ru/en). No hardcoded strings in components after T1. В состоянии не хранить переведённые строки; значения по умолчанию отображаются из словаря. Ники только латиницей.
- Design tokens (Tailwind theme / CSS variables): dark graphite surfaces, violet `#50348f` / `#a38ad1`, gold `#d6a94a` only for achievements/rare items. Serif font for names/levels. Animations only for meaningful state changes; respect `prefers-reduced-motion`.
- Navigation is fixed: Home, Journal, Market, Quests, Community, Academy; profile card in the left sidebar above Settings/Help; plan chip (Free/Pro/Elite) next to the bell opens `/plans`.
- Mobile-first responsive; sidebar becomes bottom navigation; no horizontal scroll bars inside tab rows (hide scrollbars).
- Accessibility: focus-visible states, semantic buttons/links, sufficient contrast.
- Keep components small; shared logic in `lib/`; types in TypeScript, no `any` unless justified.

## Definition of done (every PR)
- `npx tsc --noEmit` and `npm run build` pass; CI green.
- Works at 360px and 1440px widths.
- PR description (Russian): what changed, how to check (steps), screenshots if UI, open questions, placeholders used.
- If anything is ambiguous, ask in the PR instead of guessing.

## AI agents (owner decision 2026-12-26)
- Read [AYRA UNIVERSE Organization V3](docs/AYRA_UNIVERSE_ORGANIZATION_V3.md) for the authoritative company roles and employee IDs.
- OWNER retains final signature. AYRA CORE (AYRA-000, ChatGPT/Codex) oversees architecture, independent audit, company knowledge and financial review before OWNER signature. AYRA SENTINEL (AYRA-001, Claude) directs project development; AYRA CODING (AYRA-003, OpenCode) is its deputy. AYRA ORACLE (AYRA-002, Gemini) is company manager and independent reviewer. AYRA OPERATIONS (AYRA-004, OpenClaw) handles operations; AYRA ASSISTANT (AYRA-005, Monitor) supports OWNER. These numbers are registry epoch 3.0.0 (since 2026-12-27); older documents use other numbers, see the table there. A position gives no extra rights.
- Branches and folders: `claude/*` — SENTINEL (Claude Code), own git worktree; `opencode/*` — CODING (OpenCode), own git worktree, opened as Draft PR only after a PASS of ORACLE; `codex/*` — CORE (Codex), main folder.
- Google Jules is no longer used (`docs/archive/JULES_PROMPT.md`).
- Each agent works only in its own folder and branch from fresh `main`; never switch branches or edit files in another agent's folder. List planned files at the start; report overlaps in shared areas (i18n dictionaries, `lib/game-context.tsx`, Supabase migration numbers, navigation, Home) before touching them.
- Draft PRs only. **The owner alone merges**, applies production migrations and changes Vercel/Supabase settings.
- Independent review: for economy, money/financial accuracy, data deletion, RLS and auth, CORE reviews before the owner decides, using independent evidence and ORACLE review as appropriate. An author is never the final reviewer of their own change.
- Needs owner approval first: merge; SQL/migrations/RLS; auth, economy and deletion logic; production; secrets; CI changes; new dependencies; new hooks, MCP servers, orchestrators or subagents; paid APIs; actions in external accounts (GitHub apps, tokens).
- Installed skills/plugins are tools, not AYRA agents. Registry and limits: `docs/ayra/tool-registry.md`; agent model: `docs/ayra/agent-architecture.md`. Keep long tool descriptions out of always-loaded instructions.
- Keep knowledge current: a PR that changes feature readiness updates `docs/ayra/roadmap.md`; a tool change updates `docs/ayra/tool-registry.md`.

## Efficient development protocol (owner decision 2026-11-29)
- Audit the task's files first; expand only for a concrete dependency or risk.
- Run targeted unit/E2E, TypeScript and lint. Add integration, financial, security or concurrency checks when affected. Do not duplicate full CI locally without a reason.
- Use a small representative RU/EN desktop/mobile screenshot set; avoid redundant galleries.
- After pushing a Draft PR, verify the workflow started, report its URL and PASS/PENDING/FAIL status, then stop. No CI polling or active-session waiting.
- On CI failure, inspect the specific failure, attempt targeted reproduction, compare flaky cases with main. At most one failed-job rerun without a new owner decision. Do not change unrelated auth/security code to obtain green CI.
- Report PR, HEAD, changes, tests, limitations and required owner action concisely. Never claim an unrelated flaky scenario was fixed.
- Keep full necessary safety checks for financial accuracy, RLS, migrations, authentication and destructive operations. Do not weaken mandatory CI, branch protection or production safeguards.
