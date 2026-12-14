// Use the next full clinic week in Québec, including when browsing from abroad.
const fr = document.documentElement.lang.startsWith("fr");
const locale = fr ? "fr-CA" : "en-CA";
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto", day: "2-digit", month: "2-digit", year: "numeric",
}).formatToParts(new Date());
const part = (type: string) => Number(today.find(p => p.type === type)?.value);
const monday = new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
monday.setUTCDate(monday.getUTCDate() + 7 - (monday.getUTCDay() + 6) % 7);
const days = Array.from(document.querySelectorAll<HTMLButtonElement>(".sr-daytab"));
const slots = document.querySelectorAll<HTMLButtonElement>(".sr-slot");
const form = document.querySelector<HTMLFormElement>("#sr-book-form")!;
const service = form.querySelector("select")!;
const summary = form.querySelector<HTMLElement>("#sr-picked")!;
const note = form.querySelector<HTMLElement>(".sr-book-note")!;
let selection = "";

function refresh() {
  note.textContent = "";
  summary.textContent = selection
    ? [selection, service.value].filter(Boolean).join(" · ")
    : fr ? "Choisissez une heure." : "Choose a time.";
}
days.forEach((day, i) => {
  const date = new Date(monday);
  date.setUTCDate(date.getUTCDate() + i);
  day.dataset.date = date.toLocaleDateString(locale, { timeZone: "UTC", dateStyle: "full" });
  day.textContent = date.toLocaleDateString(locale, {
    timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
  });
  day.addEventListener("click", () => {
    days.forEach(d => {
      d.classList.toggle("is-active", d === day);
      d.setAttribute("aria-pressed", String(d === day));
    });
    slots.forEach(slot => {
      slot.hidden = slot.dataset.forDay !== day.dataset.day;
      slot.classList.remove("is-picked");
      slot.setAttribute("aria-pressed", "false");
    });
    selection = "";
    refresh();
  });
});
slots.forEach(slot => slot.addEventListener("click", () => {
  slots.forEach(s => {
    s.classList.toggle("is-picked", s === slot);
    s.setAttribute("aria-pressed", String(s === slot));
  });
  const day = days.find(d => d.dataset.day === slot.dataset.forDay)!;
  selection = day.dataset.date + (fr ? " à " : " at ") + slot.textContent;
  refresh();
}));
service.addEventListener("change", refresh);
form.addEventListener("submit", event => {
  event.preventDefault();
  note.textContent = selection
    ? fr ? "Simulation terminée. Aucune demande envoyée." : "Simulation complete. No request was sent."
    : fr ? "Choisissez d’abord une heure." : "Choose a time first.";
});
