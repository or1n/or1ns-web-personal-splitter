// Expense Splitter in Dutch (the page is written in English). Only the interface: names, amounts and notes you type stay as they are.
import { translatePage } from '/shared/js/i18n-dom.mjs';

const words = {
  'Trip and event costs, split fairly': 'Kosten van een reis of evenement, eerlijk verdeeld',
  'Event or trip': 'Evenement of reis', 'none yet': 'nog geen', 'New event': 'Nieuw evenement', 'Delete event': 'Evenement verwijderen', 'Export CSV': 'CSV exporteren',
  'Make an event (a holiday, a dinner, a weekend), add the people, then every payment: who paid, how much, in which currency, and who took part.': 'Maak een evenement (een vakantie, een etentje, een weekend), voeg de mensen toe en daarna elke betaling: wie betaalde, hoeveel, in welke valuta en wie meedeed.',
  'People': 'Mensen', 'Add a person': 'Persoon toevoegen', 'Sources': 'Bronnen', 'Where the money came from: a card, cash, a shared account.': 'Waar het geld vandaan kwam: een pas, contant, een gezamenlijke rekening.',
  'Add a source': 'Bron toevoegen', 'Currency and exchange rates': 'Valuta en wisselkoersen', 'Settle in': 'Afrekenen in', 'Currency': 'Valuta', 'Rate': 'Koers',
  'Asks api.frankfurter.app (European Central Bank rates) for these currency codes only': 'Vraagt api.frankfurter.app (koersen van de Europese Centrale Bank) alleen naar deze valutacodes',
  "Get today's rates": 'Koersen van vandaag ophalen', 'Change the expense': 'Uitgave wijzigen', 'Add an expense': 'Uitgave toevoegen', 'Expenses': 'Uitgaven',
  'Date': 'Datum', 'What': 'Wat', 'Activity': 'Activiteit', 'Source': 'Bron', 'Paid by': 'Betaald door', 'Amount': 'Bedrag', 'Edit': 'Wijzigen', 'Delete': 'Verwijderen',
  'No expenses yet.': 'Nog geen uitgaven.', 'Who owes what': 'Wie moet wat', 'Person': 'Persoon', 'Paid': 'Betaald', 'Their share': 'Eigen deel', 'Balance': 'Saldo',
  'Settle up': 'Afrekenen', 'Everyone is even.': 'Iedereen staat quitte.', 'Show in another currency': 'In een andere valuta tonen', 'By activity': 'Per activiteit',
  'Total': 'Totaal', 'Share': 'Aandeel', 'Nothing yet.': 'Nog niets.', 'Dinner, Hotel, Day 3…': 'Etentje, Hotel, Dag 3…', 'Leave empty to use the rate from the table': 'Leeg laten voor de koers uit de tabel',
  'My rate': 'Eigen koers', 'Split': 'Verdeling', 'Equally': 'Gelijk', 'By percentage': 'In procenten', 'By shares': 'In delen', 'Exact amounts': 'Exacte bedragen', 'Shares': 'Delen',
  'Save changes': 'Wijzigingen opslaan', 'Add expense': 'Uitgave toevoegen', 'Cancel': 'Annuleren', 'Name of the event or trip?': 'Naam van het evenement of de reis?',
  'Currency to settle in?': 'In welke valuta afrekenen?', 'Cash': 'Contant', 'Card': 'Pas', 'This person is in expenses. Delete or change those first.': 'Deze persoon staat in uitgaven. Verwijder of wijzig die eerst.',
  'Could not get rates; type them in.': 'Koersen ophalen lukte niet; typ ze zelf in.', 'Delete this expense?': 'Deze uitgave verwijderen?', 'Saving…': 'Opslaan…', 'OK': 'OK', 'Save': 'Opslaan', 'Close': 'Sluiten',
};
const patterns = [
  [/^Saved (.*)$/, (_, t) => `Opgeslagen ${t}`], [/^Not saved: (.*)$/, (_, t) => `Niet opgeslagen: ${t}`], [/^Error: (.*)$/, (_, t) => `Fout: ${t}`],
  [/^Remove (.+)$/, (_, n) => `${n} verwijderen`],
];
translatePage({ base: 'en', words, patterns, skip: ['.brand__game', 'h1', '.app-links', '.apps-menu'] });
