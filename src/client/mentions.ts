const section = document.querySelector<HTMLElement>(".mentions[data-src]");
if (section) {
  const article = document.querySelector<HTMLElement>("article[data-re]")!;
  let data: Promise<Record<string, [number, string, string][]>> | undefined;
  section.addEventListener("click", async (e) => {
    const toggle = (e.target as Element).closest<HTMLElement>(".voir");
    const post = toggle?.closest<HTMLElement>(".post[data-post]");
    const list = post?.querySelector("ul");
    if (!toggle || !post || !list || list.childElementCount) return;
    e.stopPropagation();
    data ??= fetch(section.dataset.src!).then((r) => r.json());
    const re = new RegExp(article.dataset.re!, article.dataset.fl);
    list.replaceChildren(...((await data)[post.dataset.post!] ?? []).map(([n, sentence, jump]) => {
      const li = document.createElement("li"), no = document.createElement("span"), text = document.createElement("span"), go = document.createElement("a");
      no.className = "meta";
      no.textContent = String(n);
      let at = 0;
      text.append("“");
      for (const m of sentence.matchAll(re)) {
        if (!m[0]) continue;
        const b = document.createElement("b");
        b.textContent = m[0];
        text.append(sentence.slice(at, m.index), b);
        at = m.index + m[0].length;
      }
      go.className = "go";
      go.href = jump;
      go.target = "_blank";
      go.rel = "noopener";
      go.setAttribute("aria-label", "Read in context");
      text.append(sentence.slice(at), "” ", go);
      li.append(no, text);
      return li;
    }));
    toggle.click();
  });
}
