import { PROJECTS, WINNERS } from "./content.js"
import { bootPlates } from "./plates.js"

const root = document.documentElement
const archiveTitle = document.title
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const hoverQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
const prefersStill = () => motionQuery.matches;

const pad2 = (n) => String(n).padStart(2, "0");
let visibleProjects = PROJECTS;

function bindAwards() {
  const slides = $$("[data-slide]");
  const buttons = $$("[data-award]");
  let current = 0;
  function select(index) {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      slide.hidden = current !== i;
      buttons[i].setAttribute("aria-pressed", String(i === current));
    });
  }
  buttons.forEach((button, i) => {
    button.addEventListener("click", () => select(i));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowRight", "ArrowLeft"].includes(event.key)) return;
      event.preventDefault();
      select(i + (event.key === "ArrowRight" ? 1 : -1));
      buttons[current].focus();
    });
  });
  $$("[data-shift]").forEach(button => {
    button.addEventListener("click", () => select(current + Number(button.dataset.shift)));
  });
}

function bindArchive() {
  const grid = $(".project-grid");
  const demos = $("#project-demos");
  const filters = $$("[data-filter]");
  const search = $("#project-search");
  const empty = $("#no-projects");
  const normalize = text => text.toLowerCase().replace(/[^a-z0-9+#]/g, "");
  const entries = PROJECTS.map(p => ({
    project: p,
    card: document.getElementById(p.slug),
    demo: $(`[data-demo="${p.slug}"]`),
    index: normalize([p.name, p.slug, p.summary, p.competition, p.track, p.award?.place, p.award?.event, p.demo, ...p.stack].join(" ")),
  }));
  let filter = "all";
  let demosReady = false;

  function update() {
    const terms = search.value.trim().split(/\s+/).map(normalize);
    const interactive = filter === "demo";
    grid.hidden = interactive;
    demos.hidden = !interactive;
    filters.forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.filter === filter)));
    visibleProjects = [];
    for (const { project, card, demo, index } of entries) {
      const matches = (filter === "all" || project[filter]) && terms.every(term => index.includes(term));
      card.hidden = !matches;
      if (demo) demo.hidden = !matches;
      if (matches) visibleProjects.push(project);
    }
    const count = visibleProjects.length;
    $("#results").textContent = count + (count === 1 ? " project" : " projects");
    empty.hidden = count > 0;
    if (interactive) {
      if (!demosReady) {
        bootPlates();
        bootReveals();
        demosReady = true;
      }
      fitNames();
    }
  }
  filters.forEach(btn => btn.addEventListener("click", () => {
    filter = btn.dataset.filter;
    update();
  }));
  search.addEventListener("input", update);
  $("button", empty).addEventListener("click", () => {
    filter = "all";
    search.value = "";
    update();
    search.focus();
  });
  update();
}

function formatRupiah(value) {
  return value >= 1e6 ? `Rp ${(value / 1e6).toFixed(1)}M` : `Rp ${Math.round(value / 1e3)}K`;
}
const LABS = {
  disease: {
    label: "Disease",
    options: [["dbd", "Dengue"], ["ispa", "Respiratory"], ["lepto", "Leptospirosis"]],
    keys: [["zones", "Districts flagged"], ["top", "Highest risk"], ["lead", "Lead time"], ["action", "Suggested action"]],
    data: {
      dbd: { zones: "3 alert, 4 watch", top: "Tembalang, 86/100", lead: "2–4 weeks", action: "Focused fogging within 200 m" },
      ispa: { zones: "2 alert, 6 watch", top: "Pedurungan, 79/100", lead: "1–2 weeks", action: "2,000 masks and closer watch" },
      lepto: { zones: "2 alert, 3 watch", top: "Genuk, 82/100", lead: "2–3 weeks", action: "Prophylaxis and flood sanitation" },
    },
    note: "A sample forecast from the officer console.",
    accent: "#0b4a57",
  },
  harvest: {
    label: "Crop",
    options: [["padi", "Rice"], ["jagung", "Corn"], ["cabai", "Bird's eye chili"]],
    keys: [["yield", "Predicted yield"], ["days", "Days to harvest"], ["ndvi", "Vegetation index"], ["balance", "Regional balance"]],
    data: {
      padi: { yield: "5.84 t/ha", days: "108 days", ndvi: "0.74 NDVI", balance: "Surplus, +18.2%" },
      jagung: { yield: "6.42 t/ha", days: "96 days", ndvi: "0.69 NDVI", balance: "Surplus, +11.5%" },
      cabai: { yield: "8.15 t/ha", days: "82 days", ndvi: "0.61 NDVI", balance: "Watch: rain anomaly" },
    },
    note: "A sample forecast for DI Yogyakarta.",
    accent: "#1f5132",
  },
};

