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

  const els = {};
  let state = { ...DEFAULTS };
  let items = [];
  let meta = {};
  const openIds = new Set();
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
      "list",
      "empty",
      "empty-reset",
      "notice",
      "pulse",
      "updated-at",
      "directory-list",
      "theme-toggle",
      "hero-lede",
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
      renderMeta();
      renderDirectories(payload.directories || []);
      renderDestinations();
      syncControls();
      render();
    } catch (error) {
      els.list.setAttribute("aria-busy", "false");
      els.list.innerHTML = "";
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
        level.includes("PhD") ? "phd doctoral doctorate" : "",
        level.includes("Master") ? "masters" : "",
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
      titleKey: normalize(item.title),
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
    return groups.every((alternatives) =>
      alternatives.level === "phd"
        ? item.isPhd
        : alternatives.level === "masters"
          ? item.isMasters
          : alternatives.some((alternative) => {
        if (alternative.trim().length <= 3) {
          return new RegExp(`(^|[^a-z0-9])${escapeRegExp(alternative.trim())}([^a-z0-9]|$)`).test(item.haystack);
        }
        return item.haystack.includes(alternative);
      })
    );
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

  // ── Rendering ───────────────────────────────────────────────────────────

  function render() {
    const groups = queryGroups(state.q);
    const visible = sortItems(items.filter((item) => matchesFilters(item, groups)));
    const statusPool = items.filter((item) => matchesFilters(item, groups, "status"));

    renderStatusChips(statusPool);

    const filtered = isFiltered();
    els.resultsTitle.innerHTML =
      visible.length === items.length
        ? `<strong>${items.length}</strong> scholarships`
        : `<strong>${visible.length}</strong> of ${items.length} scholarships`;
    els.clearFilters.hidden = !filtered;
    els.empty.hidden = visible.length > 0;
    els.list.setAttribute("aria-busy", "false");
    els.list.innerHTML = visible.map(renderItem).join("");

    writeStateToUrl();
  }

  function renderSkeleton() {
    els.list.innerHTML = Array.from({ length: 6 }, () => '<li class="skeleton" aria-hidden="true"></li>').join("");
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
          <button type="button" class="chip" role="radio" data-value="${filter.value}" data-status="${filter.value}"
            aria-checked="${state.status === filter.value}">
            ${filter.value === "all" ? "" : '<span class="dot" aria-hidden="true"></span>'}
            ${filter.label}
            <span class="count">${counts[filter.value] || 0}</span>
          </button>`
      )
      .join("");
  }

  function renderItem(item) {
    const t = item.timeline;
    const coverageTag = item.coverage.length
      ? `<span class="tag" title="What the award pays for">${item.coverage
          .map((key) => escapeHtml(core.COVERAGE_LABELS[key]))
          .join(" · ")}</span>`
      : "";
    const fundingTag =
      item.funding === "full"
        ? '<span class="tag is-full">Full funding</span>'
        : item.funding === "partial"
          ? '<span class="tag">Partial funding</span>'
          : "";
    const tags = [
      item.degreeLevel ? `<span class="tag">${escapeHtml(item.degreeLevel)}</span>` : "",
      fundingTag,
      coverageTag,
      item.iraqEligible === true ? '<span class="tag is-iraq">Iraq eligible</span>' : "",
      item.verified ? "" : '<span class="tag is-auto">Auto-detected</span>',
    ].join("");
    const place = [item.institution, item.country || item.location].filter(Boolean);
    const uniquePlace = place.filter((value, index) => place.indexOf(value) === index);

    return `
      <li class="item" id="item-${escapeAttr(item.id)}" data-id="${escapeAttr(item.id)}">
        <details ${openIds.has(item.id) ? "open" : ""}>
          <summary>
            ${renderWhen(item)}
            <div class="item-main">
              <h3 class="item-title">${escapeHtml(item.title)}</h3>
              <p class="item-meta">${uniquePlace.map(escapeHtml).join(" · ")}</p>
              <div class="tags">${tags}</div>
            </div>
            <div class="item-side">
              <span class="status is-${t.status === "unknown" ? "unknown" : item.status}">${STATUS_WORDS[item.status]}</span>
              <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </div>
          </summary>
          ${renderBody(item)}
        </details>
      </li>`;
  }

  function renderWhen(item) {
    const t = item.timeline;
    const est = t.estimated ? "~" : "";

    if (item.status === "open" && t.deadlineIso) {
      const date = core.parseIsoDate(t.deadlineIso);
      const days = t.daysLeft;
      const sub =
        days === 0
          ? "Today"
          : days === 1
            ? "Tomorrow"
            : days < 60
              ? `${days} days<span class="when-left"> left</span>`
              : String(date.getUTCFullYear());
      return whenTile("open", "Closes", `${est}${shortDate(date)}`, sub, days <= 14, false, t.estimated);
    }

    if (item.status === "upcoming") {
      const iso = t.opensIso || t.deadlineIso;
      const date = core.parseIsoDate(iso);
      if (date) {
        return whenTile(
          "upcoming",
          t.opensIso ? "Opens" : "Closes",
          t.estimated ? `~${monthName(date)}` : shortDate(date),
          String(date.getUTCFullYear()),
          false,
          false,
          t.estimated
        );
      }
    }

    if (item.status === "rolling") {
      return whenTile("rolling", "Rolling", "Any time", "", false, true);
    }

    if (item.status === "closed") {
      const date = core.parseIsoDate(t.deadlineIso || t.lastDeadlineIso || "");
      return whenTile("closed", "Closed", date ? shortDate(date) : "—", date ? String(date.getUTCFullYear()) : "");
    }

    if (item.status === "open") {
      return whenTile("open", "Open", "Now", "", false, true);
    }

    return whenTile("unknown", "Dates", "See page", "", false, true);
  }

  function whenTile(status, top, main, sub, urgent, isWord, estimated) {
    return `
      <div class="when is-${status}${estimated ? " is-estimated" : ""}" aria-hidden="true">
        <span class="when-top">${escapeHtml(top)}</span>
        <span class="when-main${isWord ? " is-word" : ""}">${escapeHtml(main)}</span>
        ${sub ? `<span class="when-sub${urgent ? " is-urgent" : ""}">${sub}</span>` : ""}
      </div>`;
  }

  function renderBody(item) {
    const t = item.timeline;
    const description = core.describeTimeline(t);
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
      rows.push(["Deadline", description.headline]);
    }

    if (t.opensIso && item.status === "upcoming") {
      rows.push(["Opens", `${core.formatDay(t.opensIso, { monthOnly: t.estimated })}${t.estimated ? " (estimated)" : ""}`]);
    }
    if (item.status === "open" && typeof t.daysLeft === "number" && t.deadlineIso) {
      rows.push(["Time left", t.daysLeft === 0 ? "Closes today" : `${t.daysLeft} day${t.daysLeft === 1 ? "" : "s"}`]);
    }
    if (item.degreeLevel) rows.push(["Level", item.degreeLevel]);
    rows.push(["Where", item.location || item.country || "See official page"]);
    if (item.fields) rows.push(["Fields", item.fields]);

    const provenance = item.verified
      ? `<p class="provenance is-verified"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Checked against the official page${
          item.verifiedAt ? ` on ${core.formatDay(item.verifiedAt)}` : ""
        }</p>`
      : `<p class="provenance"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>Found automatically${
          item.sourceName ? ` via ${escapeHtml(item.sourceName)}` : ""
        }${item.lastSeenAt ? ` on ${core.formatDay(item.lastSeenAt.slice(0, 10))}` : ""}. Check the details on the official page.</p>`;

    const note = item.deadlineNote || (t.rolledOver ? "Dates are estimated from the previous round." : "");

    return `
      <div class="item-body">
        <div class="facts">
          ${item.summary ? `<p class="summary-text">${escapeHtml(item.summary)}</p>` : ""}
          ${fact("What it covers", item.benefits)}
          ${fact("Who can apply", item.eligibility)}
          ${
            steps.length
              ? `<div class="fact"><h4>Good to know</h4><ul>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ul></div>`
              : ""
          }
        </div>
        <aside class="aside" aria-label="Key dates and links">
          <dl>${rows.map(([key, value]) => `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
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
    return `<div class="fact"><h4>${escapeHtml(title)}</h4><p>${escapeHtml(text)}</p></div>`;
  }

  function renderMeta() {
    const counts = items.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
    const verified = items.filter((item) => item.verified).length;
    const stats = [
      [counts.open || 0, "open now"],
      [counts.upcoming || 0, "opening soon"],
      [verified, "checked by hand"],
      [meta.verifiedSourceCount || 0, "official sources crawled"],
    ].filter(([value]) => value > 0);

    renderSoon();
    els.pulse.innerHTML = stats.map(([value, label]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");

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

  function renderSoon() {
    const open = items
      .filter((item) => item.status === "open" && item.timeline.deadlineIso)
      .sort((a, b) => a.timeline.deadlineIso.localeCompare(b.timeline.deadlineIso) || (a.verified ? -1 : 1));
    // Firm dates first: estimated ones only fill the panel when needed.
    const firm = open.filter((item) => !item.timeline.estimated);
    const soon = (firm.length >= 3 ? firm : open).slice(0, 5);
    const panel = document.getElementById("soon");
    panel.hidden = soon.length === 0;
    document.getElementById("soon-list").innerHTML = soon
      .map((item) => {
        const t = item.timeline;
        const date = core.parseIsoDate(t.deadlineIso);
        const days = t.daysLeft === 0 ? "today" : t.daysLeft === 1 ? "tomorrow" : `in ${t.daysLeft} days`;
        return `
          <li>
            <a href="#item-${escapeAttr(item.id)}" data-open="${escapeAttr(item.id)}">
              <span class="soon-date">${t.estimated ? "~" : ""}${shortDate(date)}<small class="${
                t.daysLeft <= 14 ? "is-urgent" : ""
              }">${days}</small></span>
              <span class="soon-title">${escapeHtml(item.title)}<span>${escapeHtml(item.country || item.institution)}</span></span>
            </a>
          </li>`;
      })
      .join("");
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
    const options = ['<option value="all">Anywhere</option>'];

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
        (directory) => `
          <li>
            <a href="${escapeAttr(directory.url)}" target="_blank" rel="noopener">
              <strong>${escapeHtml(directory.title)}</strong>
              <span>${escapeHtml(directory.description || "")}</span>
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

    document.getElementById("soon-all").addEventListener("click", () => {
      update({ status: "open" });
      document.getElementById("results").scrollIntoView({ behavior: "smooth" });
    });

    document.getElementById("soon-list").addEventListener("click", (event) => {
      const link = event.target.closest("a[data-open]");
      if (!link) return;
      event.preventDefault();
      const id = link.dataset.open;
      if (!document.getElementById(`item-${id}`)) resetFilters();
      const row = document.getElementById(`item-${id}`);
      if (!row) return;
      row.querySelector("details").open = true;
      row.scrollIntoView({ behavior: "smooth", block: "start" });
      row.querySelector("summary").focus({ preventScroll: true });
    });

    els.suggestions.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-query]");
      if (!button) return;
      els.search.value = button.dataset.query;
      update({ q: button.dataset.query });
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
        const next = buttons[(index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length];
        next.focus();
        next.click();
        group.querySelector(`button[data-value="${next.dataset.value}"]`)?.focus();
      });
    });

    els.destinationFilter.addEventListener("change", () => update({ dest: els.destinationFilter.value }));
    els.sortFilter.addEventListener("change", () => update({ sort: els.sortFilter.value }));
    els.fullFilter.addEventListener("change", () => update({ full: els.fullFilter.checked }));
    els.iraqFilter.addEventListener("change", () => update({ iraq: els.iraqFilter.checked }));
    els.clearFilters.addEventListener("click", resetFilters);
    els.emptyReset.addEventListener("click", resetFilters);

    els.list.addEventListener(
      "toggle",
      (event) => {
        const item = event.target.closest(".item");
        if (!item) return;
        if (event.target.open) openIds.add(item.dataset.id);
        else openIds.delete(item.dataset.id);
      },
      true
    );

    document.addEventListener("keydown", (event) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey) return;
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
    const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", url);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function shortDate(date) {
    return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  }

  function monthName(date) {
    return MONTHS[date.getUTCMonth()];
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
