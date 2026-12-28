# Expense Splitter

**Splits trip and event costs fairly, in any currency**

![Node 26](https://img.shields.io/badge/Node_26-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white) ![lit-html](https://img.shields.io/badge/lit--html-324FFF?style=flat-square&logo=lit&logoColor=white) ![no build step](https://img.shields.io/badge/no_build_step-555555?style=flat-square) [![Apache 2.0](https://img.shields.io/badge/licence-Apache_2.0-blue?style=flat-square)](LICENSE)

[What it does](#what-it-does) · [Features](#features) · [How it is built](#how-it-is-built) · [Run](#run) · [Security](#security) · [Credits](#credits-and-licence)

<img src="docs/screenshots/splitter.png" width="900" alt="Expense Splitter">

## What it does

- Split equally, by percentage, by shares or by exact amounts.
- Settles everything in the fewest sensible payments.
- Per-expense exchange rates and CSV export.

Screenshots use the built-in demo profile `jane-doe`; dark theme.

### More screenshots

Wide screens: the same page at 1440 and 3840 wide.

<img src="docs/screenshots/splitter-1440.png" width="900" alt="Expense Splitter">

<img src="docs/screenshots/splitter-3840.png" width="900" alt="Expense Splitter">

## Features

| Feature | What you get |
| --- | --- |
| **Your splits** | Every split in one list with search; mark one as paid, archive it, restore it (each with Undo). Views: current, open, paid, archived. |
| **Event and people** | An event with people and sources such as card, cash or a shared account. |
| **Currencies** | Rates per event in the currency you settle in: type your own, or press "Get today's rates" for ECB rates. An expense can carry its own rate, which wins. |
| **Add an expense** | What, date, activity, amount, currency and who paid (one person or several), split equally, by percentage, by shares or by exact amounts. The page says in words what does not add up. |
| **Expenses** | Every expense with its payer and split. |
| **Who owes what** | Who paid, their share and balance. |
| **Settle up** | The fewest payments that settle everything, also in another currency at a rate you give. |
| **By activity** | Totals by activity, with CSV export. |
| **PDF for the others** | Totals, who pays whom and every expense per activity, on A4. |
| **Profiles** | Each profile keeps its own events. "main" is your own data; the profile picker in the top bar switches (`?profile=<name>`). |

### Feature screenshots

<table>
<tr>
<td valign="top"><b>Event and people</b><br><br><img src="docs/screenshots/f1-event-people.png" width="400" alt="Event and people"></td>
<td valign="top"><b>Currencies</b><br><br><img src="docs/screenshots/f2-currencies.png" width="400" alt="Currencies"></td>
</tr>
</table>

**Add an expense**

<img src="docs/screenshots/f3-add-expense.png" width="799" alt="Add an expense">

**Expenses**

<img src="docs/screenshots/f4-expenses.png" width="799" alt="Expenses">

<table>
<tr>
<td valign="top"><b>Who owes what</b><br><br><img src="docs/screenshots/f5-who-owes.png" width="400" alt="Who owes what"></td>
<td valign="top"><b>Settle up</b><br><br><img src="docs/screenshots/f6-settle-up.png" width="400" alt="Settle up"></td>
</tr>
</table>

**By activity**

<img src="docs/screenshots/f7-by-activity.png" width="799" alt="By activity">

## How it is built

<img src="docs/diagrams/how-it-works.svg" width="900" alt="How Expense Splitter works">

| Layer | How |
| --- | --- |
| **Front end** | Plain ES modules drawn with lit-html; Trusted Types and a strict Content-Security-Policy; styling from the shared library only; flat theme, English and Dutch |
| **Back end** | Personal suite server on port 8780, plain `node:http`, no packages |
| **Data** | One JSON state per profile in the `userdata` folder next to the checkout, atomic and conflict-checked, with a daily backup; money in integer cents so parts always add up |
| **Speed** | Fingerprinted files cached for a year, ETag revalidation (304), gzip and brotli |
| **Safety** | Shared server guard: security headers, cross-site write check, rate limit with timed blocks; the only outside call is the optional rate lookup, made by the server with currency codes only |
| **Quality** | `node:test` files next to the code; type check, lint, raw-HTML and secret scan before every release |

### Coding notes

- **Exact money.** Amounts are integer cents; splits use the largest-remainder rule so parts always add up. All of it is pure functions in `js/calc.mjs` (`tests/calc.test.mjs`).
- **The only outside call is made by the server**, not by the page: the rate lookup sends currency codes only. Everything else is local.
- **Nothing is bent to fit.** Payers, shares or amounts that do not add up are refused; a stored expense that does not add up is left out of the totals and named. An expense's own rate remembers which currency it was into.
- **Whole-state saves.** The page posts the full state to `/api/state` with the `saved` stamp it read; the server cleans it, writes atomically one at a time and answers 409 if another tab saved first. A daily copy goes to `backups/`; the optional server copy comes from `shared/node/userdir.mjs` (Storage button).
- **Old data moves over.** On first start a folder from the earlier name (`reiskas`) is copied into the new data folder; nothing is overwritten or removed.
- **No build step, no packages:** lit-html through `shared/js/view.mjs`, `css/splitter.css` for what shared does not have.

## Run

Needs Windows 11 or any OS with **Node 26**, inside the [web apps checkout](https://github.com/or1n/or1ns-web-apps) (it provides `shared/`).

Double-click `Start Splitter.cmd`, or start the Personal suite, then open `http://localhost:8780/splitter/`:

```powershell
node personal/tray/server.mjs
```

## Security

Listens on this PC only; writes need the app's own header and a local Origin, and files come from an allow-list.

Report a problem privately through this repository's GitHub security advisories.

## Related

**Personal suite:** [Planner](https://github.com/or1n/or1ns-web-personal-planner) · [Resume Builder](https://github.com/or1n/or1ns-web-personal-resume) · [Invoices](https://github.com/or1n/or1ns-web-personal-invoices) · [Home Inventory](https://github.com/or1n/or1ns-web-personal-home-inventory) · [App Inventory](https://github.com/or1n/or1ns-web-personal-app-inventory) · [Tray](https://github.com/or1n/or1ns-web-personal-tray)

[All repositories](https://github.com/or1n/or1ns-web-apps) · [Shared UI library](https://github.com/or1n/or1ns-web-shared)

## Credits and licence

Code and design by or1n, under the [Apache License 2.0](LICENSE) ([NOTICE](NOTICE)). Third-party material is listed in [CREDITS.md](CREDITS.md) and keeps its own terms.

<!-- shared:begin -->
> [!NOTE]
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself.
<!-- shared:end -->
