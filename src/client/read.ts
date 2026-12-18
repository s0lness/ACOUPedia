const READ = "acoup-wiki:read", PAGES = `${READ}-pages`;
const load = (key: string) => {
  try { return new Set<string>(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set<string>(); }
};
const save = (key: string, set: Set<string>) => {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch {}
};
const read = load(READ), seen = load(PAGES);
if (document.querySelector("article[data-re]")) {
  seen.add(location.pathname.split("/").pop()!.replace(/[.]html$/, ""));
  save(PAGES, seen);
}
const markRead = (a: Element) => {
  a.classList.add("read");
  a.closest(".plist li")?.classList.add("read");
};
export const paintRead = (root: ParentNode) => {
  for (const a of root.querySelectorAll<HTMLElement>("a[data-id]")) if (read.has(a.dataset.id!)) markRead(a);
  for (const a of root.querySelectorAll(".parts a, .links a, .start-list p a, .lead a")) if (seen.has((a.getAttribute("href") ?? "").replace(/[.]html$/, ""))) a.classList.add("seen");
};
paintRead(document);
document.addEventListener("click", (e) => {
  const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[data-id]");
  if (!a || e.defaultPrevented || a.host === location.host) return;
  read.add(a.dataset.id!);
  save(READ, read);
  for (const x of document.querySelectorAll(`a[data-id="${a.dataset.id}"]`)) markRead(x);
});