const COUNCIL_CLAIMS = {
  believer: [
    ["Fact", "f", "Ships as one dependency-free SKILL.md that works in Claude Code, Codex CLI, Gemini CLI and more than 45 other clients."],
    ["Mandate", "a", "Name the specific world where this wins. No cheerleading, no unquantified upside."],
  ],
  skeptic: [
    ["Fact", "f", "Four personas on the same model share the same training and the same blind spots."],
    ["Speculation", "s", "Without strict isolation between rounds, people may mistake four times the tokens for independent checking."],
  ],
  investor: [
    ["Fact", "f", "About four times the context: roughly $0.40 to $2.00 and two to six minutes per decision, against a 20-second single answer."],
    ["Assumption", "a", "Worth it for high-stakes calls that are hard to undo. Overkill for small refactors."],
  ],
  judge: [
    ["Ruling", "f", "Proceed, with conditions: cap confidence at 50% when the council rules on itself, and log every ruling in .council/."],
    ["Falsifier", "a", "Cheapest test: five blind A/B comparisons against single prompts, on real repository decisions."],
  ],
};

const ICONS = {
  github:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.489.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.463-1.11-1.463-.908-.62.069-.608.069-.608 1.003.07 1.53 1.03 1.53 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0 1 12 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.161 22 16.416 22 12c0-5.523-4.477-10-10-10Z"/></svg>',
  live:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
};

const sheet = {
  root: $("#sheet"),
  panel: $(".sheet-panel"),
  body: $("#sheetBody"),
  crumb: $("#sheetCrumb"),
  prev: $("#sheetPrev"),
  next: $("#sheetNext"),
  current: null,
  opener: null,
  fromPage: false,
  closeTimer: 0,
};
const main = $("main");

function section(title, inner) {
  return `<section class="detail-section"><h3>${title}</h3><div>${inner}</div></section>`;
}

function segLab(key) {
  const lab = LABS[key];
  const first = lab.options[0][0];
  return `
    <div class="lab" data-lab="${key}" style="--lab-accent: ${lab.accent}">
      <div class="lab-row">
        <p class="lab-label">${lab.label}</p>
        <div class="seg" role="group" aria-label="${lab.label}">
          ${lab.options.map(([id, label]) => `<button type="button" data-choice="${id}" aria-pressed="${id === first}">${label}</button>`).join("")}
        </div>
      </div>
      <div class="lab-out">
        ${lab.keys.map(([id, label]) => `<div><p class="lab-val" data-out="${id}">${lab.data[first][id]}</p><p class="lab-key">${label}</p></div>`).join("")}
      </div>
      <p class="lab-note">${lab.note}</p>
    </div>`;
}

function solarLab() {
  return `
    <div class="lab" data-lab="solar" style="--lab-accent: #e8930c">
      <div class="lab-row">
        <label class="lab-label" for="labRoof">Roof area</label>
        <p class="lab-readout" data-out="area">245 m²</p>
      </div>
      <input class="lab-range" id="labRoof" type="range" min="60" max="600" step="5" value="245" />
      <div class="lab-out">
        <div><p class="lab-val" data-out="kwp">14.3 kWp</p><p class="lab-key">Capacity</p></div>
        <div><p class="lab-val" data-out="kwh">19,840 kWh</p><p class="lab-key">Energy in the first year</p></div>
        <div><p class="lab-val" data-out="save">Rp 12.1M</p><p class="lab-key">Saved each year</p></div>
        <div><p class="lab-val" data-out="co2">14.1 t</p><p class="lab-key">CO₂ avoided each year</p></div>
      </div>
      <p class="lab-note">Scaled from a real 245 m² roof in Kota Bengkulu. PetaSurya works out every roof on its own.</p>
    </div>`;
}

function councilLab() {
  const roles = [["believer", "Believer"], ["skeptic", "Skeptic"], ["investor", "Investor"], ["judge", "Judge"]];
  return `
    <div class="lab" data-lab="council">
      <div class="lab-row">
        <p class="lab-label">Role</p>
        <div class="seg" role="group" aria-label="Role">
          ${roles.map(([id, label], i) => `<button type="button" data-choice="${id}" aria-pressed="${i === 0}">${label}</button>`).join("")}
        </div>
      </div>
      <div class="lab-claims" data-out="claims">${claimsHtml("believer")}</div>
      <p class="lab-note">From the logged ruling on whether to build agent-council itself.</p>
    </div>`;
}

