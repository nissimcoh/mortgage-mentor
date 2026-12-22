<div align="center">

<img src="public/brand/mortgagementor-120.png" alt="MortgageMentor logo" width="88" height="88" />

# MortgageMentor · מנטור משכנתא

**Understand the numbers. Plan the mortgage.**
<br />
A bilingual (Hebrew/English) Israeli mortgage platform: build a mix on official Bank of Israel forecasts, upload your bank's payoff report to see your existing mortgage month by month, and find out whether refinancing pays.

<p dir="rtl"><b>מבינים את המספרים. מתכננים את המשכנתא.</b><br />פלטפורמת משכנתאות בעברית ובאנגלית: בונים תמהיל על תחזיות בנק ישראל, מעלים דוח יתרות לסילוק כדי לראות את המשכנתא הקיימת חודש אחר חודש, ובודקים אם מחזור משתלם.</p>

[**Live app →**](https://mashkanta-mentor.vercel.app/he)
&nbsp;·&nbsp;
[Documentation](#further-documentation)
&nbsp;·&nbsp;
[Report an issue](https://github.com/nissimcoh/mortgage-mentor/issues)

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20Postgres-3ecf8e?logo=supabase&logoColor=white)
![Claude API](https://img.shields.io/badge/Claude_API-document_reading-d97757?logo=anthropic&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/tests-998%20passing-0f6e68?logo=vitest&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<img src="docs/images/home-he.jpg" alt="MortgageMentor home page in Hebrew: the headline, a strip with the Bank of Israel rate, prime, CPI change and expected inflation, and a live loan simulator with sliders for amount, term and rate" width="900" />

</div>

---

## Overview

An Israeli mortgage is usually a **mix** of several tracks: fixed and variable, CPI-linked and unlinked, each with its own term and repayment method. Bank offers show a first monthly payment. The real questions are how that payment will **change** over 20 to 30 years, and whether the mortgage you already have is still the right one.

MortgageMentor answers both with the inputs Israeli banks are required to use: the Bank of Israel's **Directive 451** forecast curves, the current policy rate and the official CPI. It covers the whole life of a mortgage:

| Stage | What MortgageMentor does |
| --- | --- |
| **Learn** | Six topic cards, a 44-term glossary and the Bank of Israel rules, in plain language |
| **Plan** | A calculator for mixes of up to eight tracks, with month-by-month forecasts, a stability index and stress tests |
| **Compare** | Save scenarios and compare two or three side by side, from each scenario's pinned market data |
| **Own** | Upload a bank payoff report (דוח יתרות לסילוק): it is read, checked and turned into a forecast of your existing mortgage |
| **Decide** | Compare your mortgage with any saved mix, fees included, with the saving and the break-even point |
| **Share** | Export a summary or a comparison as a polished image, made on your device |

Calculating, learning and comparing work without an account. Saving and reading reports need a Google sign-in.

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [How the calculation works](#how-the-calculation-works)
- [Reading payoff reports](#reading-payoff-reports)
- [Official data sources](#official-data-sources)
- [Architecture](#architecture)
- [Engineering decisions](#engineering-decisions)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Testing and quality](#testing-and-quality)
- [Security and privacy](#security-and-privacy)
- [Project structure](#project-structure)
- [Accuracy and limitations](#accuracy-and-limitations)
- [Roadmap](#roadmap)
- [Further documentation](#further-documentation)
- [Contact](#contact)
- [License](#license)

## Features

### My mortgage: your existing loan, read from the bank's report

- **Upload one or more payoff reports** (PDF, up to 10 at once). A borrower with several loans, for example after earlier refinancing, uploads them together and sees one mortgage.
- **Read by AI, confirmed by you.** A Claude model extracts every loan and track into a strict schema. Nothing is used until the user has reviewed the figures, filled in anything missing and confirmed.
- **Bank-agnostic.** There is no parser per bank. The same pipeline reads Leumi, Mizrahi and other layouts, including "anchor + margin" variable rates, from which the anchor is derived.
- **Consistency checks** catch reading errors before they reach a forecast: balance components against totals, track fees against loan fees, track payments against the loan payment, the Spitzer payment implied by balance, rate and term, and the 0.1% notice fee.
- **Duplicate and older reports** for the same loan are detected, and only the latest is kept. An identical file is never read, or paid for, twice.
- **Forecast of the remaining mortgage:** monthly payment, peak payment, total still to pay, a payments-over-time chart with every rate reset and track end marked, and a full amortization schedule, combined or per track.
- **Saved to the profile** as "My mortgage", editable later without uploading again. Edits are protected against overwriting a change made in another tab.

### Refinancing

- **My mortgage against any saved mix**, using the same official forecast for both: first and peak payment, total cost, and the early-repayment fees that refinancing has to fund.
- **The bottom line:** how much the new mix saves or adds over its life, and after how many years the fees pay for themselves.
- **One click to a new mix:** open the calculator on the whole balance to settle, fees included, or start from the current mix with every track pre-filled.
- Fees a report does not print count as 0, and the page says so. A missing principal blocks the comparison instead of guessing.

### Shareable images

- **Mortgage summary:** total to settle, fees, current payment, the mix composition and a card for every track. Layouts adapt from one to eight tracks.
- **Comparison image** for any two or three mixes, or for your mortgage against a new mix, with the best value in each row marked and the key takeaways.
- **Made on the device.** The image is drawn in the browser from the figures on screen: nothing is uploaded and no AI is involved. Loan numbers show only their last four digits. Phones open the share sheet; computers download a high-resolution PNG.

### Calculator

- **Up to eight tracks in a mix, six track types:** fixed unlinked (קל״צ), prime, variable unlinked anchored to government bonds (2 to 10-year resets), variable unlinked anchored to the annual Makam, fixed CPI-linked, and variable CPI-linked (5-year reset).
- **Spitzer and equal-principal** repayment, nominal or effective annual rate input.
- **Three forecast modes per track:** the official Bank of Israel forecast (default), a constant current rate, or a stress test that shifts rates and/or inflation.
- **Live feedback while you type:** each complete track shows its first payment, and a running total stays next to Calculate.
- **Combined results:** first payment, forecast maximum and when it happens, total paid, financing cost, overall forecast rate and the mix composition, checked against the Bank of Israel one-third fixed-rate rule.
- **Stability index:** an educational 0–100 score of how predictable the mix is, for the whole mix and per track.
- **Payments-over-time chart** with clickable milestone points (rate resets, track ends) and a keyboard-accessible month slider.
- **Full amortization schedule**, combined or per track, each month labelled as contractual, rate-forecast, index-forecast or both.
- **CSV export** (Excel-friendly Hebrew, formula-injection safe) and a **printable PDF summary**.
- **Shareable links:** the whole scenario lives in the URL, and forecast curves are pinned so a shared link reproduces the exact calculation.
- **Draft recovery:** unsaved inputs survive a reload in the same tab.

### Saved scenarios and comparison

- **Google sign-in** (Supabase Auth) to save, rename, duplicate, edit and delete scenarios.
- **Optimistic concurrency:** saving over a scenario changed in another tab is detected, never silently overwritten.
- **Side-by-side comparison** of any two or three saved scenarios, with payment charts reconstructed from each scenario's pinned historical market data. Any saved mix can be compared from its own page.

### Learning centre

- **Six short topic cards** covering the ideas the calculator is built on.
- **44-term illustrated glossary** in plain language, with search, category filters and worked examples.
- **Bank of Israel rules at a glance:** LTV limits, payment-to-income ratio, minimum fixed-rate share, maximum term and more.

### Platform

- **Hebrew-first, fully RTL**, with a complete English version and a language switch that keeps your inputs.
- **Mobile-first** layout with a floating bottom tab bar, safe-area support, Home Screen icons and a web manifest.
- **Site search** over pages and glossary terms (<kbd>⌘K</kbd>, <kbd>Ctrl K</kbd> or <kbd>/</kbd>).
- **Search-engine ready:** sitemap, robots rules, canonical and hreflang links, structured data and share images in both languages.
- **Accessibility:** keyboard navigation, focus management in dialogs, reduced-motion and reduced-transparency support, and an accessibility statement.
- **Role-based admin area** (owner / administrator / user) with aggregate usage metadata only, never other users' financial data.
- **Privacy policy, terms of use and accessibility statement** in both languages, including how payoff reports are processed.

## Screenshots

### My mortgage and sharing

<table>
  <tr>
    <td width="44%" valign="top"><img src="docs/images/my-mortgage-he.jpg" alt="My mortgage in Hebrew, with fictional data: the next payment, peak payment, total still to pay and end date, a row per track, and the payments-over-time chart with points at each rate reset and track end" /></td>
    <td width="56%" valign="top"><img src="docs/images/share-summary-he.jpg" alt="Mortgage summary image in Hebrew, with fictional data: total to settle, fees, current payment, the mix composition bar and a card for each of three tracks" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>My mortgage:</b> the rest of an existing loan, forecast from the bank's report</sub></td>
    <td align="center"><sub><b>Summary image</b>, made on the device</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td><img src="docs/images/share-compare-he.jpg" alt="Comparison image in Hebrew, with fictional data: three mixes with their first payment, a table with the best value in each row marked, and two takeaways" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Comparison image:</b> any two or three mixes, the best value per row and the takeaways (fictional data)</sub></td>
  </tr>
</table>

### Home and calculator

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/home-story-he.jpg" alt="Dark scroll section on the Hebrew home page: year 15 of a 30-year loan, with the remaining balance chart and the interest and principal split of the payment" /></td>
    <td width="50%" valign="top"><img src="docs/images/home-market-he.jpg" alt="Market data cards on the Hebrew home page: Bank of Israel rate, prime rate, monthly CPI change and expected inflation, each with its source date" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Thirty years, one scroll:</b> how a loan shifts from interest to principal</sub></td>
    <td align="center"><sub><b>Live market data</b> from the Bank of Israel and the Central Bureau of Statistics</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/calculator-en.jpg" alt="Calculator with a three-track mix: fixed unlinked, prime and fixed CPI-linked, each showing its first payment, with the running total next to the Calculate button" /></td>
    <td width="50%" valign="top"><img src="docs/images/results-en.jpg" alt="Combined results: first monthly payment, stability index, mix composition, key totals and the payments-over-time chart" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Build a mix:</b> every track shows its first payment as you type</sub></td>
    <td align="center"><sub><b>See the outcome:</b> first and peak payment, total cost, stability, month-by-month chart</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td><img src="docs/images/tracks-en.jpg" alt="Per-track breakdown: amount, term, rate, first and maximum payment, totals and a stability index for each of the three tracks" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Per-track breakdown:</b> what each track costs and how stable it is</sub></td>
  </tr>
</table>

### Saved scenarios and comparison

<table>
  <tr>
    <td width="42%" valign="top"><img src="docs/images/saved-he.jpg" alt="Saved scenarios page in Hebrew: four saved mixes, each with its first payment, loan amount, stability score, peak payment and track count" /></td>
    <td width="58%" valign="top"><img src="docs/images/compare-he.jpg" alt="Comparison page in Hebrew: three saved mixes selected, a bottom-line card for each with first payment, peak payment and total cost, and a short list of what stands out" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Saved scenarios:</b> every mix you save, with its key figures</sub></td>
    <td align="center"><sub><b>Compare:</b> the bottom line for each mix and what stands out</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/compare-charts-he.jpg" alt="Comparison charts in Hebrew: forecast monthly payment and cumulative payments for three mixes over 30 years" /></td>
    <td width="50%" valign="top"><img src="docs/images/compare-table-he.jpg" alt="Comparison table in Hebrew: loan amount, term, first and peak payment, total cost and rate exposure for three mixes, with the best value in each row marked" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Payments over time</b>, from each mix's pinned market data</sub></td>
    <td align="center"><sub><b>Side by side:</b> best value per row marked</sub></td>
  </tr>
</table>

### Learning and mobile

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/learn-he.jpg" alt="Learning centre in Hebrew: the page headline and six short topic cards" /></td>
    <td width="50%" valign="top"><img src="docs/images/search-he.jpg" alt="Header search in Hebrew: results for the word prime, mixing glossary terms and pages" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Learning centre:</b> six questions to start with, then the rules and the glossary</sub></td>
    <td align="center"><sub><b>Search</b> over pages and glossary terms</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="25%"><img src="docs/images/mobile-home-he.jpg" alt="Hebrew home page on a phone" /></td>
    <td width="25%"><img src="docs/images/mobile-simulator-he.jpg" alt="Loan simulator on a phone: three sliders and the monthly payment" /></td>
    <td width="25%"><img src="docs/images/mobile-calculator-he.jpg" alt="Hebrew calculator on a phone, with the running total and Calculate button above the tab bar" /></td>
    <td width="25%"><img src="docs/images/mobile-results-he.jpg" alt="Hebrew calculator results on a phone" /></td>
  </tr>
  <tr>
    <td align="center" colspan="4"><sub><b>Mobile</b>, right-to-left, with the floating tab bar</sub></td>
  </tr>
</table>

## How the calculation works

The engine in [`lib/mortgage/`](lib/mortgage/) is pure TypeScript with no framework dependencies, so the same code runs in the browser, on the server and in tests.

| Track | How future payments are projected |
| --- | --- |
| Fixed unlinked | Contractual schedule. No forecast needed. |
| Prime | The customer's margin over prime is kept. Future prime follows the annualised one-month forwards of the BOI nominal zero curve, plus 1.5 percentage points. |
| Variable, government-bond anchor | The margin over the BOI nominal zero yield at the reset maturity is kept. Each reset period then uses the curve's forward rate for that period plus the margin. |
| Variable, Makam anchor | 12-month resets projected with the same nominal-curve forwards as the bond track. The observed 12-month Makam yield is shown as reference only, matching bank calculators. |
| Fixed CPI-linked | Fixed real rate. Principal and payments are indexed to the BOI expected-CPI path (361 monthly points). |
| Variable CPI-linked | Five-year resets along the BOI real curve, plus CPI indexation. |

- Spitzer payments use numerically stable annuity formulas (`log1p` / `expm1`), so near-zero rates stay accurate.
- The combined schedule is the month-by-month sum of every track still active, so the payment drops when a shorter track ends.
- The overall forecast interest rate is solved as an internal rate of return over the combined cash flows.
- Every saved result is stamped with a `calculator_version`, so a later methodology change never rewrites a historical snapshot.

**Existing mortgages** ([`lib/payoff-report/simulate.ts`](lib/payoff-report/simulate.ts)) start from the balance on the report date (principal plus indexation) and the remaining number of payments. A variable track keeps its current rate until the reset date printed on the report, then follows the forward rate for its block plus its contractual margin. Prime keeps its margin over prime, and CPI-linked tracks follow the expected-CPI path, exactly as for a new mix.

## Reading payoff reports

Israeli banks print payoff reports in different layouts, with different terms and edge cases. Instead of one parser per bank, MortgageMentor uses a language model as a **reader**: it extracts what is printed, and deterministic code decides what the figures mean.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant B as Browser
    participant R as /api/payoff-report
    participant DB as Postgres
    participant C as Claude API

    U->>B: Drop one or more PDFs
    B->>B: Skip files already read (SHA-256)
    B->>R: Upload, one request per file
    R->>R: Sign-in, size (4 MB) and PDF signature checks
    R->>DB: claim_payoff_report_read()
    DB-->>R: Allowed, or the daily limit is reached
    R->>R: Keep only pages with figures (pdf-lib + unpdf)
    R->>C: Document + strict JSON schema
    C-->>R: Loans and tracks as structured output
    R->>R: Validate the output against the schema
    R-->>B: Loans, nothing stored on the server
    B->>B: Consistency checks, missing fields, anchor suggestions
    U->>B: Review, complete and confirm
    B->>DB: Save "My mortgage" (RLS, user's own session)
```

- **Strict structured output.** The model answers in a JSON schema in which every field is a string, and an empty string means "not printed". The schema stays within the API's limits, and the parser decides about types, dates and missing values in one place.
- **Validated like user input.** The model's answer passes the same validation as a saved mortgage, so a malformed answer can never reach a forecast.
- **Cost control.** Pages without at least five money amounts are dropped before the call, which saved about half of the input tokens in testing with identical results. If the trimmed file yields nothing, the full PDF is read once.
- **Daily limits in the database.** `claim_payoff_report_read` counts reads per user and for the whole site under an advisory lock (10 and 100 a day by default). If the count cannot be checked, the route refuses instead of reading.
- **Validated against real reports.** On Bank Leumi and Mizrahi-Tefahot reports, first payments of every unlinked track matched the bank to the agora. CPI-linked tracks differ by one month of indexation, which the forecast notes.

## Official data sources

All market data is fetched **server-side** from official public sources. It is validated and cached for 24 hours, and if a source fails the app falls back to clearly dated bundled values instead of breaking.

| Data | Source |
| --- | --- |
| Policy rate (and prime = rate + 1.5%) | Bank of Israel SDMX statistics API |
| Latest CPI and monthly change | Central Bureau of Statistics index API (series 120010) |
| Directive 451 forecast curves: nominal and real zero yields (1–360 months) and expected CPI index | Bank of Israel workbooks, joined with the official publication schedule. A curve becomes active on the next Israeli banking day. |
| 12-month Makam anchor | Bank of Israel SDMX SECDWH series |

Each card and track shows its source date, and stale or fallback data gets a visible warning. Dates of upcoming rate decisions have no machine-readable feed, so they are kept in [`lib/market-data/fallback-snapshot.ts`](lib/market-data/fallback-snapshot.ts), copied from the Bank of Israel's published schedule.

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["React 19 client components<br/>calculator · charts · dialogs"]
        ENG1["Mortgage engine<br/>(pure TypeScript)"]
        IMG["Share images<br/>(html-to-image, on device)"]
        UI --> ENG1
        UI --> IMG
    end

    CDN["Vercel CDN<br/>home page, rebuilt at most<br/>every 5 minutes"]

    subgraph Vercel["Next.js 16 on Vercel (syd1)"]
        PX["proxy.ts<br/>locale routing + session refresh<br/>(local JWT check)"]
        RSC["Server components<br/>pages, metadata, i18n"]
        SA["Server actions<br/>scenarios · My mortgage"]
        API["Route handler<br/>/api/payoff-report"]
        ENG2["Mortgage engine<br/>(server-side recalculation)"]
        CACHE[("Daily data cache<br/>validated snapshots only")]
        SA --> ENG2
        RSC --> CACHE
        SA --> CACHE
    end

    subgraph Official["Official sources"]
        BOI["Bank of Israel<br/>rate · Directive 451 curves · Makam"]
        CBS["Central Bureau of Statistics<br/>CPI"]
    end

    subgraph Supabase
        AUTH["Auth (Google OAuth)"]
        DB[("Postgres + RLS<br/>mortgage_scenarios · existing_mortgages<br/>payoff_report_reads · user_roles")]
    end

    CLAUDE["Anthropic Claude API<br/>document reading"]

    UI -- "home page" --> CDN
    CDN -. "background rebuild" .-> RSC
    UI -- navigation --> PX --> RSC
    UI -- server action --> SA
    UI -- "PDF upload" --> API
    API -- "daily limit" --> DB
    API -- "trimmed PDF" --> CLAUDE
    CACHE -- "refresh at most daily" --> BOI
    CACHE --> CBS
    RSC -- "user-scoped session" --> DB
    SA -- "user-scoped session" --> DB
    PX --> AUTH
```

## Engineering decisions

- **The server never trusts client results.** When a scenario is saved, the server re-fetches market data, recalculates from the raw inputs and stores the result snapshot itself.
- **Inputs are the source of truth.** `input_payload` reproduces a scenario exactly. `result_snapshot` is a small historical cache for fast list rendering. `market_references` records which curve and Makam snapshot produced it.
- **AI reads, code decides.** The model only transcribes the report. Validation, consistency checks, linkage and anchor inference, simulation and refinancing are deterministic, tested TypeScript, and the user confirms every figure first.
- **Pinned history.** Shared links and saved scenarios reference curve IDs (for example `2026-09-calendar`). The server resolves them against the full workbook history, and an unknown ID is reported, never silently replaced.
- **Compute next to the data.** Functions run in Sydney (`syd1`, set in [`vercel.json`](vercel.json)), the same region as the Supabase database. The proxy verifies the session JWT locally (`getClaims`) instead of calling the auth server on every request. Pages and server actions still call `getUser()` before touching data.
- **Home page from the CDN.** The home page never reads the database, so it is prerendered and served close to the visitor. From Israel this measured about 250 ms to first byte against 560 to 740 ms for per-request pages (see [`docs/PERFORMANCE_REVIEW.md`](docs/PERFORMANCE_REVIEW.md)).
- **Light client bundle.** Calculator state updates the URL through the native History API. The Supabase SDK, the print report, the search index and the image exporter load on demand.
- **Work proportional to what is shown.** Saved scenarios are paginated (24 per page). The comparison and refinancing views fetch payment series only for the mixes on screen.
- **One place for the brand.** The site name lives in [`lib/brand.ts`](lib/brand.ts) and the dictionaries, so a rename is a single change.

## Getting started

### Prerequisites

- Node.js 20.9 or newer (developed on Node 24)
- A [Supabase](https://supabase.com) project, needed only for sign-in, saved scenarios and My mortgage. The calculator and learning centre work without one.
- Optional: an [Anthropic API key](https://console.anthropic.com) to read payoff reports.

### Install and run

```bash
git clone https://github.com/nissimcoh/mortgage-mentor.git
cd mortgage-mentor
npm ci
```

Create `.env.local` in the project root (see [Configuration](#configuration)):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
# Optional, for reading payoff reports:
ANTHROPIC_API_KEY=<your-anthropic-api-key>
```

Apply the database migrations:

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

To enable Google sign-in, configure the Google provider in the Supabase dashboard (Authentication → Providers) and add `http://localhost:3000/**` to the allowed redirect URLs (Authentication → URL Configuration).

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). It redirects to the Hebrew site at `/he`. The English site is at `/en`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build, including type checking |
| `npm start` | Serve the production build |
| `npm test` | Run the full offline test suite once |
| `npm run test:watch` | Tests in watch mode |
| `npm run lint` | ESLint |
| `npm run smoke` | Start a production server and check 27 key routes (run `npm run build` first) |
| `npm run check:data` | Opt-in live check that every official source is reachable and fresh |

## Configuration

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Browser and server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Browser and server | Supabase publishable key, safe in the browser by design |
| `NEXT_PUBLIC_SITE_URL` | No | Build | Canonical site address for metadata, sitemap and share links. Defaults to the Vercel address. |
| `ANTHROPIC_API_KEY` | No | Server only | Enables payoff-report reading. Without it the upload answers 503 and the rest of the site is unaffected. |
| `PAYOFF_REPORT_MODEL` | No | Server only | Model override. Defaults to `claude-sonnet-5-5`. |
| `PAYOFF_REPORT_DAILY_LIMIT` | No | Server only | Report reads per user per day (default 10; can only be lowered, the database caps it at 10) |
| `PAYOFF_REPORT_SITE_DAILY_LIMIT` | No | Server only | Report reads for the whole site per day (default 100, capped at 1000) |

**Never** add a Supabase service-role or secret key: the app does not use one, and Row Level Security is the enforcement boundary. Set a monthly spend limit on the Anthropic key in the Claude Console.

## Testing and quality

- **998 unit, component and regression tests in 91 files** with [Vitest](https://vitest.dev). They run offline: network sources are replaced by real in-memory workbooks and recorded responses, and payoff-report tests use fictional fixtures only.
- **Bank calibration:** every forecast product is compared month by month against Bank Leumi's public calculator. Government-bond tracks match exactly, and Makam and CPI-linked tracks are within ₪0.01 per month. See [`docs/CALIBRATION_TODO.md`](docs/CALIBRATION_TODO.md).
- **Report pipeline tests** cover schema handling, page trimming, consistency checks, multi-file merging, existing-mortgage simulation, refinancing, the upload route and its daily limits.
- **Database tests** for migrations, RLS policies, role management and the read quota in [`supabase/`](supabase/).
- **Route smoke tests** against a real production build, including the iOS Home Screen icon.
- **Type-checked, linted and built** before every release: `tsc`, ESLint and `next build` all run clean.

## Security and privacy

- **Row Level Security** on every table. Users can read and change only their own scenarios and their own mortgage. Admin capabilities are `SECURITY DEFINER` functions that check the caller's role on every call.
- **No elevated keys.** Every database request runs as the signed-in user, with that user's own session.
- **Payoff reports are not stored.** The PDF goes to the Anthropic API for reading and is discarded. Only the figures the user confirms and saves are kept: bank name, loan numbers, balances, rates, fees and dates. The privacy policy says this in both languages.
- **Paid calls are bounded:** sign-in required, 4 MB and PDF-signature checks, duplicate files skipped, and per-user and site-wide daily limits enforced in the database.
- **Bounded storage.** The database limits the size of a saved scenario and the number per account (200), also for requests that bypass the site.
- **Images never leave the device**, and they show only the last four digits of a loan number.
- **No leaky URLs.** Scenario inputs live in the URL, so `Referrer-Policy: no-referrer` keeps them from being forwarded to other sites.
- **Safe errors.** Errors are logged without tokens, report content or financial payloads, and users see only translated, generic messages.
- **CSV injection protection** on every exported text cell.

## Project structure

```text
app/
  [locale]/                 Hebrew and English routes (/he, /en)
    calculator/             Mortgage-mix calculator
    my-mortgage/            Existing mortgage from payoff reports, refinancing
    compare/                Saved-scenario comparison
    learn/                  Glossary and Bank of Israel rules
    saved/                  Saved scenarios and scenario detail
    admin/                  Role-based administration
    auth/callback/          OAuth code exchange
    dictionaries/           he.json (source of truth) and en.json
  api/payoff-report/        Report upload: checks, daily limit, AI reading
  sitemap.ts · robots.ts · manifest.ts
components/                 React components (client and server)
  home/                     Home simulator, scroll story, market strip
  share-image/              Summary and comparison images, preview and export
lib/
  mortgage/                 Pure calculation engine: amortization, forecasts, stability
  payoff-report/            Report schema, parsing, checks, merging, simulation, refinancing
  share-image/              Data for the shareable images
  market-data/              Official source adapters, parsing, daily cache, fallbacks
  scenarios/                Save pipeline, payload validation, comparison
  supabase/                 Browser, server and proxy clients
  brand.ts                  The site name, in one place
  admin/ auth/ forms/ i18n/ legal/ ui/
supabase/
  migrations/               Schema, RLS policies, admin functions, read quota
proxy.ts                    Locale routing and session refresh
scripts/                    Smoke tests, live data check, load diagnostic, brand assets
docs/                       Reviews, calibration, launch and brand notes
```

## Accuracy and limitations

MortgageMentor is an **educational tool, not financial advice** and not a binding bank offer.

- It is a monthly simulation. It does not model day-count conventions or actual payment dates.
- Forecasts are the Bank of Israel's model forecasts, not predictions of what will happen. Use the stress mode to see a range.
- Refinancing uses the early-repayment fees printed on the report for its date. Fees change with the settlement date and the bank's rates, so ask the bank for a current quote before deciding.
- Reading a report can make mistakes. That is why every figure is shown for review, checked for consistency and used only after the user confirms it.
- The eligibility track (משכנתא בזכאות), balloon and grace repayment are not modelled yet.
- The stability index is an internal comparison aid, not an official score or a recommendation.

## Roadmap

- [x] Existing mortgage from payoff reports, with refinancing comparison
- [x] Shareable summary and comparison images
- [ ] Payoff-report validation against more banks
- [ ] Eligibility (Ministry of Housing) track
- [ ] Balloon and grace repayment methods
- [ ] Scheduled refresh of official market snapshots

## Further documentation

| Document | Topic |
| --- | --- |
| [CALCULATOR_REVIEW.md](docs/CALCULATOR_REVIEW.md) | Calculator accuracy work and calibration differences |
| [CALIBRATION_TODO.md](docs/CALIBRATION_TODO.md) | Bank calibration cases and backlog |
| [PERFORMANCE_REVIEW.md](docs/PERFORMANCE_REVIEW.md) | First-load performance and infrastructure evidence |
| [SCALABILITY_REVIEW.md](docs/SCALABILITY_REVIEW.md) | Load diagnostics and scaling priorities |
| [ADMIN_ROLES.md](docs/ADMIN_ROLES.md) | Owner, administrator and user roles |
| [BRAND_ASSETS.md](docs/BRAND_ASSETS.md) | Logo, icons and palette |
| [LEGAL_READINESS.md](docs/LEGAL_READINESS.md) | Privacy, terms and accessibility |
| [LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) | Release checklist |

## Contact

Built by **Nissim Cohen**.

[![LinkedIn](https://img.shields.io/badge/LinkedIn-nissim--cohen7-0a66c2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/nissim-cohen7)
[![Email](https://img.shields.io/badge/Email-nissssssim%40gmail.com-ea4335?logo=gmail&logoColor=white)](mailto:nissssssim@gmail.com)

Questions, bug reports and payoff-report layouts from other banks are welcome, by email or as a GitHub issue. Please remove personal details from any report you share.

## License

The source code is released under the [MIT License](LICENSE). The MortgageMentor name and logo are not covered by the license. Market data belongs to the Bank of Israel and the Central Bureau of Statistics and is subject to their terms.

---

<div align="center">
<sub>Built by Nissim Cohen · Market data © Bank of Israel and the Central Bureau of Statistics</sub>
</div>
