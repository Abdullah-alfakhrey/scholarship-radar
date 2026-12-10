/*
 * Scholarship Radar — shared core logic.
 *
 * Used by the crawler (Node) and by the dashboard (browser) so that
 * deadlines, statuses, destinations and funding coverage are computed the
 * same way everywhere. Keeping this logic client-side as well means the
 * dashboard stays accurate between crawls: a deadline that passes after the
 * last refresh is shown as closed (or rolled to the next estimated cycle)
 * immediately.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ScholarshipCore = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DAY_MS = 24 * 60 * 60 * 1000;

  // ── Geography ────────────────────────────────────────────────────────────

  const REGIONS = [
    "United Kingdom",
    "Europe",
    "North America",
    "Middle East",
    "Asia",
    "Oceania",
    "Worldwide",
  ];

  // name → region, text aliases (matched on word boundaries), country-code TLDs
  const COUNTRIES = {
    "United Kingdom": { region: "United Kingdom", aliases: ["United Kingdom", "Britain", "England", "Scotland", "Wales"], caseSensitiveAliases: ["UK", "U.K."], tlds: ["uk"] },
    Ireland: { region: "Europe", aliases: ["Republic of Ireland"], tlds: ["ie"] },
    Germany: { region: "Europe", aliases: ["Germany"], tlds: ["de"] },
    France: { region: "Europe", aliases: ["France"], tlds: ["fr"] },
    Netherlands: { region: "Europe", aliases: ["Netherlands", "Holland"], tlds: ["nl"] },
    Belgium: { region: "Europe", aliases: ["Belgium", "Flanders"], tlds: ["be"] },
    Switzerland: { region: "Europe", aliases: ["Switzerland"], tlds: ["ch"] },
    Austria: { region: "Europe", aliases: ["Austria"], tlds: ["at"] },
    Sweden: { region: "Europe", aliases: ["Sweden"], tlds: ["se"] },
    Denmark: { region: "Europe", aliases: ["Denmark"], tlds: ["dk"] },
    Finland: { region: "Europe", aliases: ["Finland"], tlds: ["fi"] },
    Norway: { region: "Europe", aliases: ["Norway"], tlds: ["no"] },
    Italy: { region: "Europe", aliases: ["Italy"], tlds: ["it"] },
    Spain: { region: "Europe", aliases: ["Spain"], tlds: ["es"] },
    Portugal: { region: "Europe", aliases: ["Portugal"], tlds: ["pt"] },
    Poland: { region: "Europe", aliases: ["Poland"], tlds: ["pl"] },
    Hungary: { region: "Europe", aliases: ["Hungary"], tlds: ["hu"] },
    Czechia: { region: "Europe", aliases: ["Czech Republic", "Czechia"], tlds: ["cz"] },
    Estonia: { region: "Europe", aliases: ["Estonia"], tlds: ["ee"] },
    Luxembourg: { region: "Europe", aliases: ["Luxembourg"], tlds: ["lu"] },
    Türkiye: { region: "Europe", aliases: ["Türkiye", "Turkiye", "Turkey"], tlds: ["tr"] },
    "Multiple (Europe)": { region: "Europe", aliases: [], tlds: [] },
    "United States": { region: "North America", aliases: ["United States", "U.S.A."], caseSensitiveAliases: ["USA"], tlds: ["us", "edu"] },
    Canada: { region: "North America", aliases: ["Canada"], tlds: ["ca"] },
    Qatar: { region: "Middle East", aliases: ["Qatar", "Doha"], tlds: ["qa"] },
    "United Arab Emirates": { region: "Middle East", aliases: ["United Arab Emirates", "Abu Dhabi", "Dubai"], caseSensitiveAliases: ["UAE"], tlds: ["ae"] },
    "Saudi Arabia": { region: "Middle East", aliases: ["Saudi Arabia"], tlds: ["sa"] },
    Kuwait: { region: "Middle East", aliases: ["Kuwait"], tlds: ["kw"] },
    Oman: { region: "Middle East", aliases: ["Oman"], tlds: ["om"] },
    Bahrain: { region: "Middle East", aliases: ["Bahrain"], tlds: ["bh"] },
    China: { region: "Asia", aliases: ["China", "Beijing", "Shanghai"], tlds: ["cn"] },
    "Hong Kong": { region: "Asia", aliases: ["Hong Kong"], tlds: ["hk"] },
    Japan: { region: "Asia", aliases: ["Japan"], tlds: ["jp"] },
    "South Korea": { region: "Asia", aliases: ["South Korea", "Republic of Korea", "Korea"], tlds: ["kr"] },
    Singapore: { region: "Asia", aliases: ["Singapore"], tlds: ["sg"] },
    Taiwan: { region: "Asia", aliases: ["Taiwan"], tlds: ["tw"] },
    Malaysia: { region: "Asia", aliases: ["Malaysia"], tlds: ["my"] },
    Thailand: { region: "Asia", aliases: ["Thailand"], tlds: ["th"] },
    Brunei: { region: "Asia", aliases: ["Brunei"], tlds: ["bn"] },
    Indonesia: { region: "Asia", aliases: ["Indonesia"], tlds: ["id"] },
    Australia: { region: "Oceania", aliases: ["Australia"], tlds: ["au"] },
    "New Zealand": { region: "Oceania", aliases: ["New Zealand"], tlds: ["nz"] },
    "Multiple countries": { region: "Worldwide", aliases: [], tlds: [] },
  };

  // Legacy region ids from older feeds / registry hints → a country or region.
  const LEGACY_REGION_HINTS = {
    UK: { country: "United Kingdom" },
    US: { country: "United States" },
    Canada: { country: "Canada" },
    Australia: { country: "Australia" },
    China: { country: "China" },
    Japan: { country: "Japan" },
    "South Korea": { country: "South Korea" },
    Switzerland: { country: "Switzerland" },
    Turkey: { country: "Türkiye" },
    EU: { region: "Europe" },
    Gulf: { region: "Middle East" },
    Asia: { region: "Asia" },
  };

  const TLD_TO_COUNTRY = Object.keys(COUNTRIES).reduce((map, name) => {
    COUNTRIES[name].tlds.forEach((tld) => {
      map[tld] = name;
    });
    return map;
  }, {});

  function regionForCountry(country) {
    const entry = COUNTRIES[country];
    return entry ? entry.region : "";
  }

  function countryFromHostname(hostname) {
    const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
    if (!host) return "";
    if (/(^|\.)europa\.eu$/.test(host)) return "Multiple (Europe)";
    const labels = host.split(".");
    const tld = labels[labels.length - 1];
    if (tld === "edu") return "United States";
    return TLD_TO_COUNTRY[tld] || "";
  }

  function countryFromUrl(url) {
    try {
      return countryFromHostname(new URL(url).hostname);
    } catch (error) {
      return "";
    }
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  const COUNTRY_TEXT_PATTERNS = Object.keys(COUNTRIES)
    .filter((name) => COUNTRIES[name].aliases.length || COUNTRIES[name].caseSensitiveAliases)
    .map((name) => {
      const entry = COUNTRIES[name];
      const parts = [];
      if (entry.aliases.length) {
        parts.push(new RegExp(`(^|[^\\p{L}])(${entry.aliases.map(escapeRegExp).join("|")})(?![\\p{L}])`, "giu"));
      }
      if (entry.caseSensitiveAliases) {
        parts.push(new RegExp(`(^|[^\\p{L}.])(${entry.caseSensitiveAliases.map(escapeRegExp).join("|")})(?![\\p{L}])`, "gu"));
      }
      return { name, patterns: parts };
    });

  /**
   * Find the destination country most prominently mentioned in a text.
   * Uses whole-word matches only (so "uk" inside "Ukraine" or "nus" inside
   * "bonus" never match) and picks the most frequent, then earliest, match.
   */
  function detectCountryInText(text) {
    const haystack = String(text || "");
    if (!haystack) return "";
    let best = null;

    COUNTRY_TEXT_PATTERNS.forEach(({ name, patterns }) => {
      let count = 0;
      let first = Number.POSITIVE_INFINITY;
      patterns.forEach((pattern) => {
        pattern.lastIndex = 0;
        let match;
        while ((match = pattern.exec(haystack))) {
          count += 1;
          first = Math.min(first, match.index);
        }
      });
      if (!count) return;
      if (!best || count > best.count || (count === best.count && first < best.first)) {
        best = { name, count, first };
      }
    });

    return best ? best.name : "";
  }

  function regionFromLegacyHint(hint) {
    const mapped = LEGACY_REGION_HINTS[hint];
    if (!mapped) return { country: "", region: "" };
    if (mapped.country) return { country: mapped.country, region: regionForCountry(mapped.country) };
    return { country: "", region: mapped.region };
  }

  // ── Funding coverage ─────────────────────────────────────────────────────

  const COVERAGE_PATTERNS = {
    tuition: /tuition|course fees?|fee waiver|fees? (?:are |is )?(?:covered|waived|paid)|full cost|academic fees|university (?:and college )?fees|programme fees|participation costs|tuition-free|no tuition/i,
    stipend: /stipend|living (?:allowance|expenses|costs|grant)|maintenance|monthly (?:allowance|payment|grant|living)|salary|salaried|employment contract|subsistence|cost of living|allowance for living/i,
    travel: /air ?fare|flights?\b|travel (?:costs?|allowance|grant|subsid|support|to and from)|round[- ]trip|return (?:economy )?(?:air|ticket|travel)|air tickets?|travel and|travel,/i,
    housing: /accommodation|housing|dormitor|room and board|furnished|residence hall/i,
    insurance: /insurance|health cover|medical (?:cover|care|and dental)|oshc|health surcharge/i,
  };

  const COVERAGE_ORDER = ["tuition", "stipend", "travel", "housing", "insurance"];

  const COVERAGE_LABELS = {
    tuition: "Tuition",
    stipend: "Stipend",
    travel: "Travel",
    housing: "Housing",
    insurance: "Insurance",
  };

  function detectCoverage(text) {
    const value = String(text || "");
    return COVERAGE_ORDER.filter((key) => COVERAGE_PATTERNS[key].test(value));
  }

  function fundingLevel(coverage) {
    const keys = Array.isArray(coverage) ? coverage : [];
    return keys.includes("tuition") && keys.includes("stipend") ? "full" : "partial";
  }

  // ── Dates & timelines ────────────────────────────────────────────────────

  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function parseIsoDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      return null;
    }
    return date;
  }

  function toIsoDate(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  }

  function startOfDayUtc(now) {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  }

  function addDays(date, days) {
    return new Date(date.getTime() + days * DAY_MS);
  }

  function daysBetween(from, to) {
    return Math.round((startOfDayUtc(to).getTime() - startOfDayUtc(from).getTime()) / DAY_MS);
  }

  function parseMonthDay(value) {
    const match = /^(\d{1,2})-(\d{1,2})$/.exec(String(value || "").trim());
    if (!match) return null;
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return { month, day };
  }

  function parseWindow(cycle) {
    if (!cycle || typeof cycle !== "object") return null;
    let closes = parseMonthDay(cycle.closes);
    let opens = parseMonthDay(cycle.opens);

    if (!closes && cycle.closesMonth && cycle.closesDay) {
      closes = { month: Number(cycle.closesMonth), day: Number(cycle.closesDay) };
    }
    if (!opens && cycle.opensMonth) {
      opens = { month: Number(cycle.opensMonth), day: Number(cycle.opensDay || 1) };
    }
    if (!closes) return null;
    return { opens, closes };
  }

  /**
   * Accepts { opens: "MM-DD", closes: "MM-DD" }, an array of such windows
   * (for programmes with several intakes a year), or the legacy
   * { opensMonth, closesMonth, closesDay } form. Returns an array or null.
   */
  function parseCycle(cycle) {
    const windows = (Array.isArray(cycle) ? cycle : [cycle]).map(parseWindow).filter(Boolean);
    return windows.length ? windows : null;
  }

  function utcDate(year, month, day) {
    // Clamp invalid days (e.g. 31 June) to the end of the month.
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return new Date(Date.UTC(year, month - 1, Math.min(day, lastDay)));
  }

  function nextOccurrence(window, after) {
    const startYear = after.getUTCFullYear() - 1;
    for (let year = startYear; year <= startYear + 3; year += 1) {
      const closes = utcDate(year, window.closes.month, window.closes.day);
      if (closes < after) continue;
      let opens = null;
      if (window.opens) {
        const crossesYear =
          window.opens.month > window.closes.month ||
          (window.opens.month === window.closes.month && window.opens.day > window.closes.day);
        opens = utcDate(crossesYear ? year - 1 : year, window.opens.month, window.opens.day);
      }
      return { opens, closes };
    }
    return null;
  }

  /** The earliest recurring window whose closing date is on or after `after`. */
  function nextCycleWindow(cycle, after) {
    const windows = Array.isArray(cycle) ? cycle : parseCycle(cycle) || [];
    return windows
      .map((window) => nextOccurrence(window, after))
      .filter(Boolean)
      .sort((left, right) => left.closes - right.closes)[0] || null;
  }

  /**
   * Work out where a scholarship is in its application cycle today.
   *
   * Inputs on the item:
   *   deadlineIso   — a specific closing date (YYYY-MM-DD), if known
   *   deadlineType  — "confirmed" (stated by the official source),
   *                   "estimated" (inferred from previous cycles),
   *                   "varies" (differs by course/country; date is indicative),
   *                   "rolling" (applications accepted continuously)
   *   opensIso      — when applications open, if known
   *   cycle         — { opens: "MM-DD", closes: "MM-DD" } annual pattern
   *
   * Returns { status, deadlineIso, opensIso, estimated, varies, daysLeft, daysUntilOpen }
   * where status is one of: open, upcoming, rolling, closed, unknown.
   */
  function resolveTimeline(item, now) {
    const today = startOfDayUtc(now || new Date());
    const source = item || {};
    const type = source.deadlineType || (source.deadlineIso ? "confirmed" : "");
    const varies = type === "varies";
    const cycle = parseCycle(source.cycle);
    const deadline = parseIsoDate(source.deadlineIso);
    const opens = parseIsoDate(source.opensIso);

    if (type === "rolling") {
      return finalize({ status: "rolling", estimated: false, varies: false }, today);
    }

    if (deadline && deadline >= today) {
      return finalize(
        {
          status: opens && opens > today ? "upcoming" : "open",
          deadline,
          opens,
          estimated: type === "estimated",
          varies,
        },
        today
      );
    }

    if (cycle) {
      // Never reuse the cycle that a known deadline has just closed: look for
      // the next window that closes well after the last known deadline.
      const after = deadline ? new Date(Math.max(today.getTime(), addDays(deadline, 60).getTime())) : today;
      const window = nextCycleWindow(cycle, after);
      if (window) {
        return finalize(
          {
            status: window.opens && window.opens > today ? "upcoming" : "open",
            deadline: window.closes,
            opens: window.opens,
            estimated: true,
            varies,
            rolledOver: Boolean(deadline),
            lastDeadline: deadline,
          },
          today
        );
      }
    }

    if (deadline) {
      return finalize({ status: "closed", deadline, estimated: type === "estimated", varies }, today);
    }

    return finalize({ status: "unknown", estimated: false, varies }, today);
  }

  function finalize(result, today) {
    const output = {
      status: result.status,
      deadlineIso: result.deadline ? toIsoDate(result.deadline) : "",
      opensIso: result.opens ? toIsoDate(result.opens) : "",
      estimated: Boolean(result.estimated),
      varies: Boolean(result.varies),
      rolledOver: Boolean(result.rolledOver),
      lastDeadlineIso: result.lastDeadline ? toIsoDate(result.lastDeadline) : "",
      daysLeft: null,
      daysUntilOpen: null,
    };
    if (result.deadline) output.daysLeft = daysBetween(today, result.deadline);
    if (result.opens && result.opens > today) output.daysUntilOpen = daysBetween(today, result.opens);
    return output;
  }

  const STATUS_LABELS = {
    open: "Open",
    upcoming: "Upcoming",
    rolling: "Rolling",
    closed: "Closed",
    unknown: "Check source",
  };

  // Legacy status codes used by older feeds and the validator.
  const STATUS_CODES = {
    open: "open",
    upcoming: "upcoming",
    rolling: "rolling",
    closed: "closed",
    unknown: "needs-review",
  };

  const STATUS_PRIORITY = { open: 0, rolling: 1, upcoming: 2, unknown: 3, closed: 4 };

  function formatDay(iso, options) {
    const date = parseIsoDate(iso);
    if (!date) return "";
    const opts = options || {};
    const day = date.getUTCDate();
    const month = MONTHS_SHORT[date.getUTCMonth()];
    const year = date.getUTCFullYear();
    if (opts.monthOnly) return `${month} ${year}`;
    return `${day} ${month} ${year}`;
  }

  /** Short human label for the deadline line on a card. */
  function describeTimeline(timeline) {
    const t = timeline || {};
    const approx = t.estimated ? "~" : "";
    switch (t.status) {
      case "open":
        return {
          status: STATUS_LABELS.open,
          headline: t.deadlineIso ? `Closes ${approx}${formatDay(t.deadlineIso)}` : "Open now",
          detail: t.varies ? "Varies by course or country" : t.estimated ? "Estimated from past cycles" : "",
        };
      case "upcoming":
        return {
          status: STATUS_LABELS.upcoming,
          headline: t.opensIso
            ? `Opens ${approx}${formatDay(t.opensIso, { monthOnly: t.estimated })}`
            : `Next deadline ${approx}${formatDay(t.deadlineIso, { monthOnly: t.estimated })}`,
          detail: t.deadlineIso ? `Deadline ${approx}${formatDay(t.deadlineIso, { monthOnly: t.estimated })}` : "",
        };
      case "rolling":
        return { status: STATUS_LABELS.rolling, headline: "Rolling applications", detail: "Positions open year-round" };
      case "closed":
        return {
          status: STATUS_LABELS.closed,
          headline: t.deadlineIso ? `Closed ${formatDay(t.deadlineIso)}` : "Closed",
          detail: "",
        };
      default:
        return { status: STATUS_LABELS.unknown, headline: "See official page", detail: "Dates not published yet" };
    }
  }

  return {
    COUNTRIES,
    COVERAGE_LABELS,
    COVERAGE_ORDER,
    REGIONS,
    STATUS_CODES,
    STATUS_LABELS,
    STATUS_PRIORITY,
    countryFromHostname,
    countryFromUrl,
    daysBetween,
    describeTimeline,
    detectCountryInText,
    detectCoverage,
    formatDay,
    fundingLevel,
    nextCycleWindow,
    parseCycle,
    parseIsoDate,
    regionForCountry,
    regionFromLegacyHint,
    resolveTimeline,
    startOfDayUtc,
    toIsoDate,
  };
});