// "14.3 kWp" becomes a large figure with a small unit; "Rp 12.1M" keeps its prefix small.
// Plain figures count up when they come into view.
function numberHtml(value) {
  const figure = (s) => (/^[\d,.]+[+M]?$/.test(s) ? `<span class="num" data-to="${s}">${s}</span>` : s);
  const [head, ...rest] = value.split(" ");
  const tail = rest.join(" ");
  if (!tail) return figure(value);
  return /\d/.test(head) ? `${figure(head)}<small>${tail}</small>` : `<small>${head}</small>${figure(tail)}`;
}

function countUp(el) {
  const final = el.dataset.to;
  const [, digits, suffix] = final.match(/^([\d,.]+)(.*)$/);
  const target = parseFloat(digits.replace(/,/g, ""));
  const decimals = (digits.split(".")[1] || "").length;
  const grouped = digits.includes(",");
  if (prefersStill() || !target) return;
  const format = (v) =>
    (grouped
      ? v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : v.toFixed(decimals)) + suffix;
  const t0 = performance.now();
  const step = (now) => {
    const t = clamp((now - t0) / 1400, 0, 1);
    el.textContent = t < 1 ? format(target * easeOut(t)) : final;
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = format(0);
  requestAnimationFrame(step);
}

function claimsHtml(role) {
  return COUNCIL_CLAIMS[role]
    .map(([tier, cls, line]) => `<div class="claim"><span class="tier tier-${cls}">${tier}</span><p class="claim-text">${line}</p></div>`)
    .join("");
}

function renderProject(p) {
  const collection = sheet.opener?.closest(".awards") ? WINNERS : visibleProjects;
  const projects = collection.includes(p) ? collection : PROJECTS;
  const i = projects.indexOf(p);
  const prev = projects[(i - 1 + projects.length) % projects.length];
  const next = projects[(i + 1) % projects.length];
  const proof = p.award?.proof;
  const lab = p.lab === "solar" ? solarLab() : p.lab === "council" ? councilLab() : p.lab ? segLab(p.lab) : "";

  sheet.crumb.textContent = p.name;
  $(".sheet-step").hidden = projects.length === 1;
  sheet.prev.href = `#/${prev.slug}`;
  sheet.prev.textContent = `Previous`;
  sheet.prev.setAttribute("aria-label", `Previous project: ${prev.name}`);
  sheet.prev.dataset.step = "";
  sheet.next.href = `#/${next.slug}`;
  sheet.next.setAttribute("aria-label", `Next project: ${next.name}`);
  sheet.next.dataset.step = "";

  sheet.body.innerHTML = `
    <header class="detail-head">
      ${p.icon ? `<img class="detail-icon" src="${p.icon}" alt="" width="60" height="60" />` : ""}
      <h2 class="detail-name" id="sheetTitle" data-rise>${p.name}</h2>
      <p class="detail-summary">${p.summary}</p>
      <dl class="detail-facts">${p.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      ${p.links.length || proof ? `<div class="detail-links">
        ${p.links
          .map((l) => `<a class="link-btn${l.primary ? " link-btn-primary" : ""}" href="${l.href}" target="_blank" rel="noopener" data-magnet>${ICONS[l.kind]}<span>${l.label}</span></a>`)
          .join("")}
        ${proof ? `<a class="link-btn" href="${proof.src}" data-proof="${p.slug}">${proof.label}</a>` : ""}
      </div>` : ""}
    </header>
    <button type="button" class="detail-lead" data-zoom="${p.lead.src}" data-caption="${p.lead.caption}" data-alt="${p.lead.alt}" style="--ratio: ${p.lead.ratio ?? "auto"}" aria-label="Enlarge image: ${p.lead.alt}">
      <img src="${p.lead.src}" alt="${p.lead.alt}" />
    </button>
    ${section("What it is", `<div class="detail-prose">${p.about.map((t) => `<p>${t}</p>`).join("")}</div>`)}
    ${p.numbers ? section("In numbers", `<div class="detail-numbers">${p.numbers.map(([v, l]) => `<div><p class="number-value">${numberHtml(v)}</p><p class="number-label">${l}</p></div>`).join("")}</div>`) : ""}
    ${section("How it works", `<ol class="detail-steps">${p.steps.map(([t, d], n) => `<li><span class="step-n">${pad2(n + 1)}</span><div><p class="step-title">${t}</p><p class="step-text">${d}</p></div></li>`).join("")}</ol>`)}
    ${lab ? section("Try it", lab) : ""}
    ${p.tags ? section("Tags", `<ul class="tag-list">${p.tags.map((t) => `<li>${t}</li>`).join("")}</ul>`) : ""}
    ${p.shots?.length ? section(
      "Screens",
      `<div class="detail-gallery${p.shots.length === 1 ? " is-single" : ""}">${p.shots
        .map(
          (s) => `<figure class="shot"><button type="button" class="shot-frame${s.fit === "contain" ? " is-contain" : ""}" data-zoom="${s.src}" data-caption="${s.caption}" data-alt="${s.alt}" aria-label="Enlarge screenshot: ${s.alt}"><img src="${s.src}" alt="${s.alt}" loading="lazy" /></button><figcaption>${s.caption}</figcaption></figure>`
        )
        .join("")}</div>`
    ) : ""}
    ${section("Built with", `<ul class="stack-list">${p.stack.map((s) => `<li>${s}</li>`).join("")}</ul>`)}
    ${projects.length > 1 ? `<a class="detail-next" href="#/${next.slug}" data-step><small>Next project</small><strong data-rise>${next.name}</strong></a>` : ""}
  `;
  bindLabs();
}

// The sheet's own reveals scroll with its panel, so they get their own observer.
let sheetReveal = null;

function animateSheet() {
  sheetReveal?.disconnect();
  if (prefersStill()) return;
  $$("[data-rise]", sheet.body).forEach((el) => {
    splitRise(el);
    el.classList.add("will-rise");
  });
  $$(".detail-head > :not([data-rise])", sheet.body).forEach((el, n) => {
    el.classList.add("reveal");
    el.style.setProperty("--d", `${0.16 + n * 0.07}s`);
  });
  $$(".detail-lead, .detail-section, .detail-next", sheet.body).forEach((el) => el.classList.add("reveal"));
  sheetReveal = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        sheetReveal.unobserve(entry.target);
        $$(".num", entry.target).forEach(countUp);
      });
    },
    { root: sheet.panel, rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
  );
  $$(".will-rise, .reveal", sheet.body).forEach((el) => sheetReveal.observe(el));
}

