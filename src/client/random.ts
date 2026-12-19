import { load } from "./search";

const go = async (posts = false, replace = false) => {
  const rows = (await load()).filter((x) => (posts ? x.row[2] === "post" : x.row[2] !== "post" && x.row[2] !== "series" && x.row[4] >= 2));
  const to = `${rows[Math.floor(Math.random() * rows.length)].row[0]}.html`;
  if (replace) location.replace(to);
  else location.href = to;
};
document.addEventListener("click", (e) => {
  const a = (e.target as Element).closest('a[href="random.html"], a[href="random-post.html"]');
  if (!a) return;
  e.preventDefault();
  go(a.getAttribute("href") === "random-post.html");
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "r" || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
  go();
});
const page = document.querySelector<HTMLElement>("[data-random]");
if (page) go(page.dataset.random === "post", true);
