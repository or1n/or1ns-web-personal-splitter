# Expense Splitter (or1ns-web-personal-splitter)

**Splits trip and event costs fairly, in any currency**

<!-- shared:begin -->
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself. This is stated openly.
<!-- shared:end -->

<!-- showcase:begin -->

[![Open repo](https://img.shields.io/badge/Open%20repo-or1ns--web--personal--splitter-2ea043?style=for-the-badge&logo=github)](https://github.com/or1n/or1ns-web-personal-splitter)

**MSClassic:** [Hub (Wiki)](https://github.com/or1n/or1ns-web-msclassic-hub) · [Sin Builder](https://github.com/or1n/or1ns-web-msclassic-sin-builder) · [Scroll Lab](https://github.com/or1n/or1ns-web-msclassic-scroll-lab) · [Market](https://github.com/or1n/or1ns-web-msclassic-market) · [NX Portfolio](https://github.com/or1n/or1ns-web-msclassic-nx-portfolio) · [Chrome extension](https://github.com/or1n/or1ns-web-msclassic-market-chromium-extension) · [Tray](https://github.com/or1n/or1ns-web-msclassic-tray)  
**Personal:** [Planner](https://github.com/or1n/or1ns-web-personal-planner) · [Resume Builder](https://github.com/or1n/or1ns-web-personal-resume) · [Invoices](https://github.com/or1n/or1ns-web-personal-invoices) · [Expense Splitter](https://github.com/or1n/or1ns-web-personal-splitter) · [App Inventory](https://github.com/or1n/or1ns-web-personal-app-inventory) · [Tray](https://github.com/or1n/or1ns-web-personal-tray)  
**Monoframe:** [Monoframe site](https://github.com/or1n/or1ns-web-monoframe)  
**Shared base:** [Shared UI/UX library](https://github.com/or1n/or1ns-web-shared)

**Theme.** A flat, non-pixel theme with its own loading screen (percent, time left). The pixel-art style is only for the MapleStory Classic web apps, MWatch and the Chrome extension.

### How Expense Splitter works

![How Expense Splitter works](docs/diagrams/how-it-works.svg)

### Screenshots

**Stack.** Front end: plain ES modules drawn with lit-html (Trusted Types and a strict CSP), flat non-pixel theme. Back end: the Personal suite server (Node 26, `node:http`) on port 8780, saving to local JSON files.

#### Expenses

Expenses of a trip with payer, amount and currency (dummy data).

<img src="docs/screenshots/01-expenses.png" width="900" alt="Expenses">

#### Who owes what

The fewest payments that settle everyone.

<img src="docs/screenshots/02-who-owes.png" width="496" alt="Who owes what">

#### By activity

Cost per activity.

<img src="docs/screenshots/03-by-activity.png" width="900" alt="By activity">

#### Light theme

The same page in the light theme.

<img src="docs/screenshots/99-light.png" width="496" alt="Light theme">

Dark theme, transparent PNG, one isolated element, rounded corners, tight crop; one light-theme shot per repo.

<!-- showcase:end -->

Split the costs of a trip or an event between people, in any currency. Open http://localhost:8780/splitter/ (the Personal suite; `Start Splitter.cmd` starts it).

- **Event** with people and sources (card, cash, a shared account).
- **Expense**: what, date, activity, amount, currency, optional own exchange rate, source, who paid (one person or several with amounts), and who took part, split equally, by percentage, by shares or by exact amounts. The page says in words what does not add up.
- **Rates**: per event, in the currency you settle in. Type your own, or press "Get today's rates" (the page asks api.frankfurter.app, ECB rates, sending only currency codes). An expense can carry its own rate, which wins.
- **Results**: who paid, their share and balance; the payments that settle everything (biggest debtor pays biggest creditor, at most n-1 payments); the same payments in another currency at a rate you give; totals by activity; CSV export.

## Features

### Events and expenses
- An event with people and sources such as card, cash or a shared account.
- Each expense has what, date, activity, amount, currency and who paid (one person or several).
- Split equally, by percentage, by shares or by exact amounts.
- The page says in words what does not add up.

### Currencies
- Rates per event, in the currency you settle in.
- Type your own rate or press "Get today's rates" for ECB rates.
- An expense can carry its own rate, which wins.

### Results
- Who paid, their share and balance.
- The fewest payments that settle everything.
- The same payments in another currency at a rate you give.
- Totals by activity and CSV export.

## How it works and how it is coded
- **Exact money.** Amounts are integer cents; splits use the largest-remainder rule so parts always add up. All of it is pure functions in `js/calc.mjs` (`tests/calc.test.mjs`).
- **The only outside call is made by the browser**, not the server: the rate lookup sends currency codes only. Everything else is local.
- **Whole-state saves.** The page posts the full state to `/api/state` with the `saved` stamp it read; the server cleans it, writes atomically one at a time and answers 409 if another tab saved first. A daily copy goes to `backups/`; the optional server copy comes from `shared/node/userdir.mjs` (Storage button).
- **Old data moves over.** On first start a folder from the earlier name (`reiskas`) is copied into the new data folder.
- **No build step, no packages:** lit-html through `shared/js/view.mjs`, `css/splitter.css` for what shared does not have.

## Run
Part of the Personal suite (port 8780): the Personal tray or `personal/tray/Start Personal.cmd`. `node server.mjs` on its own only prints where to go.

## Tests
`npm test` (`tests/calc.test.mjs`), or `node scripts/test-all.mjs` from `web-apps` for everything.

## Security
Writes need the `x-splitter-app` header and a local Origin; static files come from an allow-list that excludes `data/`, `tests/`, `server.mjs` and `package*.json`. See `SECURITY.md` in the umbrella repo.