function bindLabs() {
  const solar = $('[data-lab="solar"]', sheet.body);
  if (solar) {
    const input = $("input", solar);
    const out = (key) => $(`[data-out="${key}"]`, solar);
    input.addEventListener("input", () => {
      const area = Number(input.value);
      const k = area / 245;
      out("area").textContent = `${area} m²`;
      out("kwp").textContent = `${(14.3 * k).toFixed(1)} kWp`;
      out("kwh").textContent = `${Math.round(19840 * k).toLocaleString("en-US")} kWh`;
      out("save").textContent = formatRupiah(12.1e6 * k);
      out("co2").textContent = `${(14.1 * k).toFixed(1)} t`;
    });
  }
  $$(".lab .seg", sheet.body).forEach((group) => {
    const lab = group.closest(".lab");
    group.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-choice]");
      if (!btn) return;
      $$("[data-choice]", group).forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      const key = lab.dataset.lab;
      if (key === "council") {
        $('[data-out="claims"]', lab).innerHTML = claimsHtml(btn.dataset.choice);
        return;
      }
      const data = LABS[key].data[btn.dataset.choice];
      Object.keys(data).forEach((k) => {
        const el = $(`[data-out="${k}"]`, lab);
        if (el) el.textContent = data[k];
      });
    });
  });
}

function showProject(p) {
  const wasOpen = Boolean(sheet.current);
  sheet.current = p;
  renderProject(p);
  document.title = `${p.name} | Raihan Surya`;
  if (!wasOpen) {
    clearTimeout(sheet.closeTimer);
    if (!sheet.opener) sheet.opener = document.activeElement;
    main.style.transformOrigin = `50% ${Math.round(window.scrollY + window.innerHeight / 2)}px`;
    sheet.root.hidden = false;
    root.classList.add("is-locked");
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.root.classList.add("is-open")));
  }
  animateSheet();
  $$(".detail-name, .detail-next strong", sheet.body).forEach((el) => {
    kernRise(el);
    fitText(el);
  });
  sheet.panel.scrollTop = 0;
  sheet.panel.classList.remove("is-scrolled");
  sheet.panel.focus({ preventScroll: true });
}

