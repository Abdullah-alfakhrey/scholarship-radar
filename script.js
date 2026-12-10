(function () {
  "use strict";

  const core = window.ScholarshipCore;
  const DATA_URL = "data/scholarships.json";
  const DEFAULTS = { q: "", level: "all", status: "all", dest: "all", sort: "deadline", full: false, iraq: false };
  const STATUS_FILTERS = [
    { value: "all", label: "All" },
    { value: "open", label: "Open now" },
    { value: "upcoming", label: "Opening soon" },
    { value: "rolling", label: "Rolling" },
    { value: "unknown", label: "Check dates" },
    { value: "closed", label: "Closed" },
  ];
  const STATUS_WORDS = {
    open: "Open",
    upcoming: "Opening soon",
    rolling: "Rolling",
    closed: "Closed",
    unknown: "Check dates",
  };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const URGENT_DAYS = 14;

  // Query words that should match more than their literal spelling.
  const SYNONYMS = {
    uk: ["united kingdom", "uk"],
    britain: ["united kingdom"],
    england: ["united kingdom", "england"],
    us: ["united states", "usa"],
    usa: ["united states", "usa"],
    america: ["united states", "america"],
    uae: ["united arab emirates", "uae", "abu dhabi", "dubai"],
    emirates: ["united arab emirates"],
    turkey: ["turkiye", "turkey"],
    korea: ["korea"],
    holland: ["netherlands"],
    dutch: ["netherlands"],
    gulf: ["saudi arabia", "qatar", "united arab emirates", "kuwait", "oman", "bahrain"],
    "middle-east": ["middle east"],
    eu: ["europe"],
    ai: ["artificial intelligence", "machine learning", " ai "],
    ml: ["machine learning"],
    cs: ["computer science", "computing"],
    stem: ["science", "engineering", "technology", "mathematics"],
    climate: ["climate", "sustainab", "environment"],
    sustainability: ["sustainab", "climate", "environment"],
    architecture: ["architecture", "design", "built environment", "any subject"],
  };
  // Degree words filter on the programme's level, not on any mention of a degree.
  const LEVEL_WORDS = {
    phd: ["phd", "doctoral", "doctorate", "dphil", "doctor"],
    masters: ["master", "masters", "msc", "ma", "mba", "llm"],
  };
  const STOPWORDS = new Set([
    "scholarship",
    "scholarships",
    "fully",
    "funded",
    "full",
    "funding",
    "for",
    "in",
    "the",
    "and",
    "of",
    "a",
    "to",
    "programme",
    "program",
    "degree",
  ]);

  const ICONS = {
    tuition: '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c3.3 2 8.7 2 12 0v-5"/>',
    stipend: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="M2.5 10h19"/><path d="M16 15h2"/>',
    travel: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    housing: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9.5 21v-6h5v6"/>',
    insurance: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    pin: '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
  };
  const DIRECTORY_TONES = ["tone-open", "tone-rolling", "tone-upcoming", "tone-urgent"];

  const els = {};
  let state = { ...DEFAULTS };
  let items = [];
  let itemsById = new Map();
  let meta = {};
  const now = new Date();

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    [
      "search",
      "search-form",
      "suggestions",
      "level-filter",
      "status-filter",
      "destination-filter",
      "sort-filter",
      "full-filter",
      "iraq-filter",
      "results-title",
      "clear-filters",
      "grid",
      "empty",
      "empty-reset",
      "notice",
      "stats",
      "updated-at",
      "directory-list",
      "theme-toggle",
      "hero-lede",
      "detail",
      "detail-content",
    ].forEach((id) => {
      els[toCamel(id)] = document.getElementById(id);
    });

    state = readStateFromUrl();
    bindEvents();
    renderSkeleton();
    loadData();
  }

  // ── Data ────────────────────────────────────────────────────────────────

  async function loadData() {
    try {
      const response = await fetch(DATA_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      meta = payload.meta || {};
      items = (payload.items || []).map(prepareItem);
      itemsById = new Map(items.map((item) => [item.id, item]));
      renderMeta();
      renderDirectories(payload.directories || []);
      renderDestinations();
      syncControls();
      render();
      openFromHash();
    } catch (error) {
      els.grid.setAttribute("aria-busy", "false");
      els.grid.innerHTML = "";
      els.resultsTitle.textContent = "The scholarship list could not be loaded.";
      els.notice.hidden = false;
      els.notice.textContent = `Please refresh the page in a moment. (${error.message})`;
    }
  }

  function prepareItem(item) {
    let timeline = core.resolveTimeline(item, now);
    if (timeline.status === "unknown" && ["open", "closed", "rolling"].includes(item.statusHint)) {
      timeline = { ...timeline, status: item.statusHint };
    }

    const level = String(item.degreeLevel || "");
    const coverage = Array.isArray(item.coverage) ? item.coverage : [];
    const haystack = normalize(
      [
        item.title,
        item.institution,
        item.country,
        item.region,
        item.location,
        item.fields,
        level,
        item.summary,
        item.eligibility,
        item.benefits,
        coverage.map((key) => core.COVERAGE_LABELS[key]).join(" "),
        item.iraqEligible ? "iraq iraqi" : "",
      ]
        .filter(Boolean)
        .join(" ")
    );
    // "Iraq is not eligible" should not match a search for Iraq.
    const searchable = item.iraqEligible === false ? haystack.replace(/iraq\w*/g, "") : haystack;

    return {
      ...item,
      timeline,
      status: timeline.status,
      coverage,
      isMasters: /master/i.test(level),
      isPhd: /phd/i.test(level),
      haystack: ` ${searchable} `,
      checkedAt: item.verifiedAt || (item.lastSeenAt || "").slice(0, 10),
    };
  }

  // ── Filtering ───────────────────────────────────────────────────────────

  function normalize(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[’']/g, "")
      .toLowerCase();
  }

  function queryGroups(query) {
    return normalize(query)
      .replace(/middle east/g, "middle-east")
      .split(/[^a-z0-9-]+/)
      .filter((token) => token && !STOPWORDS.has(token))
      .map((token) => {
        if (LEVEL_WORDS.phd.includes(token)) return { level: "phd" };
        if (LEVEL_WORDS.masters.includes(token)) return { level: "masters" };
        return SYNONYMS[token] || [token.replace(/-/g, " ")];
      });
  }

  function matchesQuery(item, groups) {
    return groups.every((group) => {
      if (group.level === "phd") return item.isPhd;
      if (group.level === "masters") return item.isMasters;
      return group.some((alternative) => {
        const word = alternative.trim();
        if (word.length <= 3) {
          return new RegExp(`(^|[^a-z0-9])${escapeRegExp(word)}([^a-z0-9]|$)`).test(item.haystack);
        }
        return item.haystack.includes(alternative);
      });
    });
  }

  function matchesFilters(item, groups, ignore) {
    if (state.level === "masters" && !item.isMasters) return false;
    if (state.level === "phd" && !item.isPhd) return false;
    if (ignore !== "status" && state.status !== "all" && item.status !== state.status) return false;
    if (state.full && item.funding !== "full") return false;
    if (state.iraq && item.iraqEligible !== true) return false;
    if (state.dest !== "all") {
      const [kind, value] = splitDestination(state.dest);
      if (kind === "r" && item.region !== value) return false;
      if (kind === "c" && item.country !== value) return false;
    }
    return groups.length === 0 || matchesQuery(item, groups);
  }

  function splitDestination(value) {
    const index = value.indexOf(":");
    return [value.slice(0, index), value.slice(index + 1)];
  }

  function sortItems(list) {
    const sorted = [...list];
    if (state.sort === "az") {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (state.sort === "recent") {
      sorted.sort((a, b) => (b.checkedAt || "").localeCompare(a.checkedAt || "") || a.title.localeCompare(b.title));
    } else {
      sorted.sort(compareByDeadline);
    }
    return sorted;
  }

  function compareByDeadline(a, b) {
    const priority = (core.STATUS_PRIORITY[a.status] ?? 9) - (core.STATUS_PRIORITY[b.status] ?? 9);
    if (priority) return priority;
    const left = a.status === "upcoming" ? a.timeline.opensIso || a.timeline.deadlineIso : a.timeline.deadlineIso;
    const right = b.status === "upcoming" ? b.timeline.opensIso || b.timeline.deadlineIso : b.timeline.deadlineIso;
    if ((left || "") !== (right || "")) {
      if (!left) return 1;
      if (!right) return -1;
      return a.status === "closed" ? right.localeCompare(left) : left.localeCompare(right);
    }
    if (a.verified !== b.verified) return a.verified ? -1 : 1;
    return a.title.localeCompare(b.title);
  }

  // ── Cards ───────────────────────────────────────────────────────────────

  function toneFor(item) {
    const t = item.timeline;
    if (item.status === "open" && typeof t.daysLeft === "number" && t.deadlineIso && t.daysLeft <= URGENT_DAYS) {
      return "urgent";
    }
    return item.status;
  }

  function bandFor(item) {
    const t = item.timeline;
    const date = core.parseIsoDate(t.deadlineIso || "");
    const opens = core.parseIsoDate(t.opensIso || "");

    if (item.status === "open" && date) {
      const days = t.daysLeft;
      if (days === 0) return { label: "Closes", value: "Today", word: true };
      return {
        label: t.estimated ? "Closes in about" : "Closes in",
        value: String(days),
        unit: days === 1 ? "day" : "days",
      };
    }
    if (item.status === "open") return { label: "Applications", value: "Open now", word: true };
    if (item.status === "upcoming") {
      const when = opens || date;
      return {
        label: opens ? (t.estimated ? "Expected to open" : "Opens") : "Closes",
        value: when ? (t.estimated ? `${MONTHS[when.getUTCMonth()]} ${when.getUTCFullYear()}` : shortDate(when)) : "Soon",
        word: true,
      };
    }
    if (item.status === "rolling") return { label: "Rolling", value: "Apply any time", word: true };
    if (item.status === "closed") {
      return { label: "Closed", value: date ? shortDate(date) : "This round", word: true };
    }
    return { label: "Dates", value: "Vary by course", word: true };
  }

  function footFor(item) {
    const t = item.timeline;
    if (item.deadlineLabel && !t.rolledOver) return item.deadlineLabel;
    if (item.status === "rolling") return "Open all year";
    if (t.deadlineIso && item.status !== "upcoming") {
      return `${item.status === "closed" ? "Closed" : "Deadline"} ${core.formatDay(t.deadlineIso)}${t.estimated ? " (est.)" : ""}`;
    }
    if (item.status === "upcoming" && t.deadlineIso) {
      return `Deadline ~${core.formatDay(t.deadlineIso, { monthOnly: t.estimated })}`;
    }
    return "See the official page for dates";
  }

  function icon(name, size) {
    return `<svg width="${size || 16}" height="${size || 16}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  }

  function renderCard(item) {
    const tone = toneFor(item);
    const band = bandFor(item);
    const place = item.country || item.location || "";
    const pills = [
      item.degreeLevel ? `<span class="pill">${escapeHtml(item.degreeLevel)}</span>` : "",
      item.funding === "full" ? '<span class="pill is-full">Full funding</span>' : "",
      item.funding === "partial" ? '<span class="pill">Partial funding</span>' : "",
      item.iraqEligible === true ? '<span class="pill is-iraq">Iraq eligible</span>' : "",
      item.verified ? "" : '<span class="pill is-auto">Auto-detected</span>',
    ].join("");
    const covers = item.coverage.length
      ? `<ul class="covers" aria-label="Covers">${item.coverage
          .map((key) => `<li>${icon(key, 15)}${escapeHtml(core.COVERAGE_LABELS[key])}</li>`)
          .join("")}</ul>`
      : "";

    return `
      <li class="card tone-${tone}" id="card-${escapeAttr(item.id)}">
        <div class="band${item.timeline.estimated ? " is-estimated" : ""}">
          <div class="count">
            <span class="count-label">${escapeHtml(band.label)}</span>
            <span class="count-value${band.word ? " is-word" : ""}">${escapeHtml(band.value)}${
              band.unit ? `<small>${band.unit}</small>` : ""
            }</span>
          </div>
          <span class="band-badge">${item.timeline.estimated ? "Estimated" : STATUS_WORDS[item.status]}</span>
        </div>
        <div class="card-body">
          <h3 class="card-title"><button type="button" class="card-link" data-id="${escapeAttr(item.id)}" aria-haspopup="dialog">${escapeHtml(item.title)}</button></h3>
          <p class="card-inst">${escapeHtml(item.institution)}</p>
          ${place ? `<p class="card-place">${icon("pin")}${escapeHtml(place)}</p>` : ""}
          <div class="pills">${pills}</div>
          ${covers}
        </div>
        <div class="card-foot">
          <span class="when">${icon("calendar", 15)}${escapeHtml(footFor(item))}</span>
          <span class="card-more">Details ${icon("arrow", 15)}</span>
        </div>
      </li>`;
  }

  // ── Detail sheet ────────────────────────────────────────────────────────

  function renderDetail(item) {
    const t = item.timeline;
    const tone = toneFor(item);
    const steps = dedupe([...(item.criteria || []), ...(item.requirements || [])]).slice(0, 6);
    const rows = [];

    if (item.deadlineLabel && !t.rolledOver) {
      rows.push(["Deadline", item.deadlineLabel]);
    } else if (t.deadlineIso && item.status !== "rolling") {
      rows.push([
        item.status === "closed" ? "Closed" : "Deadline",
        `${core.formatDay(t.deadlineIso)}${t.estimated ? " (estimated)" : ""}`,
      ]);
    } else {
      rows.push(["Deadline", core.describeTimeline(t).headline]);
    }
    if (t.opensIso && item.status === "upcoming") {
      rows.push(["Opens", `${core.formatDay(t.opensIso, { monthOnly: t.estimated })}${t.estimated ? " (estimated)" : ""}`]);
    }
    if (item.status === "open" && t.deadlineIso && typeof t.daysLeft === "number") {
      rows.push(["Time left", t.daysLeft === 0 ? "Closes today" : `${t.daysLeft} day${t.daysLeft === 1 ? "" : "s"}`]);
    }
    if (item.degreeLevel) rows.push(["Level", item.degreeLevel]);
    rows.push(["Where", item.location || item.country || "See official page"]);
    if (item.fields) rows.push(["Fields", item.fields]);
    if (item.coverage.length) rows.push(["Covers", item.coverage.map((key) => core.COVERAGE_LABELS[key]).join(", ")]);

    const note = item.deadlineNote || (t.rolledOver ? "Dates are estimated from the previous round." : "");
    const provenance = item.verified
      ? `<p class="provenance is-verified">${icon("check")}<span>Checked against the official page${
          item.verifiedAt ? ` on ${core.formatDay(item.verifiedAt)}` : ""
        }</span></p>`
      : `<p class="provenance">${icon("info")}<span>Found automatically${
          item.sourceName ? ` via ${escapeHtml(item.sourceName)}` : ""
        }${item.lastSeenAt ? ` on ${core.formatDay(item.lastSeenAt.slice(0, 10))}` : ""}. Check the details on the official page.</span></p>`;

    return `
      <div class="sheet-head tone-${tone}${t.estimated ? " is-estimated" : ""}">
        <span class="sheet-status">${escapeHtml(STATUS_WORDS[item.status])}${t.estimated ? " · estimated dates" : ""}</span>
        <h2 id="detail-title">${escapeHtml(item.title)}</h2>
        <p>${escapeHtml([item.institution, item.country].filter(Boolean).join(" · "))}</p>
        <button type="button" class="sheet-close" data-close aria-label="Close">${icon("close", 18)}</button>
      </div>
      <div class="sheet-body tone-${tone}">
        <div class="facts">
          ${item.summary ? `<p class="summary-text">${escapeHtml(item.summary)}</p>` : ""}
          ${fact("What it covers", item.benefits)}
          ${fact("Who can apply", item.eligibility)}
          ${
            steps.length
              ? `<div class="fact"><h3>Good to know</h3><ul>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ul></div>`
              : ""
          }
        </div>
        <aside class="side" aria-label="Key dates and links">
          <dl class="keyfacts">${rows
            .map(([key, value]) => `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`)
            .join("")}</dl>
          ${note ? `<p class="deadline-note">${escapeHtml(note)}</p>` : ""}
          <div class="actions">
            <a class="button primary" href="${escapeAttr(item.applyUrl || item.url)}" target="_blank" rel="noopener">How to apply ↗</a>
            ${
              item.url && item.url !== item.applyUrl
                ? `<a class="button" href="${escapeAttr(item.url)}" target="_blank" rel="noopener">Official page ↗</a>`
                : ""
            }
          </div>
          ${provenance}
        </aside>
      </div>`;
  }

  function fact(title, text) {
    if (!text) return "";
    return `<div class="fact"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p></div>`;
  }

  let lastTrigger = null;

  function openDetail(id, trigger) {
    const item = itemsById.get(id);
    if (!item) return;
    lastTrigger = trigger || null;
    els.detailContent.innerHTML = renderDetail(item);
    if (!els.detail.open) {
      if (typeof els.detail.showModal === "function") els.detail.showModal();
      else els.detail.setAttribute("open", "");
    }
    els.detail.scrollTop = 0;
    if (window.location.hash !== `#${id}`) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`);
    }
  }

  function closeDetail() {
    if (els.detail.open) {
      if (typeof els.detail.close === "function") els.detail.close();
      else els.detail.removeAttribute("open");
    }
  }

  function onDetailClosed() {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    if (lastTrigger && document.body.contains(lastTrigger)) lastTrigger.focus();
  }

  function openFromHash() {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id && itemsById.has(id)) openDetail(id);
  }

  // ── Rendering ───────────────────────────────────────────────────────────

  function render() {
    const groups = queryGroups(state.q);
    const visible = sortItems(items.filter((item) => matchesFilters(item, groups)));
    const statusPool = items.filter((item) => matchesFilters(item, groups, "status"));

    renderStatusChips(statusPool);

    els.resultsTitle.innerHTML =
      visible.length === items.length
        ? `${items.length} scholarships`
        : `${visible.length} <span>of ${items.length} scholarships</span>`;
    els.clearFilters.hidden = !isFiltered();
    els.empty.hidden = visible.length > 0;
    els.grid.setAttribute("aria-busy", "false");
    els.grid.innerHTML = visible.map(renderCard).join("");

    writeStateToUrl();
  }

  function renderSkeleton() {
    els.grid.innerHTML = Array.from({ length: 6 }, () => '<li class="skeleton" aria-hidden="true"></li>').join("");
  }

  function renderStatusChips(pool) {
    const counts = pool.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
    counts.all = pool.length;

    els.statusFilter.innerHTML = STATUS_FILTERS.filter(
      (filter) => filter.value === "all" || counts[filter.value] || state.status === filter.value
    )
      .map(
        (filter) => `
          <button type="button" class="chip tone-${filter.value}" role="radio" data-value="${filter.value}" data-status="${filter.value}"
            aria-checked="${state.status === filter.value}" tabindex="${state.status === filter.value ? 0 : -1}">
            ${filter.value === "all" ? "" : '<span class="dot" aria-hidden="true"></span>'}
            ${filter.label}
            <span class="chip-count">${counts[filter.value] || 0}</span>
          </button>`
      )
      .join("");
  }

  function renderMeta() {
    const counts = items.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
    const verified = items.filter((item) => item.verified).length;
    const urgent = items.filter((item) => toneFor(item) === "urgent").length;
    const stats = [
      [counts.open || 0, "Open now", "tone-open"],
      [urgent, "Closing in 2 weeks", "tone-urgent"],
      [counts.upcoming || 0, "Opening soon", "tone-upcoming"],
      [verified, "Checked by hand", "tone-rolling"],
    ];

    els.stats.innerHTML = stats
      .map(([value, label, tone]) => `<li class="${tone}"><strong>${value}</strong><span>${label}</span></li>`)
      .join("");

    if (meta.verifiedSourceCount) {
      els.heroLede.textContent = `${verified} programmes checked by hand against their official pages, plus new finds from a crawler that reads ${meta.verifiedSourceCount} official sources twice a day.`;
    }

    if (meta.generatedAt) {
      const generated = new Date(meta.generatedAt);
      const hours = Math.max(0, (now - generated) / 36e5);
      els.updatedAt.hidden = false;
      els.updatedAt.textContent = `Updated ${relativeTime(hours)}`;
      els.updatedAt.title = generated.toLocaleString();
      els.updatedAt.classList.toggle("is-stale", hours > 36);
    }

    if (meta.notice) {
      els.notice.hidden = false;
      els.notice.textContent = meta.notice;
    }
  }

  function renderDestinations() {
    const byRegion = new Map();
    items.forEach((item) => {
      if (!item.region) return;
      if (!byRegion.has(item.region)) byRegion.set(item.region, new Map());
      if (item.country && !/^Multiple/.test(item.country)) {
        const countries = byRegion.get(item.region);
        countries.set(item.country, (countries.get(item.country) || 0) + 1);
      }
    });

    const regionCount = (region) => items.filter((item) => item.region === region).length;
    const options = ['<option value="all">All destinations</option>'];

    core.REGIONS.filter((region) => byRegion.has(region)).forEach((region) => {
      const countries = [...byRegion.get(region).entries()].sort((a, b) => a[0].localeCompare(b[0]));
      const regionLabel = region === "Worldwide" ? "Several countries" : `All of ${region}`;
      options.push(`<optgroup label="${escapeAttr(region)}">`);
      if (countries.length !== 1 || region === "Worldwide" || regionCount(region) !== countries[0][1]) {
        options.push(`<option value="r:${escapeAttr(region)}">${escapeHtml(regionLabel)} (${regionCount(region)})</option>`);
      }
      countries.forEach(([country, count]) => {
        options.push(`<option value="c:${escapeAttr(country)}">${escapeHtml(country)} (${count})</option>`);
      });
      options.push("</optgroup>");
    });

    els.destinationFilter.innerHTML = options.join("");
    if (![...els.destinationFilter.options].some((option) => option.value === state.dest)) {
      state.dest = "all";
    }
  }

  function renderDirectories(directories) {
    els.directoryList.innerHTML = directories
      .map(
        (directory, index) => `
          <li>
            <a href="${escapeAttr(directory.url)}" target="_blank" rel="noopener">
              <span class="dir-icon ${DIRECTORY_TONES[index % DIRECTORY_TONES.length]}" aria-hidden="true">${escapeHtml(
                directory.title.replace(/[^A-Za-z]/g, "").slice(0, 1)
              )}</span>
              <span><strong>${escapeHtml(directory.title)}</strong><span>${escapeHtml(directory.description || "")}</span></span>
            </a>
          </li>`
      )
      .join("");
    document.getElementById("directories").hidden = directories.length === 0;
  }

  // ── Events and state ────────────────────────────────────────────────────

  function bindEvents() {
    let searchTimer;
    els.search.addEventListener("input", () => {
      state.q = els.search.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 120);
    });
    els.searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      update({ q: els.search.value });
      document.getElementById("results").scrollIntoView({ behavior: "smooth" });
    });
    els.search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        els.search.value = "";
        update({ q: "" });
      }
    });

    els.suggestions.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-query]");
      if (!button) return;
      els.search.value = button.dataset.query;
      update({ q: button.dataset.query });
      document.getElementById("results").scrollIntoView({ behavior: "smooth" });
    });

    els.levelFilter.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-value]");
      if (button) update({ level: button.dataset.value });
    });

    els.statusFilter.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-value]");
      if (button) update({ status: button.dataset.value });
    });

    [els.levelFilter, els.statusFilter].forEach((group) => {
      group.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        const buttons = [...group.querySelectorAll("button")];
        const index = buttons.indexOf(document.activeElement);
        if (index < 0) return;
        event.preventDefault();
        const next = buttons[(index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length];
        next.click();
        const refreshed = group.querySelector(`button[data-value="${next.dataset.value}"]`);
        if (refreshed) refreshed.focus();
      });
    });

    els.destinationFilter.addEventListener("change", () => update({ dest: els.destinationFilter.value }));
    els.sortFilter.addEventListener("change", () => update({ sort: els.sortFilter.value }));
    els.fullFilter.addEventListener("change", () => update({ full: els.fullFilter.checked }));
    els.iraqFilter.addEventListener("change", () => update({ iraq: els.iraqFilter.checked }));
    els.clearFilters.addEventListener("click", resetFilters);
    els.emptyReset.addEventListener("click", resetFilters);

    els.grid.addEventListener("click", (event) => {
      const card = event.target.closest(".card");
      if (!card) return;
      const button = card.querySelector(".card-link");
      openDetail(button.dataset.id, button);
    });

    els.detail.addEventListener("click", (event) => {
      if (event.target === els.detail || event.target.closest("[data-close]")) closeDetail();
    });
    els.detail.addEventListener("close", onDetailClosed);
    window.addEventListener("hashchange", openFromHash);

    document.addEventListener("keydown", (event) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || els.detail.open) return;
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      event.preventDefault();
      els.search.focus();
    });

    els.themeToggle.addEventListener("click", () => {
      const current =
        document.documentElement.dataset.theme ||
        (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("sr-theme", next);
      } catch (error) {
        /* private mode */
      }
    });
  }

  function update(patch) {
    state = { ...state, ...patch };
    syncControls();
    render();
  }

  function resetFilters() {
    state = { ...DEFAULTS, sort: state.sort };
    els.search.value = "";
    syncControls();
    render();
  }

  function isFiltered() {
    return ["q", "level", "status", "dest", "full", "iraq"].some((key) => state[key] !== DEFAULTS[key]);
  }

  function syncControls() {
    if (els.search.value !== state.q) els.search.value = state.q;
    els.levelFilter.querySelectorAll("button").forEach((button) => {
      button.setAttribute("aria-checked", String(button.dataset.value === state.level));
      button.tabIndex = button.dataset.value === state.level ? 0 : -1;
    });
    if (els.destinationFilter.options.length) els.destinationFilter.value = state.dest;
    els.sortFilter.value = state.sort;
    els.fullFilter.checked = state.full;
    els.iraqFilter.checked = state.iraq;
  }

  function readStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const next = { ...DEFAULTS };
    if (params.has("q")) next.q = params.get("q");
    if (["masters", "phd"].includes(params.get("level"))) next.level = params.get("level");
    if (STATUS_FILTERS.some((filter) => filter.value === params.get("status"))) next.status = params.get("status");
    if (/^[rc]:/.test(params.get("dest") || "")) next.dest = params.get("dest");
    if (["az", "recent"].includes(params.get("sort"))) next.sort = params.get("sort");
    next.full = params.get("full") === "1";
    next.iraq = params.get("iraq") === "1";
    return next;
  }

  function writeStateToUrl() {
    const params = new URLSearchParams();
    if (state.q) params.set("q", state.q);
    if (state.level !== "all") params.set("level", state.level);
    if (state.status !== "all") params.set("status", state.status);
    if (state.dest !== "all") params.set("dest", state.dest);
    if (state.sort !== "deadline") params.set("sort", state.sort);
    if (state.full) params.set("full", "1");
    if (state.iraq) params.set("iraq", "1");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  function shortDate(date) {
    return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  }

  function relativeTime(hours) {
    if (hours < 1) return "just now";
    if (hours < 24) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"} ago`;
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }

  function dedupe(values) {
    const seen = new Set();
    return values.filter((value) => {
      const key = normalize(value);
      if (!value || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function toCamel(id) {
    return id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(value) {
    const text = String(value == null ? "" : value);
    if (/^\s*javascript:/i.test(text)) return "#";
    return escapeHtml(text);
  }
})();
