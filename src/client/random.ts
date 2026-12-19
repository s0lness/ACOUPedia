import { load } from "./search";

const go = async (replace = false) => {
  const rows = (await load()).filter((x) => x.row[2] !== "post" && x.row[2] !== "series" && x.row[4] >= 2);
  const to = `${rows[Math.floor(Math.random() * rows.length)].row[0]}.html`;
  if (replace) location.replace(to);
  else location.href = to;
};
document.addEventListener("click", (e) => {
  if (!(e.target as Element).closest('a[href="random.html"]')) return;
  e.preventDefault();
  go();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "r" || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
  go();
});
if (document.querySelector("[data-random]")) go(true);
