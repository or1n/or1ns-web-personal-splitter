// A trip can be shown in Dutch or English. What you typed stays as typed; the Dutch wording sits next to it (titleNl, noteNl, activityNl,
// nameNl) and is only shown when the trip is set to Dutch. Where there is no Dutch wording, the original shows.
const dutch = (key) => `${key}Nl`;
export const DUTCH_FIELDS = Object.fromEntries(["title", "note", "activity"].map((key) => [key, dutch(key)]));

const said = (o, key, nl) => (nl && o[nl] ? { ...o, [key]: o[nl] } : o);

/** The event as it reads in `lang`. Pure: a copy for showing and printing; edit and save the original. */
export function inLanguage(event, lang) {
  if (lang !== "nl") return event;
  return {
    ...event,
    sources: event.sources.map((s) => said(s, "name", dutch("name"))),
    expenses: event.expenses.map((x) => Object.entries(DUTCH_FIELDS).reduce((o, [key, nl]) => said(o, key, nl), x)),
  };
}
