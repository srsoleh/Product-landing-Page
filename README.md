# Udhaar Khata — Offline-First Credit Ledger PWA

**Built by SR SOLEH** · Edversity Practical Assignment (Agentic AI Engineering)

An offline-first Progressive Web App (PWA) credit ledger for small shops built on PostgreSQL (local PGlite + Docker / Neon PostgreSQL), engineered using an **Antigravity agentic workflow**.

## Quick Start (Runs on Any Machine with Node.js >= 18)

```bash
npm install    # Installs pg + Tailwind CSS v4 CLI
npm run css    # Compiles src/input.css -> styles.css (Tailwind CSS v4, offline-ready)
npm start      # Serves the landing page & interactive offline PWA at http://127.0.0.1:4173
npm run lint   # Validates all JS/MJS syntax, JSON configs, and DOM bindings
npm run build  # Compiles Tailwind CSS and packages static PWA assets into dist/
```

No external CDN access is required.

### Connect Live PostgreSQL (Local Docker / Neon)

1. Create a `.env` file in the project root (ignored by Git):
   ```env
   DATABASE_URL=postgresql://<user>:<password>@<host>:<port>/defaultdb?sslmode=require
   ```
2. Run `npm start` — the server automatically creates the 3 tables from `db/schema.sql` and exposes:
   - `GET /api/health` — Database connection status
   - `POST /api/sync` — Idempotent `ON CONFLICT (id) DO UPDATE` sync from the web app
   - `GET /api/ledger` — Inspect live rows stored in PostgreSQL

## Agentic Environment (Antigravity Mapping)

| Assignment Requirement | Claude Code Convention | Antigravity Implementation in This Repo |
| :--- | :--- | :--- |
| **1. Agent instructions** | `CLAUDE.md` / `AGENTS.md` | [`AGENTS.md`](./AGENTS.md) — project description, stack, commands, conventions, Definition of Done |
| **2. MCP integration (>= 2)** | `.mcp.json` | [`.agents/mcp_config.json`](./.agents/mcp_config.json) — `context7` & `postgres` (zero secrets) + live **Figma MCP** (`figma_figma` used via `get_design_context` & `get_screenshot` for the Airweave-inspired obsidian glass UI & animated circuit hub) |
| **3. Sub-agents (>= 3)** | `.claude/agents/` | [`.agents/agents/`](./.agents/agents/) — `copywriter.md`, `ui-builder.md`, `qa-reviewer.md` (distinct roles & restricted tools) |
| **4. Skills (>= 2 + brand)** | `.claude/skills/` | [`.agents/skills/`](./.agents/skills/) — `brand-guidelines`, `udhaar-khata-plan`, `udhaar-khata-schema`, `udhaar-khata-landing` |
| **5. Hooks (>= 3)** | `.claude/settings.json` | [`.agents/hooks.json`](./.agents/hooks.json) — `PreToolUse` (block `.env`/lock edits & destructive SQL), `PostToolUse` (auto-format), `Stop` (run lint + build) |
| **6. Landing Page** | Responsive sections | [`index.html`](./index.html) — Navbar, Hero + Phone Preview, Features, Interactive Offline Ledger Demo, How It Works (Architecture), SQL Schema Explorer, Testimonials, Pricing, FAQ, Email CTA, Footer + scroll-walking mascot & section dock |
