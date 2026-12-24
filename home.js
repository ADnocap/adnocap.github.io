/* home.js: the home page's behaviour (front matter `extra_scripts: home.js`).
   1. The work section. The list in the page is the content; this turns it into a pinned,
      wheel-driven horizontal timeline with a dated scrubber at its foot, and runs the filter
      by kind on both views. Narrow or short screens and prefers-reduced-motion keep the list.
   2. The hero: a simulation, on synthetic data, of the kind of forecast Phantom makes (one
      Student-t per horizon, 1 to 30 days ahead), with the future drawn from those same
      distributions and the coverage of the 90% band counted as it arrives. */

/* ---------- the work list, the filter and the timeline ---------- */
(function () {
  "use strict";
  const work = document.getElementById("work"), ledger = document.getElementById("ledger");
  if (!work || !ledger) return;
  const rows = [...ledger.querySelectorAll(".entry")], yearRows = [...ledger.querySelectorAll(".year")];

  // read every entry back from the list markup
  const WORK = [];
  let year = null;
  for (const li of ledger.children) {
    if (li.classList.contains("year")) { year = parseInt(li.textContent, 10); continue; }
    if (!li.classList.contains("entry")) continue;
    const q = s => li.querySelector(s), html = s => (q(s) ? q(s).innerHTML : "");
    WORK.push({
      y: year, when: (li.dataset.when || "").trim(), type: li.dataset.type || "",
      d: q(".when .d") ? q(".when .d").textContent : "", dH: html(".when .d"), kH: html(".when .k"),
      sk: html(".sk"), head: html(".head"), text: html(".text"),
      key: q(".key .n") ? q(".key .n").textContent : "", keyH: html(".key .n"), unitH: html(".key .u"),
      title: q("h3") ? q("h3").textContent : "", linked: !!li.querySelector("h3 a"),
    });
  }
  if (!WORK.length) return;

  /* --- dates: each entry stands at the month it ended (ongoing work stands at now) --- */
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], mi = s => MON.indexOf(s);
  const today = new Date(), NOW = Math.max(2026 * 12 + 11, today.getFullYear() * 12 + today.getMonth());
  function parseWhen(w) {
    const s = w.when; let m;
    if ((m = /^([A-Z][a-z]{2})$/.exec(s))) { const a = w.y * 12 + mi(m[1]); return { s: a, e: a }; }
    if ((m = /^([A-Z][a-z]{2})\s*→$/.exec(s))) return { s: w.y * 12 + mi(m[1]), e: NOW };
    if ((m = /^([A-Z][a-z]{2})–([A-Z][a-z]{2})$/.exec(s))) return { s: w.y * 12 + mi(m[1]), e: w.y * 12 + mi(m[2]) };
    if ((m = /^([A-Z][a-z]{2}) (\d\d)–([A-Z][a-z]{2}) (\d\d)$/.exec(s))) return { s: (2000 + +m[2]) * 12 + mi(m[1]), e: (2000 + +m[4]) * 12 + mi(m[3]) };
    return { s: null, e: w.y * 12 + 6 };  // years only: no month is given, so it sits mid-year
  }
  const E = WORK.map((w, i) => Object.assign({ w, i }, parseWhen(w))).sort((a, b) => b.e - a.e || a.i - b.i);

  const list = document.getElementById("tl-list");
  list.innerHTML = E.map(o => { const w = o.w;
    return `<li class="pn" data-type="${w.type}"${w.linked ? "" : ' tabindex="0"'}>
      <div class="pn-key"><div class="pn-sk" aria-hidden="true">${w.sk}</div>${w.key ? `<span class="n">${w.keyH}</span><span class="u">${w.unitH}</span>` : ""}</div>
      <div class="pn-front"><p class="pn-when"><span class="d">${w.dH}</span><span class="k">${w.kH}</span></p>
        <div class="head">${w.head}</div>
        <p class="pn-text">${w.text}</p></div>
      <i class="pn-stem" aria-hidden="true"></i>
    </li>`; }).join("");
  [...list.children].forEach((el, k) => { const o = E[k]; o.el = el; o.key = el.querySelector(".pn-key"); o.sk = el.querySelector(".pn-sk"); o.focusEl = el.querySelector("h3 a") || el; o.tick = null; });

  /* --- the timeline --- */
  const runway = document.getElementById("runway"), pin = document.getElementById("pin");
  const stage = document.getElementById("stage"), move = document.getElementById("tl-move"), yearsEl = document.getElementById("tl-years");
  const scrub = document.getElementById("scrub"), ticksEl = document.getElementById("ticks"), headEl = document.getElementById("playhead"), nowEl = document.getElementById("now");
  const viewBtn = document.getElementById("view-btn");
  const AUTO = matchMedia("(max-width: 820px), (max-height: 560px), (prefers-reduced-motion: reduce)");
  let userList = false; try { userList = localStorage.getItem("work-view") === "list"; } catch (e) {}
  let mode = "list", vw = 0, vh = 0, inset = 0, COL = 440, maxT = 0, runTop = 0, T = -1, vis = [], yrs = [], cur = -1, ticking = 0;
  let ctr = [], slope = 1, stepPx = 1;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function build() {
    if (mode !== "tl") return;
    vw = document.documentElement.clientWidth; vh = window.innerHeight;
    const gut = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gut")) || 40;
    inset = Math.round(Math.max(0, (vw - 1240) / 2) + gut);
    COL = Math.round(clamp(vw * 0.32, 400, 500));
    const EMPTY = 40, PW = COL - 56;
    list.style.setProperty("--pw", PW + "px");
    E.forEach(o => { o.tick = null; o.el.classList.remove("is-on"); });
    vis = E.filter(o => !o.el.hidden);
    if (!vis.length) return;
    const hi = Math.max(...vis.map(o => o.e)), lo = Math.min(...vis.map(o => o.s ?? o.e));
    const by = new Map(); vis.forEach(o => { if (!by.has(o.e)) by.set(o.e, []); by.get(o.e).push(o); });
    const months = []; for (let m = hi; m >= lo; m--) { const n = (by.get(m) || []).length; months.push({ m, n, w: n ? n * COL : EMPTY, Y: Math.floor(m / 12) }); }
    // the big year labels, measured once per layout
    const Ys = [...new Set(months.map(o => o.Y))];
    yearsEl.innerHTML = Ys.map(Y => `<span class="yr">${Y}</span>`).join("");
    yrs = Ys.map((Y, k) => { const el = yearsEl.children[k]; return { Y, el, w: el.getBoundingClientRect().width }; });
    // a short year gets wider empty months so its label has room before the next one pushes it out
    yrs.slice(0, -1).forEach(y => {
      const ms = months.filter(o => o.Y === y.Y), tot = ms.reduce((a, o) => a + o.w, 0), empt = ms.filter(o => !o.n), need = 2 * (y.w + 48);
      if (tot < need && empt.length) empt.forEach(o => o.w += (need - tot) / empt.length);
    });
    let x = inset; months.forEach(o => { o.x = Math.round(x); x += o.w; });
    const mx = new Map(months.map(o => [o.m, o]));
    by.forEach((arr, m) => arr.forEach((o, j) => { o.x = mx.get(m).x + j * COL; }));
    vis.forEach(o => {
      if (o.w.key) o.el.style.setProperty("--kfs", Math.min(54, Math.floor((PW - 24) / ([...o.w.key].length * 0.6))) + "px");
      o.el.style.transform = `translate3d(${o.x}px,0,0)`;
    });
    yrs.forEach(y => { y.a = months.find(o => o.Y === y.Y).x; });
    const trackW = Math.max(...vis.map(o => o.x + COL)) + inset;
    maxT = Math.max(0, trackW - vw);
    runway.style.height = (maxT + vh) + "px";
    runTop = runway.getBoundingClientRect().top + window.scrollY;
    // the reading position slides from the left edge to the right as you go, so the last entries are reached too
    ctr = vis.map(o => o.x + COL / 2);
    slope = 1 + (maxT ? Math.max(0, vw - 2 * inset - COL) / maxT : 0);
    // the scrubber: today at the left, one tick per entry, the year where it changes
    const SW = scrub.clientWidth, n = vis.length;
    stepPx = SW / (n + 0.5);
    let h = `<span class="tk yr" style="left:0"></span><span class="lb" style="left:0">today</span>`, yr = null;
    vis.forEach((o, i) => {
      const Y = Math.floor(o.e / 12), tx = (stepPx * (i + 1)).toFixed(1), first = Y !== yr;
      h += `<span class="tk${first ? " yr" : ""}" style="left:${tx}px"></span>`;
      if (first) { yr = Y; h += `<span class="lb" style="left:${tx}px">${Y}</span>`; }
    });
    ticksEl.innerHTML = h;
    const tks = [...ticksEl.querySelectorAll(".tk")].slice(1);
    vis.forEach((o, i) => { o.tick = tks[i]; if (o.el.matches(":hover, :focus-within")) o.tick.classList.add("hot"); });
    scrub.setAttribute("aria-valuemax", n);
    cur = -1; T = -1; update();
  }
  // reading position (track px) <-> fractional entry <-> scroll offset
  function fiOf(rx) { const n = ctr.length; if (n < 2 || rx <= ctr[0]) return 0; for (let i = 0; i < n - 1; i++) if (rx < ctr[i + 1]) return i + (rx - ctr[i]) / (ctr[i + 1] - ctr[i]); return n - 1; }
  function rxOf(fi) { const n = ctr.length, i = clamp(Math.floor(fi), 0, n - 1), j = Math.min(n - 1, i + 1); return ctr[i] + (ctr[j] - ctr[i]) * clamp(fi - i, 0, 1); }
  const tOfRx = rx => clamp((rx - inset - COL / 2) / slope, 0, maxT);

  function update() {
    ticking = 0;
    if (mode !== "tl" || !vis.length) return;
    const t = clamp(window.scrollY - runTop, 0, maxT);
    if (t === T) return; T = t;
    move.style.transform = `translate3d(${-t}px,0,0)`;
    // parallax inside each panel: the sketch lags most, the number a little, the text moves with the page
    const c = vw / 2, lim = vw / 2 + COL;
    for (const o of vis) {
      const d = clamp(o.x + COL / 2 - t - c, -lim, lim);
      o.key.style.transform = `translate3d(${(-0.1 * d).toFixed(1)}px,0,0)`;
      o.sk.style.transform = `translate3d(${(-0.2 * d).toFixed(1)}px,0,0)`;
    }
    // years: the slowest layer. A label enters with its year, drifts at half speed over it,
    // waits at the left edge while the year is on screen, and is pushed out by the next one
    let next = Infinity;
    for (let i = yrs.length - 1; i >= 0; i--) {
      const y = yrs[i], edge = y.a - t, door = vw - y.w - 24;
      let x = edge >= door ? edge : door - 0.5 * (door - edge);
      x = Math.min(Math.max(x, inset), next - y.w - 48);
      y.el.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
      next = x;
    }
    // the scrubber follows the reading position
    const fi = fiOf(inset + COL / 2 + t * slope), k = Math.round(fi);
    headEl.style.transform = `translate3d(${(stepPx * (fi + 1)).toFixed(1)}px,0,0)`;
    if (k !== cur) {
      if (cur >= 0 && vis[cur]) { vis[cur].el.classList.remove("is-on"); if (vis[cur].tick) vis[cur].tick.classList.remove("on"); }
      cur = k; const o = vis[k];
      o.el.classList.add("is-on"); if (o.tick) o.tick.classList.add("on");
      nowEl.textContent = o.w.d;
      scrub.setAttribute("aria-valuenow", k + 1);
      scrub.setAttribute("aria-valuetext", `${k + 1} of ${vis.length}: ${o.w.title}, ${o.w.d}`);
    }
  }

  function setMode() {
    const auto = AUTO.matches, m = auto || userList ? "list" : "tl";
    work.classList.toggle("auto", auto);
    viewBtn.textContent = m === "tl" ? "View as list" : "View as timeline";
    if (m === mode) { build(); return; }
    mode = m; work.classList.toggle("tl", m === "tl");
    if (m === "tl") build();
    else { runway.style.height = ""; move.style.transform = ""; }
  }
  viewBtn.addEventListener("click", () => {
    const top = runway.getBoundingClientRect().top + window.scrollY, inside = window.scrollY > top;
    userList = !userList; try { localStorage.setItem("work-view", userList ? "list" : "tl"); } catch (e) {}
    setMode();
    if (inside) window.scrollTo({ top, behavior: "instant" });
    viewBtn.focus({ preventScroll: true });
  });

  // filter by kind: both views; the timeline drops the panels and its track and its axis shorten
  const g = document.getElementById("filters"), btns = [...g.querySelectorAll("button")];
  function apply(f) {
    btns.forEach(b => { const on = b.dataset.filter === f; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    rows.forEach(r => r.hidden = !(f === "all" || r.dataset.type === f));
    yearRows.forEach(y => { let n = y.nextElementSibling, any = false; while (n && !n.classList.contains("year")) { if (!n.hidden) any = true; n = n.nextElementSibling; } y.hidden = !any; });
    E.forEach(o => o.el.hidden = !(f === "all" || o.w.type === f));
  }
  g.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const f = b.dataset.filter; apply(f);
    if (history.replaceState) history.replaceState(null, "", f === "all" ? location.pathname + location.search : "#kind=" + f);
    if (mode === "tl") {
      build();
      if (window.scrollY > runTop) { window.scrollTo({ top: runTop, behavior: "instant" }); update(); }
      stage.classList.remove("fade"); void stage.offsetWidth; stage.classList.add("fade");
    }
  });
  const hm = /^#kind=(work|research|project|competition)$/.exec(location.hash);
  if (hm) apply(hm[1]);

  // go to an entry: it comes to the reading position, so the scrubber marks it too
  function goTo(i, smooth) {
    const o = vis[i]; if (!o) return;
    const top = runTop + tOfRx(ctr[i]);
    window.scrollTo({ top, behavior: smooth && Math.abs(top - window.scrollY) <= vh ? "smooth" : "instant" });  // a long jump is instant
  }
  // keyboard: Tab or the arrow keys reach every entry and bring it into view
  function bringIntoView(o) {
    const sx = o.x - T, pinned = window.scrollY >= runTop - 1 && window.scrollY <= runTop + maxT + 1;
    if (pinned && sx >= inset - 2 && sx + COL - 56 <= vw - 16) return;
    goTo(vis.indexOf(o), true);
  }
  const setHot = (o, on) => { if (o && o.tick) o.tick.classList.toggle("hot", on); };
  E.forEach(o => {
    o.el.addEventListener("pointerenter", () => setHot(o, true));
    o.el.addEventListener("pointerleave", () => setHot(o, o.el.contains(document.activeElement)));
    o.el.addEventListener("focusout", e => { if (!o.el.contains(e.relatedTarget)) setHot(o, o.el.matches(":hover")); });
  });
  list.addEventListener("focusin", e => {
    if (mode !== "tl") return;
    const li = e.target.closest(".pn"), o = li && E.find(q => q.el === li);
    if (o) { setHot(o, true); requestAnimationFrame(() => bringIntoView(o)); }
  });
  list.addEventListener("keydown", e => {
    if (mode !== "tl" || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
    const li = e.target.closest(".pn"), j = vis.findIndex(q => q.el === li);
    const o = vis[j + (e.key === "ArrowRight" ? 1 : -1)];
    if (j < 0 || !o) return;
    e.preventDefault(); o.focusEl.focus({ preventScroll: true });
  });
  // a sideways swipe or Shift-wheel over the timeline moves it too, without ever leaving it
  pin.addEventListener("wheel", e => {
    if (mode !== "tl" || e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2) return;
    const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? vh : 1;
    const y = clamp(window.scrollY + e.deltaX * k, runTop, runTop + maxT);
    if (y !== window.scrollY) window.scrollTo({ top: y, behavior: "instant" });
  }, { passive: true });

  // the dated axis is a scrubber: click to jump, drag to scrub, arrow keys step one entry
  let scrubbing = false, pend = -1, pendT = 0;
  function seek(clientX) {
    if (!vis.length) return;
    const r = scrub.getBoundingClientRect(), fi = clamp((clientX - r.left) / stepPx - 1, 0, vis.length - 1);
    window.scrollTo({ top: runTop + tOfRx(rxOf(fi)), behavior: "instant" });
  }
  scrub.addEventListener("pointerdown", e => {
    if (mode !== "tl" || e.button > 0) return;
    e.preventDefault(); scrub.focus({ preventScroll: true });
    scrubbing = true; scrub.setPointerCapture(e.pointerId); seek(e.clientX);
  });
  scrub.addEventListener("pointermove", e => { if (scrubbing) seek(e.clientX); });
  const endScrub = () => { scrubbing = false; };
  scrub.addEventListener("pointerup", endScrub);
  scrub.addEventListener("pointercancel", endScrub);
  scrub.addEventListener("keydown", e => {
    if (mode !== "tl" || !vis.length) return;
    const base = performance.now() - pendT < 700 && pend >= 0 ? pend : Math.max(0, cur);
    let k = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") k = base + 1; else if (e.key === "ArrowLeft" || e.key === "ArrowDown") k = base - 1;
    else if (e.key === "Home") k = 0; else if (e.key === "End") k = vis.length - 1;
    if (k === null) return;
    e.preventDefault(); k = clamp(k, 0, vis.length - 1); pend = k; pendT = performance.now(); goTo(k, true);
  });

  window.addEventListener("scroll", () => { if (!ticking) ticking = requestAnimationFrame(update); }, { passive: true });
  let rt = 0; window.addEventListener("resize", () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(setMode); });
  if (AUTO.addEventListener) AUTO.addEventListener("change", setMode);
  setMode();
  // the layout depends on the fonts' metrics and on everything above the section
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(setMode);
  window.addEventListener("load", () => { if (mode === "tl") { const t = runway.getBoundingClientRect().top + window.scrollY; if (Math.abs(t - runTop) > 1) build(); } });
})();

