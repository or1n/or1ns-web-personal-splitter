# Expense Splitter (or1ns-web-personal-splitter)

<!-- shared:begin -->
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself. This is stated openly.
<!-- shared:end -->

Split the costs of a trip or an event between people, in any currency. Open http://localhost:8780/splitter/ (the Personal suite; `Start Splitter.cmd` starts it).

- **Event** with people and sources (card, cash, a shared account).
- **Expense**: what, date, activity, amount, currency, optional own exchange rate, source, who paid (one person or several with amounts), and who took part, split equally, by percentage, by shares or by exact amounts. The page says in words what does not add up.
- **Rates**: per event, in the currency you settle in. Type your own, or press "Get today's rates" (the page asks api.frankfurter.app, ECB rates, sending only currency codes). An expense can carry its own rate, which wins.
- **Results**: who paid, their share and balance; the payments that settle everything (biggest debtor pays biggest creditor, at most n-1 payments); the same payments in another currency at a rate you give; totals by activity; CSV export.

## What is different in this repo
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
