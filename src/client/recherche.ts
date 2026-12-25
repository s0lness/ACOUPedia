export const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const near = (a: string, b: string) => {
  const k = a.length >= 8 ? 2 : 1;
  if (Math.abs(a.length - b.length) > k) return false;
  let prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > k) return false;
    prev = row;
  }
  return prev[b.length]! <= k;
};

export const proche = (titre: string, mots: string[]) => mots.every((m) => m.length >= 4 && titre.split(/[\s-]+/).some((t) => near(m, t)));

export function chercher<T>(liste: T[], q: string, titre: (x: T) => string, texte = titre): T[] {
  const mots = norm(q).split(/\s+/).filter(Boolean);
  const exacts = liste.filter((x) => { const t = norm(texte(x)); return mots.every((m) => t.includes(m)); });
  return exacts.length ? exacts : liste.filter((x) => proche(norm(titre(x)), mots));
}