/* ---------- the hero: Phantom's kind of forecast on a synthetic series, and the future walking through it ---------- */
(function () {
  "use strict";
  const hero = document.querySelector(".hero"), space = document.getElementById("plot-space");
  if (!hero || !space) return;
  const cvP = hero.querySelector("canvas.pile"), cP = cvP.getContext("2d");
  const hzIn = document.getElementById("hz"), hzV = document.getElementById("hz-v");
  const nuIn = document.getElementById("nu"), nuV = document.getElementById("nu-v");
  const covV = document.getElementById("cov-v"), covN = document.getElementById("cov-n");
  const pMu = document.getElementById("p-mu"), pSig = document.getElementById("p-sig"), pSigN = document.getElementById("p-sig-n"), pNu = document.getElementById("p-nu");
  const RM = matchMedia("(prefers-reduced-motion: reduce)");

  /* --- math --- */
  const LN = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(z) { if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z); z -= 1; let x = LN[0]; for (let i = 1; i < 9; i++) x += LN[i] / (z + i); const t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x); }
  const LOGPHI0 = -0.5 * Math.log(2 * Math.PI), phi = x => Math.exp(LOGPHI0 - x * x / 2);
  function erfc(x) { const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r; }
  const nUpper = z => 0.5 * erfc(z / Math.SQRT2);           // P(N > z)
  // regularised incomplete beta I_x(a, b): continued fraction (Lentz), as in Numerical Recipes
  function betacf(a, b, x) {
    const TINY = 1e-300, EPS = 3e-14, qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < TINY) d = TINY; d = 1 / d; let h = d;
    for (let m = 1; m <= 300; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }
  function ibeta(x, a, b, lB) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(a * Math.log(x) + b * Math.log1p(-x) - lB);
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // the Student-t in use: density constant, upper tail, and its quantile at a normal z, F_t^-1(Phi(z))
  let NU = 2.1, LC = 0, LB = 0;
  function setNu(nu) { NU = nu; LC = lgamma((nu + 1) / 2) - lgamma(nu / 2) - 0.5 * Math.log(nu * Math.PI); LB = lgamma(nu / 2) + lgamma(0.5) - lgamma(nu / 2 + 0.5); }
  const tpdf = x => Math.exp(LC - (NU + 1) / 2 * Math.log1p(x * x / NU));
  const tUpper = t => 0.5 * ibeta(NU / (NU + t * t), NU / 2, 0.5, LB);   // P(T > t), t >= 0
  function tQuant(z) {
    const a = Math.abs(z); if (a < 1e-12) return 0;
    const q = nUpper(a); if (!(q > 0)) return Math.sign(z) * 1e9;
    let lo = -14, hi = 18;   // bisection on log t
    for (let i = 0; i < 36; i++) { const m = (lo + hi) / 2; if (tUpper(Math.exp(m)) > q) lo = m; else hi = m; }
    return Math.sign(z) * Math.exp((lo + hi) / 2);
  }
  // regularised lower incomplete gamma P(a, x) (series or continued fraction), and the chi-square value at a given CDF level
  function gammp(a, x, gln) {
    if (x <= 0) return 0;
    if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 600; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 3e-15) break; } return sum * Math.exp(-x + a * Math.log(x) - gln); }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 600; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-15) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  function chi2At(nu, U, gln) { const a = nu / 2; gln = gln === undefined ? lgamma(a) : gln; let lo = -46, hi = 8; for (let i = 0; i < 38; i++) { const m = (lo + hi) / 2; if (gammp(a, Math.exp(m), gln) < U) lo = m; else hi = m; } return 2 * Math.exp((lo + hi) / 2); }
  function crossover() { // where the t density overtakes the normal of the same scale, x > 1
    const f = x => LC - (NU + 1) / 2 * Math.log1p(x * x / NU) - (LOGPHI0 - x * x / 2);
    let a = 1, b = 30; for (let i = 0; i < 48; i++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; } return (a + b) / 2;
  }
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // under reduced motion the one still picture is always the same one
  const rng = RM.matches ? mulberry32(20261224) : Math.random;
  let spare = null;
  function gauss() { if (spare !== null) { const s = spare; spare = null; return s; } let u = 0; while (u === 0) u = rng(); const v = rng(), m = Math.sqrt(-2 * Math.log(u)); spare = m * Math.sin(2 * Math.PI * v); return m * Math.cos(2 * Math.PI * v); }
  const unif = () => { const u = 1 - rng(); return u >= 1 ? 1 - 1e-12 : u; };

  const NU_LO = Math.log(2), NU_HI = Math.log(50), nuOf = f => Math.exp(NU_LO + f * (NU_HI - NU_LO));
  const nuNum = nu => nu < 9.95 ? nu.toFixed(1) : String(Math.round(nu));
  const Z50 = 0.6744897501960817, Z90 = 1.6448536269514722;

  /* --- the synthetic world ---
     Sized like Phantom's own forecasts of cross-sectional relative returns: a daily scale near 1.65% (it varies from one
     series and month to the next), the scale growing as sqrt(h), tails near nu = 2, and a small, mostly negative location
     that grows as sqrt(h) too. A run of 30-day forecasts, each Student-t(location m*sqrt(h), scale sig*sqrt(h), nu) at every
     horizon h: one distribution per horizon. The future is drawn from exactly that: a Gaussian walk B with daily steps
     times one multiplier s = sqrt(nu / chi2_nu) for the 30 days, so X_h - m*sqrt(h) = sig*s*B_h is Student-t with scale
     sig*sqrt(h) at every h. The multiplier keeps its chi-square level U, so a change of nu re-draws it consistently.
     The history is the last four forecasts' futures: mostly ordinary months, now and then a wild one. */
  const DAYS = 30, HIST = 4, HD = HIST * DAYS, LS0 = Math.log(0.0165);
  function episode(prev) {
    const ls = prev ? LS0 + 0.5 * (Math.log(prev.sig) - LS0) + 0.2 * gauss() : LS0 + 0.23 * gauss();
    const ep = { sig: Math.min(0.04, Math.max(0.008, Math.exp(ls))), m: -0.0024 + 0.0015 * gauss(), U: unif(), s: 1, B: new Float64Array(DAYS + 1), X: new Float64Array(DAYS + 1), ins: new Uint8Array(DAYS + 1) };
    for (let h = 1; h <= DAYS; h++) ep.B[h] = ep.B[h - 1] + gauss();
    realise(ep); return ep;
  }
  const loc = (ep, h) => ep.m * Math.sqrt(h);
  function realise(ep) { ep.s = Math.sqrt(NU / chi2At(NU, ep.U)); for (let h = 1; h <= DAYS; h++) ep.X[h] = loc(ep, h) + ep.sig * ep.s * ep.B[h]; }
  // a realised day is inside when it falls within the 90% band drawn for that day
  const isIn = (ep, h) => Math.abs(ep.X[h] - loc(ep, h)) <= Q90 * ep.sig * Math.sqrt(h);
  // history values relative to today, day -120 .. 0
  function histValues(hs, out) {
    let base = 0; out[HD] = 0;
    for (let j = hs.length - 1; j >= 0; j--) { const ep = hs[j]; base -= ep.X[DAYS]; const k0 = HD - DAYS * (hs.length - j);
      out[k0] = base; for (let h = 1; h <= DAYS; h++) out[k0 + h] = base + ep.X[h]; }
  }

  /* --- the counter: like Phantom, coverage is counted across a cross-section. 362 synthetic series run alongside the
     one drawn (it is series 0), each with its own forecast from the same process; the window is the last two complete
     forecasts and the current one so far. A series is inside on day h when |s * B_h / sqrt(h)| <= the t quantile,
     which is the band test above with its location and scale taken out. --- */
  const NS = 362;
  function cycleFor(ep) {
    const c = { U: new Float64Array(NS), Z: new Float32Array(NS * DAYS), cnt: new Int32Array(DAYS + 1) };
    c.U[0] = ep.U; for (let h = 1; h <= DAYS; h++) c.Z[h - 1] = ep.B[h] / Math.sqrt(h);
    for (let i = 1; i < NS; i++) { c.U[i] = unif(); let b = 0; for (let h = 1; h <= DAYS; h++) { b += gauss(); c.Z[i * DAYS + h - 1] = b / Math.sqrt(h); } }
    countCycle(c); return c;
  }
  function countCycle(c) {
    c.cnt.fill(0); const gln = lgamma(NU / 2);
    for (let i = 0; i < NS; i++) { const lim = Q90 / Math.sqrt(NU / chi2At(NU, c.U[i], gln)), o = i * DAYS;
      for (let h = 1; h <= DAYS; h++) if (Math.abs(c.Z[o + h - 1]) <= lim) c.cnt[h]++; }
  }

  let nuCur = 2.1, nuT = 2.1, Q50 = 0, Q90 = 0, XC = 2;
  let hist = [], cur = null, nxt = null, cycles = [], cyc = null, recountAt = 0;
  const HV = new Float64Array(HD + 1), HVn = new Float64Array(HD + 1);
  let phase = "walk", ph = 0, dCur = 0, done = 0;
  function recount() { for (let h = 1; h <= done; h++) cur.ins[h] = isIn(cur, h) ? 1 : 2; }
  const STEP = 0.11, HOLD = 0.8, SLIDE = 0.95, GROW = 0.5;   // seconds: per realised day, rest at day 30, the slide, the new fan unrolling
  let hT = 10, hD = 10;
  setNu(nuCur); Q50 = tQuant(Z50); Q90 = tQuant(Z90); XC = crossover();
  (function makeWorld() {
    let p = null; for (let i = 0; i < HIST; i++) { p = episode(p); hist.push(p); } cur = episode(p); histValues(hist, HV);
    cycles = [cycleFor(hist[HIST - 2]), cycleFor(hist[HIST - 1])]; cyc = cycleFor(cur);
  })();

  /* --- layout --- */
  let W = 0, H = 0, g = null, layoutKey = "", yLo = -0.3, yHi = 0.3, yLoT = -0.3, yHiT = 0.3, ppu = 1;
  let last = 0, raf = 0, visible = true, lastRead = 0, shownTxt = "", shownPar = "";
  const xOf = d => d <= 0 ? g.xt + d * g.pxH : g.xt + d * g.pxF;
  const yOf = v => g.base - (v - yLo) * ppu;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function layout() {
    const hr = hero.getBoundingClientRect(), sr = space.getBoundingClientRect();
    if (!hr.width || sr.height < 140) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const key = [hr.width, hr.height, dpr * 100, sr.left - hr.left, sr.top - hr.top, sr.width, sr.height].map(Math.round).join();
    if (key === layoutKey) return;
    const first = !g; layoutKey = key;
    W = hr.width; H = hr.height;
    cvP.width = Math.round(W * dpr); cvP.height = Math.round(H * dpr);
    cP.setTransform(dpr, 0, 0, dpr, 0, 0);
    const left = sr.left - hr.left, top = sr.top - hr.top, w = sr.width, h = sr.height, wide = w >= 560;
    const lab = wide ? 46 : 36, Wd = Math.round(w * (wide ? 0.2 : 0.19)), gap = wide ? 24 : 12;
    g = { wide, x0: left + 2, xd: left + w - lab, top: top + 40, base: top + h - 50, Wd };
    const rest = g.xd - Wd - gap - g.x0, fh = wide ? 0.47 : 0.54;
    g.xt = g.x0 + rest * (1 - fh); g.x30 = g.x0 + rest;
    g.pxH = (g.xt - g.x0) / HD; g.pxF = (g.x30 - g.xt) / DAYS;
    g.A = Wd * 0.92 / 0.3989;   // px per unit of standardised density: the normal's peak fills 92% of the panel
    if (first) { retarget(); yLo = yLoT; yHi = yHiT; }
    ppu = (g.base - g.top) / (yHi - yLo);
    if (RM.matches) renderStatic(); else paint();
  }

  // the fan stays near the middle; the history gets at most 45% of the fan's height of extra room on each side and may
  // leave the plot past that (it fades out there); a wild realised month may push the range a little further
  function rangeFor(Hv, ep, extra) {
    const s30 = Math.sqrt(DAYS), m30 = loc(ep, DAYS), fLo = Math.min(0, m30 - Q90 * ep.sig * s30), fHi = Math.max(0, m30 + Q90 * ep.sig * s30);
    const fs = fHi - fLo, bLo = fLo - 0.06 * fs, bHi = fHi + 0.06 * fs;
    const s = Float64Array.from(Hv).sort();
    let lo = Math.max(Math.min(s[2], bLo), bLo - 0.45 * fs), hi = Math.min(Math.max(s[s.length - 3], bHi), bHi + 0.45 * fs);
    if (extra) { lo = Math.min(lo, Math.max(extra[0] - 0.05 * fs, fLo - 0.6 * fs)); hi = Math.max(hi, Math.min(extra[1] + 0.05 * fs, fHi + 0.6 * fs)); }
    return [lo, hi];
  }
  function retarget() {
    let r;
    if (phase === "slide" && nxt) { histValues([...hist.slice(1), cur], HVn); r = rangeFor(HVn, nxt); }
    else { let lo = 0, hi = 0; for (let h = 1; h <= done; h++) { lo = Math.min(lo, cur.X[h]); hi = Math.max(hi, cur.X[h]); } r = rangeFor(HV, cur, [lo, hi]); }
    yLoT = r[0]; yHiT = r[1];
  }
  // a change of nu re-tails the whole world: the forecast, the past, the realised days; the counter's other series follow once nu settles
  function retail() {
    setNu(nuCur); Q50 = tQuant(Z50); Q90 = tQuant(Z90); XC = crossover();
    for (const ep of hist) realise(ep); realise(cur); if (nxt) realise(nxt);
    histValues(hist, HV);
    recount(); retarget();
    recountAt = performance.now() + 220;
  }
  function recountCycles() { recountAt = 0; for (const c of cycles) countCycle(c); countCycle(cyc); readout(true); }

  /* --- the simulation clock --- */
  const easeIO = k => k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
  function advance(dt) {
    ph += dt;
    if (phase === "walk") {
      dCur = Math.min(DAYS, dCur + dt / STEP);
      while (done < Math.floor(dCur + 1e-9)) {
        done++; cur.ins[done] = isIn(cur, done) ? 1 : 2;
        if (cur.X[done] < yLoT || cur.X[done] > yHiT) retarget();
      }
      if (dCur >= DAYS) { phase = "hold"; ph = 0; }
    } else if (phase === "hold") {
      if (ph >= HOLD) { nxt = episode(cur); phase = "slide"; ph = 0; retarget(); }
    } else if (phase === "slide") {
      if (ph >= SLIDE) {
        hist.shift(); hist.push(cur); cur = nxt; nxt = null; histValues(hist, HV);
        cycles.push(cyc); if (cycles.length > 2) cycles.shift(); cyc = cycleFor(cur);   // the window rolls by one forecast
        phase = "grow"; ph = 0; dCur = 0; done = 0; retarget();
      }
    } else if (phase === "grow") {
      if (ph >= GROW) { phase = "walk"; ph = 0; }
    }
  }
  // what is on screen now: slide progress, fan opacity and reach, and the distribution the density shows
  function view() {
    const s = phase === "slide" ? easeIO(Math.min(1, ph / SLIDE)) : 0;
    const fanA = phase === "slide" ? Math.max(0, 1 - s * 2.4) : 1;
    const reach = phase === "grow" ? DAYS * (1 - Math.pow(1 - Math.min(1, ph / GROW), 3)) : DAYS;
    const sig = nxt ? cur.sig + (nxt.sig - cur.sig) * s : cur.sig, m = nxt ? cur.m + (nxt.m - cur.m) * s : cur.m;
    return { s, fanA, reach, sig, mu: m * Math.sqrt(hD), sd: sig * Math.sqrt(hD) };
  }

  /* --- drawing --- */
  const FM = '"IBM Plex Mono", ui-monospace, monospace';
  function label(txt, x, y, color, align, base) {   // text with a dark halo, so lines never cut through it
    cP.save();
    cP.textAlign = align || "left"; cP.textBaseline = base || "alphabetic";
    cP.lineWidth = 3.5; cP.strokeStyle = "rgba(10,14,24,0.92)"; cP.lineJoin = "round"; cP.strokeText(txt, x, y);
    cP.fillStyle = color; cP.fillText(txt, x, y);
    cP.restore();
  }
  function drawGlow() {
    const rg = cP.createRadialGradient(g.xd, yOf(0), 0, g.xd, yOf(0), g.Wd * 2.2);
    rg.addColorStop(0, "rgba(255,170,90,0.08)"); rg.addColorStop(1, "rgba(255,170,90,0)");
    cP.fillStyle = rg; cP.fillRect(g.xd - g.Wd * 2.3, g.top - 30, g.Wd * 2.5, g.base - g.top + 60);
  }
  function drawFan(ep, reach, a) {
    const K = 44, U9 = [], L9 = [], U5 = [], L5 = [];
    for (let k = 0; k <= K; k++) {
      const h = reach * Math.pow(k / K, 1.5), x = xOf(h), mu = loc(ep, h), sd = ep.sig * Math.sqrt(h);
      U9.push(x, yOf(mu + Q90 * sd)); L9.push(x, yOf(mu - Q90 * sd)); U5.push(x, yOf(mu + Q50 * sd)); L5.push(x, yOf(mu - Q50 * sd));
    }
    const band = (U, L) => { cP.beginPath(); cP.moveTo(U[0], U[1]); for (let i = 2; i < U.length; i += 2) cP.lineTo(U[i], U[i + 1]); for (let i = L.length - 2; i >= 0; i -= 2) cP.lineTo(L[i], L[i + 1]); cP.closePath(); };
    const edge = Ed => { cP.beginPath(); cP.moveTo(Ed[0], Ed[1]); for (let i = 2; i < Ed.length; i += 2) cP.lineTo(Ed[i], Ed[i + 1]); cP.stroke(); };
    cP.fillStyle = `rgba(237,232,222,${0.05 * a})`; band(U9, L9); cP.fill();
    cP.fillStyle = `rgba(237,232,222,${0.065 * a})`; band(U5, L5); cP.fill();
    cP.lineWidth = 1;
    cP.strokeStyle = `rgba(237,232,222,${0.32 * a})`; cP.setLineDash([2, 4]); edge(U9); edge(L9); cP.setLineDash([]);
    cP.strokeStyle = `rgba(237,232,222,${0.34 * a})`; edge(U5); edge(L5);
    // one distribution per horizon: the 30 medians
    cP.fillStyle = `rgba(237,232,222,${0.5 * a})`;
    for (let h = 1; h <= Math.floor(reach + 1e-6); h++) { cP.beginPath(); cP.arc(xOf(h), yOf(loc(ep, h)), 1.05, 0, Math.PI * 2); cP.fill(); }
    if (reach > DAYS - 0.5 && a > 0.05 && xOf(DAYS) - xOf(hD) > 46) {   // the band labels give way to the slice's label
      cP.font = `400 10.5px ${FM}`; cP.globalAlpha = a;
      const s30 = ep.sig * Math.sqrt(DAYS), y9 = yOf(loc(ep, DAYS) + Q90 * s30), y5 = yOf(loc(ep, DAYS) + Q50 * s30);
      label("90%", g.x30 - 4, Math.max(g.top - 4, y9 - 6), "#98a2b6", "right");
      if (y5 - y9 > 16) label("50%", g.x30 - 4, y5 - 6, "#98a2b6", "right");
      cP.globalAlpha = 1;
    }
  }
  function drawSlice(ep, a) {
    const x = Math.round(xOf(hD)) + 0.5, mu = loc(ep, hD), sd = ep.sig * Math.sqrt(hD);
    const y95 = yOf(mu + Q90 * sd), y05 = yOf(mu - Q90 * sd), y75 = yOf(mu + Q50 * sd), y25 = yOf(mu - Q50 * sd);
    cP.globalAlpha = a;
    // guides: the slice's 90% interval, carried across to the same interval on the density
    cP.strokeStyle = "rgba(255,180,94,0.22)"; cP.lineWidth = 1; cP.setLineDash([1, 4]);
    cP.beginPath(); cP.moveTo(x + 4, Math.round(y95) + 0.5); cP.lineTo(g.xd, Math.round(y95) + 0.5); cP.moveTo(x + 4, Math.round(y05) + 0.5); cP.lineTo(g.xd, Math.round(y05) + 0.5); cP.stroke();
    cP.setLineDash([]);
    cP.strokeStyle = "rgba(255,180,94,0.9)"; cP.lineWidth = 1;
    cP.beginPath(); cP.moveTo(x, y95); cP.lineTo(x, y05); cP.moveTo(x - 3.5, Math.round(y95) + 0.5); cP.lineTo(x + 3.5, Math.round(y95) + 0.5); cP.moveTo(x - 3.5, Math.round(y05) + 0.5); cP.lineTo(x + 3.5, Math.round(y05) + 0.5); cP.stroke();
    cP.lineWidth = 3; cP.beginPath(); cP.moveTo(x, y75); cP.lineTo(x, y25); cP.stroke(); cP.lineWidth = 1;
    cP.font = `500 11px ${FM}`;
    label("day " + Math.round(hT), x, Math.max(g.top - 14, y95 - 9), "#ffb45e", "center");
    cP.globalAlpha = 1;
  }
  // the density at the chosen day, sideways: the exact pdf, drawn as stripes as long as the pdf at their height
  function drawDensity(v) {
    const mu = v.mu, sd = v.sd, A = g.A, xd = g.xd, sdPx = sd * ppu;
    const tOfY = y => (yLo + (g.base - y) / ppu - mu) / sd;
    const pitch = clamp(sdPx * 0.3, 3, 5), bar = pitch - (pitch >= 4 ? 1.6 : 1.1);
    const warm = new Path2D(), hot = new Path2D(), tipW = new Path2D(), tipH = new Path2D();
    for (let y = g.top + pitch / 2; y < g.base; y += pitch) {
      const t = tOfY(y), L = A * tpdf(t); if (L < 0.6) continue;
      const tail = Math.abs(t) > XC, P = tail ? hot : warm, Tp = tail ? tipH : tipW;
      P.rect(xd - L, y - bar / 2, L, bar); Tp.rect(xd - L, y - bar / 2, 1.5, bar);
    }
    let gr = cP.createLinearGradient(xd - A * 0.4, 0, xd, 0);
    gr.addColorStop(0, "rgba(255,190,110,0.85)"); gr.addColorStop(1, "rgba(255,168,88,0.08)");
    cP.fillStyle = gr; cP.fill(warm);
    gr = cP.createLinearGradient(xd - A * 0.12, 0, xd, 0);
    gr.addColorStop(0, "rgba(255,138,104,0.95)"); gr.addColorStop(1, "rgba(255,120,92,0.25)");
    cP.fillStyle = gr; cP.fill(hot);
    cP.fillStyle = "rgba(255,236,206,0.6)"; cP.fill(tipW);
    cP.fillStyle = "rgba(255,196,176,0.8)"; cP.fill(tipH);
    // the curve itself, and the normal of the same scale, thin, for comparison
    cP.beginPath();
    for (let y = g.top, i = 0; y <= g.base + 0.01; y += 1.5, i++) { const x = xd - A * tpdf(tOfY(y)); i ? cP.lineTo(x, y) : cP.moveTo(x, y); }
    cP.strokeStyle = "rgba(255,214,160,0.9)"; cP.lineWidth = 1.3; cP.stroke();
    cP.beginPath();
    for (let y = g.top, i = 0; y <= g.base + 0.01; y += 1.5, i++) { const x = xd - A * phi(tOfY(y)); i ? cP.lineTo(x, y) : cP.moveTo(x, y); }
    cP.strokeStyle = "rgba(147,195,255,0.85)"; cP.lineWidth = 1; cP.stroke();
    // the 90% interval on the density's axis
    const y95 = yOf(mu + Q90 * sd), y05 = yOf(mu - Q90 * sd);
    cP.strokeStyle = "rgba(255,180,94,0.9)"; cP.lineWidth = 1;
    cP.beginPath(); cP.moveTo(xd - 5, Math.round(y95) + 0.5); cP.lineTo(xd + 5, Math.round(y95) + 0.5); cP.moveTo(xd - 5, Math.round(y05) + 0.5); cP.lineTo(xd + 5, Math.round(y05) + 0.5); cP.stroke();
    // labels, when there is room for them (and not where the realised marker's label sits)
    cP.font = `500 11px ${FM}`;
    const ry = realY(v), clear = y => ry === null || Math.abs(y - ry) > 15;
    const yn = yOf(mu - 1.5 * sd) + 4;
    if (sdPx * 1.6 > 12 && clear(yn - 4)) label("normal", xd - A * phi(1.5) - 8, yn, "#a9cdff", "right");
    if (XC < 9 && sdPx * XC > 26) {
      const yc = yOf(mu + XC * sd), xL = xd - A * 0.16;
      cP.strokeStyle = "rgba(255,127,97,0.6)"; cP.setLineDash([2, 3]);
      cP.beginPath(); for (const sgn of [-1, 1]) { const y = Math.round(yOf(mu + sgn * XC * sd)) + 0.5; cP.moveTo(xL, y); cP.lineTo(xd, y); } cP.stroke(); cP.setLineDash([]);
      if (clear(yc)) label("tails", xL - 5, yc + 4, "#ff9478", "right");
    }
  }
  // the height at which this forecast's realised day at the chosen horizon is marked, or null when it is not shown
  function realY(v) {
    const hh = Math.round(hD);
    if (v.s > 0.98 || done < hh || Math.abs(hD - hh) >= 0.25) return null;
    return yOf(cur.X[hh] - cur.X[DAYS] * v.s);
  }

  function drawSeries(v) {
    const s = v.s, shD = DAYS * s, shV = cur.X[DAYS] * s;
    // the past: 120 days, faded in at the left edge
    const gr = cP.createLinearGradient(g.x0, 0, g.x0 + 70, 0);
    gr.addColorStop(0, "rgba(237,232,222,0)"); gr.addColorStop(1, "rgba(237,232,222,0.6)");
    cP.beginPath();
    for (let k = 0; k <= HD; k++) { const x = xOf(k - HD - shD), y = yOf(HV[k] - shV); k ? cP.lineTo(x, y) : cP.moveTo(x, y); }
    cP.strokeStyle = gr; cP.lineWidth = 1.2; cP.lineJoin = "round"; cP.stroke();
    // where the past leaves the plot, it fades out (only over the past: nothing else is drawn there yet)
    cP.save(); cP.globalCompositeOperation = "destination-out";
    const t0 = g.top - 30, b0 = g.base + 4, xw = g.xt - 3 - g.x0 + 4;
    let fg = cP.createLinearGradient(0, t0, 0, g.top + 10); fg.addColorStop(0, "rgba(0,0,0,1)"); fg.addColorStop(1, "rgba(0,0,0,0)");
    cP.fillStyle = fg; cP.fillRect(g.x0 - 4, t0, xw, g.top + 10 - t0);
    fg = cP.createLinearGradient(0, g.base - 16, 0, b0); fg.addColorStop(0, "rgba(0,0,0,0)"); fg.addColorStop(1, "rgba(0,0,0,1)");
    cP.fillStyle = fg; cP.fillRect(g.x0 - 4, g.base - 16, xw, b0 - g.base + 16);
    cP.restore();
    // the future as it arrives: straight day-to-day segments, ending at the walking head
    const n = Math.floor(dCur + 1e-9);
    if (dCur <= 0) return;
    cP.beginPath(); cP.moveTo(xOf(-shD), yOf(-shV));
    for (let h = 1; h <= n; h++) cP.lineTo(xOf(h - shD), yOf(cur.X[h] - shV));
    let hx = xOf(n - shD), hy = yOf((n ? cur.X[n] : 0) - shV);
    if (n < DAYS) { const f = dCur - n, x2 = xOf(n + 1 - shD), y2 = yOf(cur.X[n + 1] - shV); hx += (x2 - hx) * f; hy += (y2 - hy) * f; cP.lineTo(hx, hy); }
    cP.strokeStyle = `rgba(255,246,232,${0.96 - 0.36 * s})`; cP.lineWidth = 1.6; cP.stroke();
    const a = 1 - s; if (a <= 0.02) return;
    // each realised day: inside the 90% band, or a miss
    for (let h = 1; h <= Math.min(done, DAYS); h++) {
      const x = xOf(h - shD), y = yOf(cur.X[h] - shV);
      if (cur.ins[h] === 2) {
        cP.fillStyle = `rgba(255,127,97,${a})`; cP.beginPath(); cP.arc(x, y, 2.5, 0, Math.PI * 2); cP.fill();
        cP.strokeStyle = `rgba(255,127,97,${0.55 * a})`; cP.lineWidth = 1; cP.beginPath(); cP.arc(x, y, 5, 0, Math.PI * 2); cP.stroke();
      } else { cP.fillStyle = `rgba(255,246,232,${0.85 * a})`; cP.beginPath(); cP.arc(x, y, 1.6, 0, Math.PI * 2); cP.fill(); }
    }
    if (phase === "walk") {
      const og = cP.createRadialGradient(hx, hy, 0, hx, hy, 16);
      og.addColorStop(0, "rgba(255,236,206,0.6)"); og.addColorStop(1, "rgba(255,236,206,0)");
      cP.fillStyle = og; cP.fillRect(hx - 16, hy - 16, 32, 32);
      cP.fillStyle = "#fff6e8"; cP.beginPath(); cP.arc(hx, hy, 2.4, 0, Math.PI * 2); cP.fill();
    }
    // where this forecast's realised day landed on the density at the chosen day
    const hh = Math.round(hD);
    if (done >= hh && Math.abs(hD - hh) < 0.25) {
      const y = Math.round(yOf(cur.X[hh] - shV)) + 0.5, miss = cur.ins[hh] === 2, col = miss ? "#ff7f61" : "#fff6e8";
      const t = (cur.X[hh] - loc(cur, hh)) / (cur.sig * Math.sqrt(hh)), xe = g.xd - g.A * tpdf(t) - 10;
      cP.globalAlpha = a; cP.strokeStyle = col; cP.lineWidth = 1.5;
      cP.beginPath(); cP.moveTo(xe, y); cP.lineTo(g.xd + 4, y); cP.stroke();
      cP.fillStyle = col; cP.beginPath(); cP.arc(xe, y, 2.6, 0, Math.PI * 2); cP.fill();
      cP.font = `500 10.5px ${FM}`; if (xe - 8 > g.x30 + 4) label("realised", xe - 7, y + 3.5, col, "right");
      cP.globalAlpha = 1;
    }
  }
  function drawToday() {
    const x = Math.round(g.xt) + 0.5;
    cP.strokeStyle = "rgba(152,162,182,0.28)"; cP.lineWidth = 1; cP.setLineDash([2, 4]);
    cP.beginPath(); cP.moveTo(x, g.top - 10); cP.lineTo(x, g.base + 16); cP.stroke(); cP.setLineDash([]);
  }
  function niceStep(span) { const raw = span / 4.2, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; }
  function drawAxes() {
    cP.lineWidth = 1; cP.strokeStyle = "rgba(152,162,182,0.42)";
    cP.font = `400 10.5px ${FM}`;
    // days: compressed on the past side (one tick every 5 days), one tick a day on the forecast side
    const ya = Math.round(g.base + 16) + 0.5;
    cP.beginPath(); cP.moveTo(g.x0, ya); cP.lineTo(g.x30, ya); cP.stroke();
    cP.beginPath();
    for (let d = -HD; d <= DAYS; d += d < 0 ? 5 : 1) { const x = Math.round(xOf(d)) + 0.5, L = d === 0 ? 9 : (d < 0 ? d % 30 === 0 : d % 10 === 0) ? 5 : 2.5; cP.moveTo(x, ya); cP.lineTo(x, ya + L); }
    cP.stroke();
    const room = 30 * g.pxH >= 40;
    for (let d = -HD; d < 0; d += 30) if (d === -HD || room) label("−" + (-d), d === -HD ? g.x0 : xOf(d), ya + 9, "#8f99ae", d === -HD ? "left" : "center", "top");
    label("today", g.xt, ya + 11, "#c6cad4", "center", "top");
    for (let d = 10; d <= DAYS; d += 10) label("+" + d + (d === DAYS ? " days" : ""), xOf(d) + (d === DAYS ? 13 : 0), ya + 9, "#8f99ae", "center", "top");
    const hx = Math.round(xOf(hD)) + 0.5;
    cP.strokeStyle = "#ffb45e"; cP.lineWidth = 1.5; cP.beginPath(); cP.moveTo(hx, ya - 3); cP.lineTo(hx, ya + 6); cP.stroke(); cP.lineWidth = 1;
    // relative return, on the density's axis
    cP.strokeStyle = "rgba(152,162,182,0.34)";
    cP.beginPath(); cP.moveTo(Math.round(g.xd) + 0.5, g.top - 8); cP.lineTo(Math.round(g.xd) + 0.5, g.base + 4); cP.stroke();
    const st = niceStep(yHi - yLo);
    for (let v = Math.ceil(yLo / st) * st; v <= yHi; v += st) {
      const y = Math.round(yOf(v)) + 0.5; if (y < g.top - 4 || y > g.base + 2) continue;
      const pc = Math.round(v * 100), txt = pc === 0 ? "0" : (pc > 0 ? "+" : "−") + Math.abs(pc) + "%";
      cP.strokeStyle = "rgba(152,162,182,0.42)"; cP.beginPath(); cP.moveTo(g.xd, y); cP.lineTo(g.xd + 4, y); cP.stroke();
      label(txt, g.xd + 7, y, pc === 0 ? "#c6cad4" : "#8f99ae", "left", "middle");
    }
    label("a synthetic series", g.x0, g.top - 20, "#8f99ae", "left", "alphabetic");
  }
  function drawOrigin() {
    const y = yOf(0);
    const og = cP.createRadialGradient(g.xt, y, 0, g.xt, y, 26);
    og.addColorStop(0, "rgba(255,200,140,0.3)"); og.addColorStop(1, "rgba(255,200,140,0)");
    cP.fillStyle = og; cP.fillRect(g.xt - 30, y - 30, 60, 60);
    cP.fillStyle = "#fff1dc"; cP.beginPath(); cP.arc(g.xt, y, 2.3, 0, Math.PI * 2); cP.fill();
  }

  function paint(v) {
    v = v || view();
    ppu = (g.base - g.top) / (yHi - yLo);
    cP.clearRect(0, 0, W, H);
    cP.save(); cP.beginPath(); cP.rect(g.x0, g.top - 30, g.xd + 1 - g.x0, g.base - g.top + 34); cP.clip();
    drawGlow();
    if (v.fanA > 0.01) drawFan(cur, v.reach, v.fanA);
    drawToday();
    if (v.fanA > 0.01 && v.reach >= hD - 0.01) drawSlice(cur, phase === "grow" ? Math.min(1, (v.reach - hD) / 3 + 0.2) : v.fanA);
    drawDensity(v);
    drawSeries(v);
    cP.restore();
    drawAxes();
    drawOrigin();
    params(v);
  }

  // the forecast's three numbers at the chosen day
  const pct = x => (x < 0 ? "−" : "+") + Math.abs(x * 100).toFixed(2) + "%";
  function params(v) {
    const h = Math.round(hT), txt = [pct(v.mu), (v.sd * 100).toFixed(2) + "%", "scale, " + (v.sig * 100).toFixed(2) + "% × √" + h, nuNum(nuCur)].join("|");
    if (txt === shownPar) return; shownPar = txt;
    const p = txt.split("|"); pMu.textContent = p[0]; pSig.textContent = p[1]; pSigN.textContent = p[2]; pNu.textContent = p[3];
  }
  function readout(force) {
    const now = performance.now(); if (!force && now - lastRead < 90) return; lastRead = now;
    let k = 0; for (const c of cycles) for (let h = 1; h <= DAYS; h++) k += c.cnt[h];
    for (let h = 1; h <= done; h++) k += cyc.cnt[h];
    const n = NS * (DAYS * cycles.length + done), txt = (100 * k / n).toFixed(1) + "%|" + n.toLocaleString("en-GB");
    if (txt === shownTxt) return; shownTxt = txt;
    const p = txt.split("|"); covV.textContent = p[0]; covN.textContent = p[1];
  }

  /* --- the frame --- */
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const now = ts / 1000, dt = last ? Math.min(0.05, now - last) : 1 / 60; last = now;
    step(dt);
  }
  function step(dt) {
    // controls: the horizon eases; nu eases and re-tails the world
    hD += (hT - hD) * (1 - Math.exp(-dt / 0.07)); if (Math.abs(hT - hD) < 0.002) hD = hT;
    if (Math.abs(Math.log(nuT / nuCur)) > 0.002) { nuCur *= Math.pow(nuT / nuCur, 1 - Math.exp(-dt / 0.1)); retail(); }
    else if (nuCur !== nuT) { nuCur = nuT; retail(); }
    if (recountAt && performance.now() > recountAt) recountCycles();
    advance(dt);
    const ky = 1 - Math.exp(-dt / 0.35); yLo += (yLoT - yLo) * ky; yHi += (yHiT - yHi) * ky;
    paint(); readout(false);
  }

  // reduced motion: one still frame, a whole forecast and its realised 30 days, redrawn when a control moves
  function renderStatic() {
    if (!g) return;
    if (nuCur !== nuT) { nuCur = nuT; retail(); }
    if (recountAt) recountCycles();
    hD = hT; phase = "hold"; ph = 0; nxt = null; dCur = DAYS; done = DAYS;
    recount(); retarget(); yLo = yLoT; yHi = yHiT; ppu = (g.base - g.top) / (yHi - yLo);
    paint(); readout(true);
  }

  // the animation runs only while the hero is on screen and the tab is visible
  function running() { return !!g && visible && !document.hidden && !RM.matches; }
  function start() { if (!raf && running()) { last = 0; raf = requestAnimationFrame(frame); } }
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  function sync() { if (running()) start(); else { stop(); if (RM.matches && g) renderStatic(); } }

  // controls
  function setH(h) {
    h = clamp(Math.round(h), 1, DAYS); if (h === hT) return;
    hT = h; hzV.textContent = h; hzIn.setAttribute("aria-valuetext", h === 1 ? "1 day ahead" : h + " days ahead");
    if (document.activeElement !== hzIn) hzIn.value = h;
    if (RM.matches) renderStatic();
  }
  function hFromPoint(e) {
    if (!g) return null;
    const hr = hero.getBoundingClientRect(), x = e.clientX - hr.left, y = e.clientY - hr.top;
    if (x < g.xt - 8 || x > g.x30 + 16 || y < g.top - 30 || y > g.base + 30) return null;
    return (x - g.xt) / g.pxF;
  }
  hero.addEventListener("pointermove", e => {
    const h = hFromPoint(e);
    hero.style.cursor = h !== null && e.pointerType !== "touch" ? "col-resize" : "";
    if (h !== null && (e.pointerType === "mouse" || e.pointerType === "pen" || e.buttons)) setH(h);
  });
  hero.addEventListener("pointerdown", e => { if (e.target.closest("a, input, button, label")) return; const h = hFromPoint(e); if (h !== null) setH(h); });
  hzIn.addEventListener("input", () => setH(+hzIn.value));
  nuIn.addEventListener("input", () => {
    nuT = nuOf(nuIn.value / 1000); const s = nuNum(nuT);
    nuV.textContent = s; nuIn.setAttribute("aria-valuetext", "nu = " + s);
    if (RM.matches) renderStatic();
  });
  hzIn.setAttribute("aria-valuetext", "10 days ahead"); nuIn.setAttribute("aria-valuetext", "nu = 2.1");

  new IntersectionObserver(es => { visible = es[0].isIntersecting; sync(); }, { rootMargin: "40px" }).observe(hero);
  document.addEventListener("visibilitychange", sync);
  if (RM.addEventListener) RM.addEventListener("change", () => {
    if (!g) return;
    if (!RM.matches) { phase = "slide"; ph = SLIDE; nxt = episode(cur); } else stop();
    sync();
  });
  let rt = 0; const relayout = () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(layout); };
  if ("ResizeObserver" in window) new ResizeObserver(relayout).observe(hero); else addEventListener("resize", relayout);
  layout(); sync(); readout(true);
  // the canvas labels are set in IBM Plex Mono: draw again once it has loaded
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layoutKey = ""; layout(); });
})();
