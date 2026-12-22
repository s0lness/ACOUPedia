import { domainLabel, epochLabel, placeLabel } from "./entities";

type Row = [icon: string, colour: string, label: string];
type Column = [title: string, note: string, width: number, rows: Row[]];

const mono = (size: number, fill: string, weight = 400) => `font-family="var(--mono)" font-size="${size}" font-weight="${weight}" fill="var(--${fill})"`;
const open = (w: number, h: number, label: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}"><rect width="${w}" height="${h}" rx="14" fill="var(--bg)"/>`;

const iconsOf = (css: string) =>
  new Map([...css.matchAll(/^\.([\w-]+) \{[^}\n]*--i: url\('data:image\/svg\+xml,([^']*)'\);/gm)].map(([, name, data]) => {
    const svg = decodeURIComponent(data!);
    return [name!, { width: svg.match(/stroke-width="([\d.]+)"/)![1]!, body: svg.replace(/^<svg[^>]*>|<\/svg>$/g, "") }];
  }));

const classification = (css: string, postTypes: string[]) => {
  const icons = iconsOf(css);
  const pins = (labels: string[]): Row[] => labels.map((l) => ["k-pin", "k-thing", l]);
  const columns: Column[] = [
    ["Type", "one per entry", 290, [["k-person", "k-person", "People"], ["k-person", "k-person", "Authors, artists and scholars"], ["k-place", "k-place", "Peoples and states"], ["k-place", "k-place", "Places"], ["k-institution", "k-place", "Institutions"], ["k-event", "k-event", "Wars and events"], ["k-fiction", "k-fiction", "Gods, myths and fiction"], ["k-thing", "k-thing", "Weapons, vehicles and ships"], ["k-term", "k-term", "Terms"], ["k-work", "k-work", "Works"], ["k-topic", "k-topic", "Topics"]]],
    ["Place", "where", 276, pins(Object.values(placeLabel))],
    ["Period", "when", 152, Object.entries(epochLabel).map(([k, l]): Row => [k === "medieval" || k === "modern" ? `w-${k}` : "w-other", k === "medieval" || k === "modern" ? `w-${k}` : "w-other", l])],
    ["Subject", "what about", 212, Object.entries(domainLabel).map(([k, l]): Row => [`k-s-${k}`, "k-thing", l])],
    ["Type of post", "one per post", 152, postTypes.map((l): Row => ["k-post", "k-thing", l])],
    ["About", "the work examined", 172, [["k-about", "k-thing", "Film and TV"], ["k-about", "k-thing", "Games"], ["k-about", "k-thing", "Novels"]]],
  ];
  const margin = 24, gap = 14, bar = 44, row = 27;
  const xs = columns.map((_, i) => margin + columns.slice(0, i).reduce((n, c) => n + c[2] + gap, 0));
  const width = xs.at(-1)! + columns.at(-1)![2] + margin;
  const top = margin + bar + 24;
  const tall = 68 + Math.max(...columns.map((c) => c[3].length)) * row;
  const low = top + tall + 24;
  const span = (y: number, from: number, to: number, colour: string, title: string, note: string) => {
    const x0 = xs[from]!, x1 = xs[to]! + columns[to]![2];
    const ticks = columns.map((c, i) => (i < from || i > to ? "" : `<path d="M${xs[i]! + c[2] / 2} ${y < top ? y + bar : top + tall}V${y < top ? top : y}" stroke="var(--${colour})" stroke-width="2"/>`)).join("");
    return `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="${bar}" rx="22" fill="var(--${colour})"/><text x="${x0 + 22}" y="${y + 28}" ${mono(15, "bg", 600)}>${title}<tspan font-weight="400" font-size="12.5" dx="14">${note}</tspan></text>${ticks}`;
  };
  const cards = columns.map(([title, note, w, rows], i) => {
    const x = xs[i]!;
    const lines = rows.map(([icon, colour, label], j) => `<g transform="translate(${x + 16} ${top + 66 + j * row})" fill="none" stroke="var(--${colour})" stroke-width="${icons.get(icon)!.width}" stroke-linecap="round" stroke-linejoin="round">${icons.get(icon)!.body}</g><text x="${x + 40}" y="${top + 78.5 + j * row}" ${mono(13, "fg")}>${label}</text>`).join("");
    return `<rect x="${x}" y="${top}" width="${w}" height="${tall}" rx="10" fill="var(--surface)" stroke="var(--line)"/><text x="${x + 16}" y="${top + 28}" ${mono(15, "fg", 600)}>${title}</text><text x="${x + 16}" y="${top + 45}" ${mono(11, "muted")}>${note.toUpperCase()}</text><path d="M${x + 16} ${top + 56}H${x + w - 16}" stroke="var(--line)"/>${lines}`;
  }).join("");
  return `${open(width, low + bar + margin, "The classification: an entry has a type, a place, a period and a subject; a post or series has a place, a period, a subject, a type of post and an About.")}${span(margin, 0, 3, "accent", "ENTRY", "a person, place, event, term or work the blog mentions")}${span(low, 1, 5, "k-thing", "POST OR SERIES", "what the blog publishes")}${cards}</svg>`;
};

