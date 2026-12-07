# Reiskas

> **How this is made:** I am a software developer (or1n). I build and learn in the open, and I use Claude (Anthropic) as a coding assistant: for drafting, reviewing and explaining code. I write, test and decide on every change myself. This is stated openly, not hidden.

Split the costs of a trip or an event between people, in any currency. Start with `Start Reiskas.cmd` (port 8773). Menu to the other personal apps at the top.

- **Event** with people and sources (card, cash, a shared account).
- **Expense**: what, date, activity, amount, currency, optional own exchange rate, source, who paid (one person or several with amounts), and who took part split equally, by percentage, by shares or by exact amounts. The page says in words what does not add up.
- **Rates**: per event, in the currency you settle in. Type your own, or press "Get today's rates" (asks api.frankfurter.app, ECB rates, sending only currency codes). An expense can carry its own rate, which wins.
- **Results**: who paid, their share and balance; the payments that settle everything (biggest debtor pays biggest creditor, at most n-1 payments); the same payments in another currency at a rate you give; totals by activity; CSV export.
- Money is held in cents; splits use the largest-remainder rule so parts always add up exactly (`js/calc.mjs`, tests in `tests/calc.test.mjs`).
- **Data**: `%LOCALAPPDATA%\PersonalSuite\reiskas\reiskas.json`, daily backups next to it, optional copy to the server folder (Storage button).