function hideSheet() {
  if (!sheet.current) return;
  sheet.current = null;
  sheet.root.classList.remove("is-open");
  root.classList.remove("is-locked");
  document.title = archiveTitle;
  sheet.closeTimer = setTimeout(() => {
    sheet.root.hidden = true;
    sheet.body.innerHTML = "";
  }, prefersStill() ? 0 : 640);
  const opener = sheet.opener;
  sheet.opener = null;
  sheet.fromPage = false;
  if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
}

function requestClose() {
  if (!sheet.current) return;
  if (sheet.fromPage) {
    history.back();
  } else {
    history.replaceState(null, "", location.pathname + location.search);
    hideSheet();
  }
}

function route() {
  if (!zoom.root.hidden) closeZoom();
  const match = location.hash.match(/^#\/([a-z0-9-]+)$/i);
  const project = match ? PROJECTS.find((p) => p.slug === match[1]) : null;
  if (project) showProject(project);
  else hideSheet();
}

function bindSheet() {
  document.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest("[data-proof]");
    if (link) {
      e.preventDefault();
      const proof = PROJECTS.find(p => p.slug === link.dataset.proof).award.proof;
      openZoom(proof.src, proof.caption, proof.alt, link);
      return;
    }
    const open = e.target.closest("[data-open]");
    if (open) {
      sheet.opener = open;
      sheet.fromPage = true;
    }
  });

  sheet.root.addEventListener("click", (e) => {
    if (e.target.closest("[data-sheet-close]")) {
      e.preventDefault();
      requestClose();
      return;
    }
    const step = e.target.closest("[data-step]");
    if (step) {
      e.preventDefault();
      history.replaceState(null, "", step.getAttribute("href"));
      route();
      return;
    }
    const zoomTarget = e.target.closest("[data-zoom]");
    if (zoomTarget) openZoom(zoomTarget.dataset.zoom, zoomTarget.dataset.caption, zoomTarget.dataset.alt, zoomTarget);
  });

  sheet.panel.addEventListener(
    "scroll",
    () => sheet.panel.classList.toggle("is-scrolled", sheet.panel.scrollTop > 220),
    { passive: true }
  );

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!zoom.root.hidden) closeZoom();
      else if (sheet.current) requestClose();
      return;
    }
    if (e.key !== "Tab") return;
    const scope = !zoom.root.hidden ? zoom.root : sheet.current ? sheet.panel : null;
    if (!scope) return;
    const focusable = $$('a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])', scope).filter(
      (el) => el.getClientRects().length > 0
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet.panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  window.addEventListener("hashchange", route);
}

// ==========================================================================
// 8. SCREENSHOT ZOOM
// ==========================================================================
const zoom = { root: $("#zoom"), img: $("#zoomImg"), cap: $("#zoomCap"), close: $(".zoom-close"), opener: null };

function openZoom(src, caption, alt, opener) {
  zoom.opener = opener || document.activeElement;
  zoom.root.classList.remove("is-tall");
  zoom.img.onload = () => zoom.root.classList.toggle("is-tall", zoom.img.naturalHeight / zoom.img.naturalWidth > 1.35);
  zoom.img.alt = alt || "";
  zoom.img.src = src;
  $("#zoomOriginal").href = src;
  zoom.cap.textContent = caption || "";
  zoom.root.setAttribute("aria-label", alt);
  root.classList.add("is-zoomed");
  zoom.root.hidden = false;
  zoom.root.scrollTop = 0;
  zoom.close.focus({ preventScroll: true });
}

function closeZoom() {
  zoom.root.hidden = true;
  root.classList.remove("is-zoomed");
  zoom.img.removeAttribute("src");
  if (zoom.opener && document.contains(zoom.opener)) zoom.opener.focus({ preventScroll: true });
  zoom.opener = null;
}

zoom.root.addEventListener("click", (e) => {
  if (e.target.closest("[data-zoom-close]") || e.target === zoom.root) closeZoom();
});

// ==========================================================================
// 9. BOOT
// ==========================================================================
function setHints() {
  const mode = hoverQuery.matches ? "hover" : "touch";
  $$(".plate-hint").forEach((el) => {
    const text = el.dataset[mode];
    if (text && el.textContent !== text) el.textContent = text;
  });
}