const organization = () => {
  const margin = 24, w = 290, h = 64, gapX = 96, gapY = 64;
  const x = (c: number) => margin + c * (w + gapX), y = (r: number) => margin + r * (h + gapY);
  const boxes: [number, number, string, string, boolean, string][] = [
    [0, 0, "Post", "what the blog publishes", false, "articles.html"],
    [1, 0, "Entry", "a gloss and every mention", true, "all.html"],
    [2, 0, "Overview", "a long written page", false, "overviews.html"],
    [0, 1, "Series", "posts published as one set", false, "articles.html?type=series"],
    [1, 1, "Work", "book, source, film or game", false, "all.html?kind=work"],
    [2, 1, "Bibliography", "every work cited", false, "bibliography.html"],
  ];
  const arrow = (x1: number, y1: number, x2: number, y2: number, dashed = false) => {
    const a = Math.atan2(y2 - y1, x2 - x1), tip = (d: number, s: number) => `${(x2 - 9 * Math.cos(a) + s * 4.5 * Math.sin(a) * d).toFixed(1)} ${(y2 - 9 * Math.sin(a) - s * 4.5 * Math.cos(a) * d).toFixed(1)}`;
    return `<path d="M${x1} ${y1}L${(x2 - 6 * Math.cos(a)).toFixed(1)} ${(y2 - 6 * Math.sin(a)).toFixed(1)}" stroke="var(--muted)" stroke-width="1.6"${dashed ? ' stroke-dasharray="4 4"' : ""}/><path d="M${x2} ${y2}L${tip(1, 1)}L${tip(1, -1)}z" fill="var(--muted)"/>`;
  };
  const label = (tx: number, ty: number, text: string, anchor = "middle") => `<text x="${tx}" y="${ty}" text-anchor="${anchor}" ${mono(12, "muted")}>${text}</text>`;
  const mid = (c: number) => x(c) + w / 2, between = (c: number) => x(c) + w + gapX / 2;
  const links = [
    arrow(x(0) + w, y(0) + h / 2, x(1), y(0) + h / 2), label(between(0), y(0) + h / 2 - 9, "mentions"),
    arrow(x(1) + w, y(0) + h / 2, x(2), y(0) + h / 2), label(between(1), y(0) + h / 2 - 9, "some have"),
    arrow(mid(0), y(0) + h, mid(0), y(1)), label(mid(0) + 10, y(0) + h + gapY / 2 + 4, "part of", "start"),
    arrow(x(0) + w, y(0) + h, x(1), y(1) + 14), label(between(0) + 6, y(0) + h + gapY / 2 - 12, "cites", "start"),
    arrow(mid(1), y(1), mid(1), y(0) + h, true), label(mid(1) + 10, y(0) + h + gapY / 2 + 4, "is also an", "start"),
    arrow(x(1) + w, y(1) + h / 2, x(2), y(1) + h / 2), label(between(1), y(1) + h / 2 - 9, "listed in"),
  ].join("");
  const drawn = boxes.map(([c, r, title, note, main, href]) => `<a href="${href}"><rect x="${x(c)}" y="${y(r)}" width="${w}" height="${h}" rx="10" fill="var(--surface)" stroke="var(--${main ? "accent" : "line"})"${main ? ' stroke-width="2"' : ""}/><text x="${x(c) + 18}" y="${y(r) + 27}" ${mono(15, main ? "accent" : "fg", 600)}>${title}</text><text x="${x(c) + 18}" y="${y(r) + 47}" ${mono(12, "muted")}>${note}</text></a>`).join("");
  return `${open(x(2) + w + margin, y(1) + h + margin, "How the site is organized: a post is part of a series, mentions entries and cites works; a work is also an entry and is listed in the bibliography; some entries have an overview.")}${links}${drawn}</svg>`;
};

export const diagrams = (css: string, postTypes: string[]) => ({ classification: classification(css, postTypes), organization: organization() });

export const standalone = (svg: string, css: string) => {
  const lines = css.split("\n");
  const dark = lines.slice(lines.findIndex((l) => l.includes("--scheme: dark"))).slice(0, 3).join(" ");
  const values = new Map([...`${lines.slice(0, 4).join(" ")} ${dark}`.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, k, v]) => [k!, v!.replace(/"/g, "'")]));
  return svg.replace(/<\/?a\b[^>]*>/g, "").replace(/var\(--([\w-]+)\)/g, (_, k: string) => values.get(k)!);
};
