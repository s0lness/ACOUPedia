const toc = document.querySelector(".toc");
if (toc) {
  const links = [...toc.querySelectorAll<HTMLAnchorElement>("a")], heads = links.map((a) => document.getElementById(a.hash.slice(1)));
  let frame = 0;
  const mark = () => {
    frame = 0;
    const current = heads.findLastIndex((h) => h && h.getBoundingClientRect().top < innerHeight * 0.3);
    links.forEach((a, i) => a.toggleAttribute("aria-current", i === current));
  };
  addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(mark); }, { passive: true });
  mark();
}
