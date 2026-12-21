import { cardOf, type Card } from "./search";

const touch = !matchMedia("(hover:hover)").matches;
const card = document.createElement("div");
card.className = "preview";
card.hidden = true;
document.body.append(card);

let current: HTMLAnchorElement | null = null, lastCite: HTMLAnchorElement | undefined;
let showTimer: ReturnType<typeof setTimeout> | undefined, hideTimer: ReturnType<typeof setTimeout> | undefined;
let posts: Promise<Record<string, Card>> | undefined;

const pick = (a: HTMLAnchorElement | null) => {
  current?.classList.remove("on");
  current = a;
  a?.classList.add("on");
};
const close = () => {
  clearTimeout(showTimer);
  card.hidden = true;
  pick(null);
};
const hide = () => {
  clearTimeout(showTimer);
  hideTimer = setTimeout(close, 200);
};
card.addEventListener("mouseenter", () => clearTimeout(hideTimer));
card.addEventListener("mouseleave", hide);

const el = (tag: string, cls: string, text: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.textContent = text;
  return e;
};
const readLink = (a: HTMLAnchorElement) => {
  const l = el("a", "more", "Read in context ›") as HTMLAnchorElement;
  l.href = a.href;
  if (a.dataset.id) l.dataset.id = a.dataset.id;
  if (a.target) {
    l.target = "_blank";
    l.rel = "noopener";
  }
  return l;
};
const cardData = async (a: HTMLAnchorElement): Promise<Card | null | undefined> => {
  if (a.dataset.s) return null;
  if (a.dataset.id) {
    posts ??= fetch("posts.json").then((r) => r.json());
    return (await posts)[a.dataset.id];
  }
  return cardOf(a.getAttribute("href")!.slice(0, -5));
};
const quote = (a: HTMLAnchorElement) => {
  const sentence = a.dataset.s!, article = a.closest<HTMLElement>("article")!, p = el("p", "", "");
  let at = 0;
  for (const m of sentence.matchAll(new RegExp(article.dataset.re!, article.dataset.fl))) {
    if (!m[0]) continue;
    p.append(sentence.slice(at, m.index), el("b", "", m[0]));
    at = m.index + m[0].length;
  }
  p.append(sentence.slice(at));
  return [p, el("span", "meta", a.dataset.p!), readLink(a)];
};
const show = (a: HTMLAnchorElement, d: Card | null | undefined) => {
  if (current !== a) return;
  clearTimeout(hideTimer);
  card.classList.toggle("quote", !d);
  if (d) {
    const [title, text, meta, date] = d;
    card.replaceChildren(el("b", "", title), ...(date ? [el("span", "meta date", date)] : []), el("p", "", text), ...(meta ? [el("span", "meta", meta)] : []));
  } else card.replaceChildren(...quote(a));
  card.hidden = false;
  const r = a.getBoundingClientRect();
  card.style.left = `${Math.max(8, Math.min(r.left, innerWidth - card.offsetWidth - 8)) + scrollX}px`;
  card.style.top = `${r.bottom + scrollY + 6}px`;
};
const linkOf = (e: Event) => (e.target as Element).closest?.<HTMLAnchorElement>('main a[href$=".html"], article a.cite, main a[data-id]') ?? null;
const isCite = (a: HTMLAnchorElement | null): a is HTMLAnchorElement => !!a?.matches("article a.cite");

if (!touch) document.addEventListener("mouseover", async (e) => {
  const a = linkOf(e);
  if (!a || a === current) return;
  clearTimeout(hideTimer);
  clearTimeout(showTimer);
  const d = await cardData(a);
  if (!d && !a.dataset.s) return;
  showTimer = setTimeout(() => {
    pick(a);
    show(a, d);
  }, 350);
  a.addEventListener("mouseleave", hide, { once: true });
});

document.addEventListener("click", async (e) => {
  const a = linkOf(e), target = e.target as Element;
  if (touch && a && a !== current && (isCite(a) || a.matches(".wide a.d"))) {
    e.preventDefault();
    pick(a);
    const d = await cardData(a);
    if (d || a.dataset.s) show(a, d);
  } else if (isCite(a)) {
    e.preventDefault();
    close();
    lastCite = a;
    location.hash = `n${a.textContent}`;
  } else if (target.closest?.(".notes .back") && lastCite?.textContent === target.textContent) {
    e.preventDefault();
    location.hash = lastCite.id;
  } else if (!target.closest?.(".preview")) close();
});
