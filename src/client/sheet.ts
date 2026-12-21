const bar = document.querySelector<HTMLElement>(".refbar");
if (bar && matchMedia("(max-width: 40rem)").matches) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") => {
    const x = document.createElement(tag);
    x.className = cls;
    x.textContent = text;
    return x;
  };
  const card = (nodes: Element[]) => {
    const c = el("div", "card");
    c.append(...nodes);
    return c;
  };
  const sheet = el("div", "sheet"), head = el("div", "sheethead"), title = el("b", ""), done = el("button", "done", "Done"), opener = el("button", "sheetb");
  const tags = bar.querySelector<HTMLElement>(".tags")!;
  done.type = opener.type = "button";
  opener.setAttribute("aria-label", "Sort and filter");
  opener.innerHTML = `<svg viewBox="0 0 16 16" width=18 height=18 aria-hidden=true><path d="M2 4.5h12M4 8h8M6.5 11.5h3" fill=none stroke=currentColor stroke-width=1.4 stroke-linecap=round /></svg>`;
  head.append(title, done);
  sheet.hidden = true;
  sheet.append(head, card([...bar.querySelectorAll(".dd[data-opt=sort]"), ...bar.querySelectorAll(".dd[data-opt=group]")]), card([...bar.querySelectorAll(".dd[data-dim]")]));
  bar.querySelector(".psearch")!.after(opener);
  bar.append(sheet);
  const sync = () => {
    const n = tags.querySelectorAll(".tag").length;
    title.textContent = n ? `${n} ${n === 1 ? "filter" : "filters"}` : "No filter";
    opener.classList.toggle("on", n > 0);
  };
  const show = (on: boolean) => {
    sheet.hidden = !on;
    document.documentElement.classList.toggle("sheeting", on);
    if (!on) for (const d of sheet.querySelectorAll<HTMLDetailsElement>("details[open]")) d.open = false;
  };
  new MutationObserver(sync).observe(tags, { childList: true });
  sync();
  opener.addEventListener("click", () => show(true));
  done.addEventListener("click", () => show(false));
  document.addEventListener("click", (e) => { if (!sheet.hidden && !sheet.contains(e.target as Node) && !opener.contains(e.target as Node)) show(false); });
}
