const card = document.querySelector<HTMLAnchorElement>("a[data-today]");
if (card) {
  const rows: [date: string, slug: string, title: string][] = JSON.parse(card.dataset.today!);
  const now = new Date(), day = 86400000;
  const gap = (date: string) => {
    const then = new Date(now.getFullYear(), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
    const d = Math.abs(Math.round((then.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / day));
    return Math.min(d, 365 - d);
  };
  const past = rows.filter(([date]) => Number(date.slice(0, 4)) < now.getFullYear());
  const near = Math.min(...past.map(([date]) => gap(date)));
  const found = past.filter(([date]) => gap(date) === near);
  const [date, slug, title] = found[now.getFullYear() % found.length];
  const when = new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", near ? { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" } : { year: "numeric", timeZone: "UTC" });
  if (near <= 3) {
    card.href = `${slug}.html`;
    card.querySelector("b")!.textContent = near ? "This week" : "On this day";
    card.querySelector("span")!.textContent = `${when}: ${title}`;
  }
}
