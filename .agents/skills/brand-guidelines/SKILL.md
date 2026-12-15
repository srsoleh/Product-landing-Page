---
name: brand-guidelines
description: Brand identity, colour palette, typography, spacing scale, and shopkeeper-first voice for Udhaar Khata. Use before designing, writing copy for, or styling any UI component, landing page section, or marketing asset.
---

# Udhaar Khata — Brand Guidelines

## 1. Colour System
Udhaar Khata uses a warm, trustworthy modern ledger palette inspired by physical shop notebooks paired with high-contrast digital clarity:

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-paper` | `#faf7f2` | Primary page background (warm ivory ledger paper) |
| `--bg-surface` | `#ffffff` | Cards, forms, and interactive surfaces |
| `--bg-tint` | `#f3ede2` | Alternate section bands and subtle dividers |
| `--bg-dark` | `#0b2617` | Dark showcase bands (System Architecture & Footer) |
| `--forest` | `#14532d` | Primary brand colour, primary CTAs, active accents |
| `--emerald` | `#15803d` | Payments received, settled balances, online status |
| `--terracotta` | `#c2410c` | Credit (`udhaar`) owed, overdue badges, offline alerts |
| `--amber` | `#b45309` | Pending sync badges, warning highlights |
| `--ink` | `#171614` | Primary headings and body text |
| `--ink-muted` | `#524d47` | Secondary copy and descriptions |
| `--rule` | `#e6dfd2` | Hairline borders and ledger rules |

## 2. Typography
- **Primary Sans Stack** (`--font-sans`): `'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif` (zero external CDN requests so offline load is instant).
- **Monospace Stack** (`--font-mono`): `'Cascadia Code', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` — always use `font-variant-numeric: tabular-nums` for currency (`Rs.`), dates, UUIDs, and SQL code blocks.
- **Scale**:
  - Hero `h1`: `clamp(2.35rem, 4.4vw, 3.6rem)`, weight `850`, line-height `1.07`, tracking `-0.035em`.
  - Section `h2`: `clamp(1.8rem, 3.2vw, 2.5rem)`, weight `850`, line-height `1.16`.
  - Body text: `16px`, line-height `1.6`.

## 3. Spacing & Geometry
- **Container Max Width**: `1160px` with `24px` horizontal padding.
- **Section Rhythm**: `84px` vertical padding on desktop, `52px` on mobile (`<= 560px`).
- **Border Radii**: `--radius-sm: 10px` (inputs/buttons), `--radius-md: 14px` (cards), `--radius-lg: 22px` (app shell), `--radius-pill: 999px` (status badges & nav pills).
- **Touch Targets**: Minimum `44px` height on all interactive buttons, tabs, and inputs for ordinary Android phones.

## 4. Brand Voice & Copywriting
- **Audience**: Local shopkeepers, course evaluators, and developers building for low-connectivity regions.
- **Tone**: Practical, grounded, clear, and jargon-free for shopkeepers; technically precise when explaining PostgreSQL, PGlite, and idempotent sync.
- **Signature Attribution**: Header brand subtitle reads `build by SR SOLEH`, paired with the borderless SR shield logo (`assets/logo.png`) in the bottom-right corner.
- **Formatting Rules**:
  - Format currency as `Rs. 1,550`.
  - Always emphasise **offline-first reliability** ("works in airplane mode"), **zero cost** ("Rs. 0 / 100% free stack"), and **math accuracy** ("balances calculated from SQL, never stored").
