# NVIDIA Valuation Workbench

An interactive, single-file valuation tool for NVIDIA (NASDAQ: NVDA). It answers three questions:

1. What does NVIDIA earn from its products, how much of that profit becomes cash, and how much comes from its investments?
2. At today's price and market cap, what is the market assuming about future earnings?
3. What range of fair values can be justified, and which assumptions make the price look cheap or expensive?

**Open `dist/nvidia-valuation.html`** in any browser (iPhone Safari included). It carries a dated data snapshot, needs no API key, and fetches nothing live. Web fonts load from Google Fonts when online; the page falls back to system fonts offline.

## Snapshot

| Item | Value | Source |
| --- | --- | --- |
| Snapshot date | 22 Nov 2026 | |
| Price | $125.53, Nasdaq close 20 Nov 2026 (−14.0% on the day) | Yahoo Finance |
| Shares outstanding | 24,147M at 26 Jul 2026 (latest disclosed count) | 10-Q, quarter to 26 Jul 2026 |
| Market cap | $3,031.2B | price × shares |
| Latest results | Q3 FY27 (quarter to 25 Oct 2026), earnings release 17 Nov 2026. **10-Q not yet filed.** | 8-K Ex. 99.1–99.3 |
| Consensus | FY28 adjusted EPS $16.61 (55 analysts), retrieved 22 Nov 2026 | Yahoo Finance |

Significant events in the snapshot: CEO Jensen Huang resigned on 11 Nov 2026 (8-K); the board opened an independent investigation on 8 Nov; Reuters reported on 20 Nov that SEC enforcement staff are examining NVIDIA's accounting (unconfirmed; scope unknown); NVIDIA bought ~$10B of Anthropic stock at its 19 Nov IPO.

## What's inside

| Section | Contents |
| --- | --- |
| Answer | Price, bear/base/bull fair values, implied return, margin of safety, the two inputs that move the result most (editable), a plain-English "why it moved", and short answers to the three questions |
| What we know | Every headline number with fact type (reported / release / guidance / consensus / media / estimate / undisclosed) and source link; market-cap reconciliation; market cap → enterprise value → operating-business bridge; event timeline; price history |
| Earnings engine | 15 quarters, 5 fiscal years and trailing-12-month views of revenue by market, margins, costs, net income split into operations vs investment gains, EPS, cash generation, capital returns and share count; reporting-change flags; revenue → net income and net income → free cash flow bridges for any period; receivables-vs-sales check |
| Owns & owes | Cash, Treasuries, listed stakes (13F counts at 20 Nov prices), convertible debt and private stakes, reconciled to the balance sheet; realised vs paper gains; commitments, guarantees and conditional agreements; table of counterparties that are both investees and customers |
| Value it | (A) EPS × P/E model with 3/5/10-year returns, return decomposition and EPS × P/E grid; (B) 10-year DCF with terminal-value share, EV → equity bridge and sensitivity grid; (C) reverse valuation and "what has to be true for 8% / 12%" |
| Scenarios & stress | Editable bear/base/bull cases with rationale; why the models differ; seven stress tests split into one-off and permanent effects; accounting/regulatory panel (confirmed vs reported vs unknown); previous-peak analysis |
| Verdict | Strongest evidence of undervaluation, strongest evidence for caution, and the disclosure that would most change the valuation |
| Sources | Source register with dates, method notes and limitations |

## Layout

```
nvidia-valuation/
  dist/nvidia-valuation.html    the app (single file, ~210 KB)
  dist/artifact.html            same page without the document skeleton
  src/engine.js                 valuation engine (pure functions; runs in Node and the browser)
  src/charts.js                 small SVG chart helpers
  src/app.js                    UI
  src/styles.css, shell.html    styling and page shell
  data/history.json             quarterly/annual financials from SEC XBRL (+ Q3 FY27 from the release)
  data/snapshot.json            price, share counts, balance sheet, holdings, commitments, consensus, events, sources
  data/prices.json              split-adjusted NVDA price history
  tools/build.mjs               inlines everything into dist/
  tools/build_snapshot_market.py  writes data/snapshot.json
  tools/research/               EDGAR download and XBRL parsing scripts that produce data/history.json
  tests/engine.test.mjs         71 calculation checks against reported figures
  tests/ui.mjs                  Playwright checks at iPhone and desktop sizes, light and dark
```

## Build and test

```bash
node tools/build.mjs            # rebuild dist/ after editing src/ or data/
node tests/engine.test.mjs      # calculations: share counts, units, fiscal dates, EPS bridge, market cap, FCF, DCF identities
node tests/ui.mjs               # UI: every section on iPhone 14 (light/dark) and desktop; screenshots in tests/out/
```

## Refreshing the snapshot

1. In an empty working directory, run `tools/research/fetch_sec.sh` (set `UA` to your contact string as SEC requests), then `build_data.py`, `dims.py`, `dims2.py` and `build_history.py` from `tools/research/`.
2. When the Q3 FY27 10-Q is filed, its XBRL will replace the hand-entered Q3 figures automatically; remove the `q3` override block in `build_history.py`.
3. Update price, consensus, holdings prices and events in `tools/build_snapshot_market.py`, run it, then `node tools/build.mjs` and both test files.

## Method notes

- GAAP figures throughout; split-adjusted for the 4-for-1 (Jul 2021) and 10-for-1 (Jun 2024) splits.
- "Operating earnings" strips investment gains (taxed at 21%) and disclosed one-offs (H20 charge, Arm termination, legal settlement) from GAAP net income. It is this tool's estimate, not NVIDIA's non-GAAP measure.
- Base year FY2027E = nine reported months + Q4 guidance midpoint ($130B revenue, 71.5% gross margin, $11.0B GAAP opex; 14-week quarter).
- DCF counts stock-based pay as a cost and uses today's diluted share count; investments and cash are added once, outside the cash flows.
- The earnings model accumulates cash beyond dividends and buybacks and adds it to the exit value.

Analytical tool, not investment advice. Built from public filings; not affiliated with NVIDIA.