// Names are set large on one line; one that would overflow its column shrinks to fit.
function fitText(el) {
  el.style.removeProperty("font-size");
  const range = document.createRange();
  range.selectNodeContents(el.querySelector(".rise") || el);
  const natural = range.getBoundingClientRect().width;
  const room = el.clientWidth;
  if (room > 0 && natural > room) {
    const size = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = `${Math.floor((size * room) / natural)}px`;
  }
}

function fitNames() {
  $$(".project-name").forEach(fitText);
  if (sheet.current) $$(".detail-name, .detail-next strong", sheet.body).forEach(fitText);
}

// ---- Coming into view ----------------------------------------------------
// A heading is split into letters that rise from the baseline. Screen readers get the
// unsplit text, which also serves to measure the kerning the split loses.
function splitRise(el) {
  if (el.querySelector(".rise")) return;
  const text = el.textContent.trim();
  const label = document.createElement("span");
  label.className = "visually-hidden rise-label";
  label.textContent = text;
  const visual = document.createElement("span");
  visual.className = "rise";
  visual.setAttribute("aria-hidden", "true");
  let i = 0;
  text.split(/\s+/).forEach((word, n) => {
    if (n) visual.append(" ");
    const w = document.createElement("span");
    w.className = "rise-word";
    for (const ch of word) {
      const letter = document.createElement("span");
      letter.className = "rl";
      letter.style.setProperty("--i", i++);
      letter.textContent = ch;
      w.appendChild(letter);
    }
    visual.appendChild(w);
  });
  el.replaceChildren(label, visual);
}

function kernRise(el) {
  const text = el.querySelector(".rise-label")?.firstChild;
  const letters = $$(".rl", el);
  if (!text || !letters.length) return;
  const size = parseFloat(getComputedStyle(el).fontSize);
  const range = document.createRange();
  const left = (k) => {
    range.setStart(text, k);
    range.setEnd(text, k + 1);
    return range.getBoundingClientRect().left;
  };
  const chars = text.data;
  let j = 0;
  for (let k = 0; k < chars.length && j < letters.length; k++) {
    if (/\s/.test(chars[k])) continue;
    const letter = letters[j++];
    letter.style.removeProperty("margin-right");
    if (k + 1 >= chars.length || /\s/.test(chars[k + 1])) continue;
    const kern = left(k + 1) - left(k) - letter.getBoundingClientRect().width;
    if (Math.abs(kern) > 0.25) letter.style.marginRight = `${(kern / size).toFixed(4)}em`;
  }
}

const REVEALS = ".project-line, .project-actions"
function bootReveals() {
  if (prefersStill()) return;
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
  );
  $$("[data-rise]", main).forEach((el) => {
    splitRise(el);
    el.classList.add("will-rise");
    observer.observe(el);
  });
  $$(".plate").forEach((el) => {
    el.classList.add("will-lift");
    observer.observe(el);
  });
  // Siblings arrive one after another.
  $$(REVEALS).forEach((el) => {
    const n = Array.from(el.parentElement.children)
      .filter((c) => c.matches(REVEALS))
      .indexOf(el);
    el.classList.add("reveal");
    el.style.setProperty("--d", `${0.12 + n * 0.08}s`);
    observer.observe(el);
  });
}

// ---- Buttons lean toward the pointer ------------------------------------
function bindMagnets() {
  let active = null;
  const release = () => {
    if (!active) return;
    active.style.removeProperty("--mx");
    active.style.removeProperty("--my");
    active = null;
  };
  document.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse" || prefersStill()) return;
      const el = e.target.closest?.("[data-magnet]") || null;
      if (el !== active) release();
      if (!el) return;
      active = el;
      const r = el.getBoundingClientRect();
      const pull = Number(el.dataset.magnet) || 0.25;
      el.style.setProperty("--mx", `${((e.clientX - r.left - r.width / 2) * pull).toFixed(1)}px`);
      el.style.setProperty("--my", `${((e.clientY - r.top - r.height / 2) * pull).toFixed(1)}px`);
    },
    { passive: true }
  );
  document.documentElement.addEventListener("pointerleave", release);
}


bindAwards()
bindArchive()
bindSheet()
bindMagnets()
setHints()
hoverQuery.addEventListener("change", setHints)
document.fonts.ready.then(() => {
  $$(".will-rise").forEach(kernRise)
  fitNames()
})
window.addEventListener("resize", fitNames)
route()
