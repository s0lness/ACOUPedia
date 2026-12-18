const menu = document.querySelector<HTMLElement>(".menub")!, drawer = document.querySelector<HTMLElement>(".drawer")!;
const setDrawer = (open: boolean) => {
  menu.setAttribute("aria-expanded", String(open));
  document.documentElement.classList.toggle("drawn", open);
};
menu.addEventListener("click", () => setDrawer(menu.getAttribute("aria-expanded") !== "true"));
document.querySelector(".scrim")!.addEventListener("click", () => setDrawer(false));
drawer.addEventListener("click", (e) => { if ((e.target as Element).closest("a")) setDrawer(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setDrawer(false); });

const bar = document.querySelector<HTMLElement>(".bar")!, input = bar.querySelector<HTMLInputElement>(".search input")!;
const setSearching = (on: boolean) => {
  bar.classList.toggle("searching", on);
  if (on) input.focus();
  else {
    input.value = "";
    input.dispatchEvent(new Event("input"));
    input.blur();
  }
};
bar.querySelector(".searchb")!.addEventListener("click", () => setSearching(true));
bar.querySelector(".searchx")!.addEventListener("click", () => setSearching(false));
