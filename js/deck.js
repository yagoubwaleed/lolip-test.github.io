// Horizontal slide deck: nav pill, arrows, keys, swipe, wheel, hash. Each slide can register hooks in
// window.SLIDES[id] = { init(el), enter(el), leave(el), build(i) }; init runs once, on the first enter.
// A slide with several .build figures shows one at a time: the arrows step through them before changing slide,
// and tabs at the start of each figure header jump between them (build(i) is called each time one is shown).
// Every figure header carries a progress line (.prog) that animations fill. When the shown animation has finished
// (window.deckDone(el) from a slide or .build marked data-anim, otherwise shortly after it appears), the deck
// points at what comes next: the next figure's tab, or the next-slide arrow.
(() => {
  // ?shot: no transitions, for headless screenshots
  if (location.search.includes("shot")) { window.SHOT = true; document.documentElement.classList.add("shot"); }
  const track = document.getElementById("track");
  // the deck only moves by transform; undo the browser's own anchor / focus scrolling
  const deck = track.parentElement;
  deck.addEventListener("scroll", () => { deck.scrollLeft = 0; deck.scrollTop = 0; });
  const slides = [...track.querySelectorAll(".slide")];
  const nav = document.getElementById("navList");
  const pill = document.getElementById("navPill");
  const prev = document.getElementById("prev"), next = document.getElementById("next");
  const pad = (n) => String(n).padStart(2, "0");
  let cur = -1, lock = false;
  // <html class="vflow">: slides stack vertically and the deck moves up / down (desktop only)
  const vertical = () => document.documentElement.classList.contains("vflow") && window.innerWidth > 960;
  // <html class="cflow">: one continuously scrolling page; the slide across the middle of the screen is the active one
  const cont = () => document.documentElement.classList.contains("cflow");
  const place = () => (track.style.transform = vertical() ? `translateY(${-100 * cur}vh)` : `translateX(${-100 * cur}vw)`);
  const inited = new Set();

  const buttons = slides.map((s, i) => {
    const li = document.createElement("li");
    li.innerHTML = `<button><span class="n">${pad(i + 1)}</span>${s.dataset.title}</button>`;
    li.firstChild.addEventListener("click", () => go(i));
    nav.appendChild(li);
    return li.firstChild;
  });

  const builds = (s) => [...s.querySelectorAll(".build")];
  document.querySelectorAll(".fig-head").forEach((h) => h.insertAdjacentHTML("beforeend", '<div class="prog"><i></i></div>'));
  slides.forEach((s) => {
    const bs = builds(s);
    if (bs.length < 2) return;
    bs.forEach((b, j) => {
      const tabs = document.createElement("div");
      tabs.className = "seg tabs";
      tabs.innerHTML = bs.map((o, k) => `<button aria-pressed="${k === j}">${o.dataset.label}</button>`).join("");
      tabs.querySelectorAll("button").forEach((x, k) => x.addEventListener("click", () => showBuild(s, k)));
      b.querySelector(".fig-title").replaceWith(tabs);
    });
  });
  function showBuild(s, k) {
    const bs = builds(s);
    if (!bs.length) return;
    uncue();
    s.dataset.b = k;
    bs.forEach((el, j) => (el.hidden = j !== k));
    history.replaceState(null, "", "#" + s.id + (k ? ":" + k : ""));
    window.SLIDES?.[s.id]?.build?.(k);
    if (!bs[k].hasAttribute("data-anim")) autoCue(bs[k]);
  }

  // ---- next cue
  let cueT = null;
  function uncue() {
    clearTimeout(cueT);
    next.classList.remove("ready");
    document.querySelectorAll(".tabs .cue").forEach((b) => b.classList.remove("cue"));
  }
  const autoCue = (el) => { clearTimeout(cueT); cueT = setTimeout(() => window.deckDone(el), window.SHOT ? 0 : 1800); };
  window.deckUncue = uncue;
  window.deckDone = (el) => {
    const s = slides[cur];
    if (!s || !(el === s || (s.contains(el) && !el.hidden))) return;    // finished somewhere no longer shown
    const bs = builds(s), k = +(s.dataset.b ?? 0);
    if (bs.length > 1 && k < bs.length - 1) bs[k].querySelectorAll(".tabs button")[k + 1].classList.add("cue");
    else if (cur < slides.length - 1) next.classList.add("ready");
  };
  // arrows, keys, swipe and wheel: next build of this slide first, then the next slide
  function step(d) {
    const s = slides[cur], n = builds(s).length, k = +(s.dataset.b ?? 0);
    if (n > 1 && k + d >= 0 && k + d < n) return showBuild(s, k + d);
    go(cur + d, { fromEnd: d < 0 });
  }

  function placePill() {
    const b = buttons[cur];
    pill.style.width = b.offsetWidth + "px";
    pill.style.transform = `translateX(${b.offsetLeft}px)`;
    const l = b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2;
    nav.scrollTo({ left: l, behavior: "smooth" });
  }

  function go(i, opts = {}) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    if (cont() && !opts.fromScroll) return slides[i].scrollIntoView({ behavior: opts.silent ? "instant" : "smooth" });
    if (i === cur) return;
    const dir = i > cur ? "next" : "prev";
    const old = slides[cur];
    uncue();
    if (old) { old.classList.remove("active"); window.SLIDES?.[old.id]?.leave?.(old); }
    cur = i;
    const s = slides[i];
    deck.scrollLeft = 0;
    if (!cont()) { place(); s.scrollTop = 0; }
    s.classList.add("active");
    buttons.forEach((b, k) => b.setAttribute("aria-current", k === i));
    placePill();
    prev.disabled = i === 0;
    next.disabled = i === slides.length - 1;
    if (i > 0) document.getElementById("hint").style.opacity = 0;
    const btn = dir === "next" ? next : prev;
    if (!opts.silent) { btn.classList.remove("go"); void btn.offsetWidth; btn.classList.add("go"); }
    history.replaceState(null, "", "#" + s.id);
    const hooks = window.SLIDES?.[s.id], n = builds(s).length;
    const k = opts.build ?? (opts.fromEnd ? Math.max(0, n - 1) : 0);
    if (n) { s.dataset.b = k; builds(s).forEach((el, j) => (el.hidden = j !== k)); }
    else if (!s.hasAttribute("data-anim")) autoCue(s);
    if (hooks) {
      if (!inited.has(s.id)) { inited.add(s.id); hooks.init?.(s); }
      // let the track move first, then play the slide's animation
      setTimeout(async () => { if (slides[cur] !== s) return; await hooks.enter?.(s); if (n && slides[cur] === s) showBuild(s, k); }, opts.silent ? 150 : 330);
    }
  }
  window.goSlide = go;

  document.getElementById("themeBtn").addEventListener("click", () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("theme", t); } catch (e) {}
    dispatchEvent(new Event("themechange"));
  });

  prev.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  document.querySelectorAll("[data-go]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); go(+a.dataset.go); }));
  document.addEventListener("click", (e) => { const a = e.target.closest(".narr-go"); if (a) { e.preventDefault(); go(cur + 1); } });
  document.addEventListener("keydown", (e) => {
    if (cont() || e.target.closest("input, textarea")) return;      // the continuous page scrolls natively
    const [fwd, back] = vertical() ? ["ArrowDown", "ArrowUp"] : ["ArrowRight", "ArrowLeft"];
    if ([fwd, "PageDown", " "].includes(e.key)) { e.preventDefault(); step(1); }
    if ([back, "PageUp"].includes(e.key)) { e.preventDefault(); step(-1); }
    if (e.key === "Home") go(0);
    if (e.key === "End") go(slides.length - 1);
  });

  // swipe
  let x0 = null, y0 = null;
  track.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  track.addEventListener("touchend", (e) => {
    if (x0 === null || cont()) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
    x0 = null;
  });

  // trackpad / wheel: one slide per gesture (desktop only; on phones a slide scrolls vertically)
  window.addEventListener("wheel", (e) => {
    if (window.innerWidth <= 960 || cont() || e.target.closest("input")) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) < 18 || lock) return;
    lock = true;
    step(d > 0 ? 1 : -1);
    setTimeout(() => (lock = false), 750);
  }, { passive: true });

  window.addEventListener("resize", () => { if (cur >= 0) { placePill(); place(); } });

  // continuous page: the active slide is the last one whose top has passed a reading line 40% down the screen (the last
  // slide once the page is scrolled to the bottom); a slide's content shows once it scrolls into view
  function onScroll() {
    if (!cont()) return;
    const line = innerHeight * 0.4, bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    let a = 0;
    slides.forEach((s, i) => {
      const r = s.getBoundingClientRect();
      if (r.top < innerHeight * 0.85 && r.bottom > 0) s.classList.add("seen");
      if (r.top <= line) a = i;
    });
    if (bottom) a = slides.length - 1;
    if (a !== cur) go(a, { fromScroll: true, silent: true });
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  const [hid, hb] = location.hash.slice(1).split(":");          // #slide or #slide:build
  const start = Math.max(0, slides.findIndex((s) => s.id === hid));
  // fonts first, so the nav pill measures the final widths
  (document.fonts?.ready ?? Promise.resolve()).then(() => {
    if (cont()) {
      // every section is on the page at once, so build all figures up front and keep the page height fixed
      slides.forEach((s) => { const h = window.SLIDES?.[s.id]; if (h && !inited.has(s.id)) { inited.add(s.id); h.init?.(s); } });
      if (start) slides[start].scrollIntoView({ behavior: "instant" }); go(start, { fromScroll: true, silent: true, build: hb ? +hb : undefined }); onScroll(); }
    else go(start, { silent: true, build: hb ? +hb : undefined });
  });
})();
