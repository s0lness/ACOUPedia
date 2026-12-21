const bar = document.querySelector<HTMLElement>(".refbar");
if (bar && matchMedia("(max-width: 40rem)").matches) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") => {
    const x = document.createElement(tag);
    x.className = cls;
    x.textContent = text;
    return x;
  };
  const sheet = el("div", "sheet"), head = el("div", "sheethead"), done = el("button", "done", "Done"), opener = el("button", "sheetb", "Sort and filter");
  const fixed = [bar.querySelector<HTMLDetailsElement>(".dd[data-opt=sort]"), bar.querySelector<HTMLDetailsElement>(".dd[data-opt=group]")].filter((d) => !!d);
  done.type = opener.type = "button";
  head.append(el("b", "", "Sort and filter"), done);
  sheet.hidden = true;
  sheet.append(head, ...fixed, ...bar.querySelectorAll(".dd[data-dim]"));
  for (const d of fixed) {
    d.open = true;
    d.querySelector("summary")!.addEventListener("click", (e) => e.preventDefault());
  }
  bar.querySelector(".psearch")!.after(opener);
  bar.append(sheet);
  const show = (on: boolean) => {
    sheet.hidden = !on;
    document.documentElement.classList.toggle("sheeting", on);
  };
  opener.addEventListener("click", () => show(true));
  done.addEventListener("click", () => show(false));
}
