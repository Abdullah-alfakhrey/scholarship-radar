// Normalises crawled and curated scholarships into one clean catalogue.
//
// Everything here is pure (no network, no file system) so it can be unit
// tested and re-run offline against an existing dataset.

const core = require("../../shared/scholarship-core");

const GENERIC_SEGMENT_PATTERN =
  /^(?:home(?:page)?|study(?: with us| here)?|studying|postgraduate(?: study| research)?|graduate(?: school| studies)?|admissions?|apply|how to apply|funding|fees(?:,)? (?:and|&) funding|scholarships?(?:,)? (?:awards )?(?:and|&) funding|scholarships?(?:,)? awards(?:,)? (?:and|&) funding|scholarships?|bursaries|awards|news|about(?: us)?|overview|programmes?|programs?|welcome|main page|index)$/i;
const BARE_TITLE_WORDS = new Set([
  "phd",
  "doctoral",
  "doctorate",
  "postgraduate",
  "graduate",
  "research",
  "masters",
  "master's",
  "master",
  "scholarship",
  "scholarships",
  "funding",
  "funded",
  "award",
  "awards",
  "studentship",
  "studentships",
  "opportunities",
  "fees",
  "and",
  "&",
  "for",
  "the",
]);
const FULL_ELIGIBILITY_PATTERN =
  /\biraq(?:i)?\b|all nationalities|any nationality|all countries|any country|regardless of (?:their )?nationality|without (?:any )?nationality restrictions?|open to (?:students|applicants|candidates) (?:from|of) all/i;
const TITLE_STOPWORDS = new Set([
  "the",
  "of",
  "for",
  "and",
  "in",
  "at",
  "a",
  "scholarship",
  "scholarships",
  "programme",
  "program",
  "university",
  "fellowship",
  "fellowships",
  "award",
  "awards",
  "funding",
  "graduate",
  "postgraduate",
  "study",
  "studies",
]);

function squash(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(value) {
  return squash(value)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeUrlKey(url) {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `${parsed.hostname.replace(/^www\./, "").toLowerCase()}${pathname}${parsed.search}`;
  } catch (error) {
    return "";
  }
}

// ── Degree level ───────────────────────────────────────────────────────────

function normalizeDegreeLevel(value) {
  const text = String(value || "").toLowerCase();
  const masters = /master/.test(text);
  const phd = /ph\.?d|doctor/.test(text);
  if (masters && phd) return "Master's & PhD";
  if (phd) return "PhD";
  if (masters) return "Master's";
  return "";
}

// ── Titles and institutions ────────────────────────────────────────────────

function splitTitleSegments(title) {
  return title
    .split(/\s+[|–—·•:]\s+|\s+-\s+|\s*\|\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function isBareTitle(title) {
  const words = normalizeKey(title.replace(/[’']/g, "'"))
    .split(" ")
    .filter(Boolean);
  return words.length === 0 || words.every((word) => BARE_TITLE_WORDS.has(word));
}

function isSiteNameSegment(segment, names) {
  const key = normalizeKey(segment);
  if (!key) return true;
  if (/^[A-Z]{2,6}$/.test(segment)) return true;
  return names.some((name) => name && (name === key || name.startsWith(`${key} `) || key.startsWith(`${name} `) || name.includes(key) && key.length > 6));
}

function shortInstitutionName(institution) {
  return squash(institution)
    .replace(/^the\s+/i, "")
    .split(/\s+[·|–—]\s+/)[0];
}

/**
 * Turns noisy <title> strings such as "Home | McCall MacBain Scholars" or
 * "ADMISSIONS-Yenching Academy of Peking University" into display titles.
 */
function cleanCrawledTitle(rawTitle, context = {}) {
  let title = squash(rawTitle);
  title = title.replace(/^[A-Z]{4,}\s*[-–—:]\s*(?=[A-Z])/, "");

  const names = [context.siteName, context.sourceLabel, context.institution]
    .filter(Boolean)
    .map((name) => normalizeKey(String(name).split(/\s+[–—]\s+/)[0]))
    .filter((name) => name.length > 2);

  let segments = splitTitleSegments(title);

  while (segments.length > 1 && GENERIC_SEGMENT_PATTERN.test(segments[0])) {
    segments.shift();
  }

  // Drop trailing site and institution names ("… | DAAD - Deutscher …").
  while (segments.length > 1 && isSiteNameSegment(segments[segments.length - 1], names)) {
    segments.pop();
  }

  segments = segments.filter((segment) => !GENERIC_SEGMENT_PATTERN.test(segment));

  let cleaned = segments.join(" – ");

  if (!cleaned || cleaned.length < 4) {
    cleaned = context.fallbackTitle || squash(rawTitle);
  } else if (isBareTitle(cleaned)) {
    const institution = shortInstitutionName(context.institution || "");
    cleaned = institution ? `${institution} ${cleaned}` : context.fallbackTitle || cleaned;
  }

  if (context.preferredTitle) {
    const preferredKey = normalizeKey(context.preferredTitle);
    const cleanedKey = normalizeKey(cleaned);
    if (cleanedKey && preferredKey.includes(cleanedKey)) {
      cleaned = context.preferredTitle;
    }
  }

  return cleaned.replace(/\s+[-–—|:]+$/, "").trim();
}

function cleanInstitution(rawInstitution, context = {}) {
  if (context.preferredInstitution) {
    return context.preferredInstitution;
  }

  let value = squash(rawInstitution)
    .replace(/^[\s|:–—-]+/, "")
    .replace(/[\s|:–—-]+$/, "");

  if (
    !value ||
    value.length < 3 ||
    /^run by\b/i.test(value) ||
    GENERIC_SEGMENT_PATTERN.test(value) ||
    /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) ||
    /^unknown/i.test(value)
  ) {
    value = "";
  }

  if (!value && context.sourceLabel) {
    value = squash(context.sourceLabel.split(/\s+[–—]\s+/)[0]);
  }

  return value || "See official page";
}

function titleSimilarity(left, right, { strict = false } = {}) {
  const tokens = (value) =>
    new Set(
      normalizeKey(value)
        .split(" ")
        .filter((word) => word.length > 1 && !/^\d+$/.test(word) && !TITLE_STOPWORDS.has(word))
    );
  const a = tokens(left);
  const b = tokens(right);
  if (!a.size || !b.size) return 0;
  let shared = 0;
  a.forEach((word) => {
    if (b.has(word)) shared += 1;
  });
  // strict: every meaningful word on both sides must match (copy detection).
  return shared / (strict ? Math.max(a.size, b.size) : Math.min(a.size, b.size));
}

// ── Geography ──────────────────────────────────────────────────────────────

function resolveGeography({ countryHint, regionHint, url, text, preferText }) {
  const legacy = core.regionFromLegacyHint(regionHint || "");
  const explicit = countryHint && core.COUNTRIES[countryHint] ? countryHint : "";
  const fromUrl = core.countryFromUrl(url || "");
  const fromText = core.detectCountryInText(text || "");
  const legacyRegion = legacy.region;
  const compatible = (country) =>
    country && (!legacyRegion || core.regionForCountry(country) === legacyRegion);

  const order = preferText
    ? [explicit, compatible(fromText) ? fromText : "", legacy.country, fromUrl]
    : [explicit, legacy.country, fromUrl, compatible(fromText) ? fromText : ""];

  const country = order.find(Boolean) || "";
  const region = core.regionForCountry(country) || legacyRegion || "";
  return { country, region };
}

// ── Timeline ───────────────────────────────────────────────────────────────

/** Adds the computed status fields used by the dashboard. */
function applyTimeline(item, now) {
  let timeline = core.resolveTimeline(item, now);

  if (timeline.status === "unknown" && ["closed", "rolling", "open"].includes(item.statusHint)) {
    timeline = { ...timeline, status: item.statusHint };
  }

  const description = core.describeTimeline(timeline);
  const showLabel = Boolean(item.deadlineLabel) && !timeline.rolledOver;

  return {
    ...item,
    status: timeline.status,
    applicationStatus: core.STATUS_LABELS[timeline.status],
    applicationStatusCode: core.STATUS_CODES[timeline.status],
    deadline: showLabel ? item.deadlineLabel : description.headline,
    nextDeadlineIso: timeline.deadlineIso || "",
    nextOpensIso: timeline.opensIso || "",
    estimated: Boolean(timeline.estimated),
    rolledOver: Boolean(timeline.rolledOver),
  };
}

// ── Item normalisation ─────────────────────────────────────────────────────

function asArray(value) {
  return Array.isArray(value) ? value.filter(Boolean).map(squash) : [];
}

function normalizeCuratedEntry(entry, now) {
  const geography = resolveGeography({ countryHint: entry.country, url: entry.url });
  const coverage = Array.isArray(entry.coverage) && entry.coverage.length
    ? entry.coverage
    : core.detectCoverage(`${entry.benefits || ""}`);
  const item = {
    id: entry.id,
    sourceId: entry.sourceId || "",
    title: squash(entry.title),
    institution: squash(entry.institution) || "See official page",
    country: geography.country || entry.country || "",
    region: geography.region || "Worldwide",
    location: squash(entry.location) || geography.country || "See official page",
    degreeLevel: normalizeDegreeLevel(entry.degreeLevel),
    fields: squash(entry.fields),
    funding: entry.funding || core.fundingLevel(coverage),
    coverage: core.COVERAGE_ORDER.filter((key) => coverage.includes(key)),
    benefits: squash(entry.benefits) || "See the official page for the funding package.",
    eligibility: squash(entry.eligibility),
    iraqEligible: typeof entry.iraqEligible === "boolean" ? entry.iraqEligible : null,
    summary: squash(entry.summary),
    criteria: asArray(entry.criteria),
    requirements: asArray(entry.requirements),
    url: entry.url,
    applyUrl: entry.applyUrl || entry.url,
    opensIso: entry.opensIso || "",
    deadlineIso: entry.deadlineIso || "",
    deadlineType: entry.deadlineType || (entry.deadlineIso ? "confirmed" : ""),
    deadlineLabel: squash(entry.deadlineLabel),
    deadlineNote: squash(entry.deadlineNote),
    cycle: entry.cycle || null,
    sourceType: "curated",
    sourceName: "Curated and verified",
    verified: true,
    verifiedAt: entry.verifiedAt || "",
  };

  return applyTimeline(item, now);
}

/**
 * Converts one crawler result (fresh or retained from an earlier run) into
 * the catalogue schema.
 */
function finalizeCrawledItem(raw, context = {}) {
  const now = context.now || new Date();
  const source = context.source || {};
  const enrichment = context.enrichment || {};
  const sourceLabel = source.label || String(raw.sourceName || "").split(" via ")[0];
  const institution = cleanInstitution(raw.institution, {
    preferredInstitution: enrichment.institution,
    sourceLabel,
  });
  const title = cleanCrawledTitle(raw.rawTitle || raw.title, {
    siteName: raw.siteName,
    sourceLabel,
    institution,
    preferredTitle: enrichment.title,
    fallbackTitle: enrichment.title || `${shortInstitutionName(institution)} scholarships`,
  });
  const text = [title, raw.summary, raw.eligibility, raw.location].filter(Boolean).join(" ");
  const geography = resolveGeography({
    countryHint: source.country,
    regionHint: source.regionHint,
    url: raw.url,
    text,
    preferText: source.sourceType === "directory" || raw.sourceType === "directory",
  });
  const benefitsText = squash(raw.benefits);
  const coverage = core.detectCoverage(
    [benefitsText, raw.summary, enrichment.benefits].filter(Boolean).join(" ")
  );
  const eligibilityText = squash(raw.eligibility);
  const usableEligibility = /still needs manual confirmation/i.test(eligibilityText) ? "" : eligibilityText;
  const usableBenefits = /still needs review|Benefits found, but/i.test(benefitsText) ? "" : benefitsText;
  // A crawled date is only trusted when it sat next to deadline wording
  // ("confirmed"); weaker guesses are dropped rather than shown as estimates.
  const trustedDeadline = raw.deadlineIso && raw.deadlineType === "confirmed" ? raw.deadlineIso : "";
  const deadlineType = trustedDeadline ? "confirmed" : raw.cycle ? "estimated" : "";
  const saysFullyFunded = /\bfully[- ]funded\b/i.test(`${raw.title || ""} ${benefitsText}`);
  const generatedSummary = /matched against the free crawler rules/i.test(raw.summary || "");

  const item = {
    id: raw.id,
    sourceId: source.id || raw.sourceId || "",
    title,
    institution,
    country: geography.country,
    region: geography.region || "Worldwide",
    location: squash(raw.location) && !/needs review|unclear/i.test(raw.location)
      ? squash(raw.location)
      : geography.country || "See official page",
    degreeLevel: normalizeDegreeLevel(raw.degreeLevel),
    fields: "",
    // Without evidence of what is covered, make no claim either way.
    funding: saysFullyFunded ? "full" : coverage.length ? core.fundingLevel(coverage) : "",
    coverage,
    benefits: usableBenefits || "See the official page for the funding package.",
    eligibility: usableEligibility,
    iraqEligible: FULL_ELIGIBILITY_PATTERN.test(`${usableEligibility} ${raw.summary || ""}`) ? true : null,
    summary: generatedSummary ? "" : squash(raw.summary),
    criteria: asArray(raw.criteria),
    requirements: asArray(raw.requirements),
    url: raw.url,
    applyUrl: raw.applyUrl || raw.url,
    opensIso: raw.opensIso || "",
    deadlineIso: trustedDeadline,
    deadlineType,
    deadlineLabel: "",
    deadlineNote: raw.cycle && !trustedDeadline
      ? "Dates estimated from previous application cycles."
      : "",
    cycle: raw.cycle || null,
    statusHint: raw.statusHint || "",
    sourceType: raw.sourceType === "directory" || source.sourceType === "directory" ? "directory" : "official",
    sourceName: raw.sourceName || sourceLabel,
    verified: false,
    firstSeenAt: raw.firstSeenAt || "",
    lastSeenAt: raw.lastSeenAt || "",
    score: Number(raw.score || 0),
  };

  return applyTimeline(item, now);
}

// ── Quality ────────────────────────────────────────────────────────────────

const UNDERGRADUATE_PATTERN =
  /\bundergraduate\b|\bbachelor'?s?\b|\bb\.?sc\b|\bb\.?eng\b|\(hons\)|\/undergraduate[-/]|\/bachelors?[-/]/i;
const LISTING_PATTERN =
  /\b\d[\d,]*\+|\btop \d+\b|\blist of\b|\bjobs\b(?!\.)|^\$|\bfor indian students\b|\bbs ms phd\b|\bscholarships (?:in|for) [a-z ]+ (?:in|for) 20\d\d\b|\(for international students\)/i;
const HUB_TITLE_PATTERN =
  /^(?:graduate admissions?|admissions?|international students?|scholarships?(?: and funding)?|funding|fees(?:,)? (?:scholarships )?and funding|study|postgraduate(?: study)?|graduate school)$/i;
// Funding for institutions or researchers (e.g. UKRI "Funding opportunity:"
// calls), fee pages and travel grants are not scholarships students apply to.
const NOT_A_SCHOLARSHIP_PATTERN =
  /^funding opportunity:|fees,? scholarships and funding|find funding for your study|professional engagement|travel (?:grant|fund|award)s?\b|conference (?:grant|fund)/i;

/** Why a crawled item should not be listed, or "" when it is fine. */
function crawledItemProblem(item, now) {
  const title = squash(item.title);
  const titleAndUrl = `${title} ${item.url || ""}`;
  if (UNDERGRADUATE_PATTERN.test(titleAndUrl)) return "undergraduate";
  if (LISTING_PATTERN.test(title)) return "listing page";
  if (NOT_A_SCHOLARSHIP_PATTERN.test(title)) return "not a scholarship";

  const institutionKey = normalizeKey(item.institution);
  const bareTitle = normalizeKey(title.replace(item.institution || "", ""));
  if (!bareTitle || HUB_TITLE_PATTERN.test(bareTitle) || normalizeKey(title) === institutionKey) {
    return "generic page";
  }

  const years = (title.match(/\b20\d\d\b/g) || []).map(Number);
  if (years.length && Math.max(...years) < (now || new Date()).getUTCFullYear()) return "outdated";
  return "";
}

// ── Merging ────────────────────────────────────────────────────────────────

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (error) {
    return "";
  }
}

function absorbCrawledItem(curated, crawled, now, urlMatch) {
  const merged = { ...curated };
  merged.lastCrawledAt = crawled.lastSeenAt || merged.lastCrawledAt || "";

  const crawledDeadline = core.parseIsoDate(crawled.deadlineIso);
  const today = core.startOfDayUtc(now);
  const curatedOutdated =
    ["closed", "unknown"].includes(curated.status) ||
    curated.deadlineType === "estimated" ||
    curated.rolledOver;
  // Only the programme's own site may move its deadline, never a third party.
  const ownSite =
    urlMatch ||
    (crawled.sourceId && crawled.sourceId === curated.sourceId) ||
    (hostOf(crawled.url) && hostOf(crawled.url) === hostOf(curated.url));
  const relevant = ownSite && (urlMatch || titleSimilarity(curated.title, crawled.title) >= 0.5);

  if (
    crawledDeadline &&
    crawledDeadline >= today &&
    crawled.deadlineType === "confirmed" &&
    curatedOutdated &&
    relevant &&
    curated.deadlineType !== "rolling"
  ) {
    merged.deadlineIso = crawled.deadlineIso;
    merged.deadlineType = "confirmed";
    merged.deadlineLabel = "";
    merged.deadlineSource = "crawler";
    merged.deadlineNote = `Deadline auto-detected on the official page${
      crawled.lastSeenAt ? ` (${crawled.lastSeenAt.slice(0, 10)})` : ""
    }. Double-check before applying.`;
    return applyTimeline(merged, now);
  }

  return merged;
}

/**
 * Combines curated entries with crawler results. Crawled pages that belong to
 * a curated programme (same source, or same URL) are folded into it; the
 * curated facts win unless the crawler found a newer confirmed deadline.
 */
function mergeCatalogue({ curated, crawled, now }) {
  const curatedItems = curated.map((item) => ({ ...item }));
  const byUrl = new Map();
  const bySource = new Map();

  curatedItems.forEach((item, index) => {
    [item.url, item.applyUrl].forEach((url) => {
      const key = normalizeUrlKey(url);
      if (key && !byUrl.has(key)) byUrl.set(key, index);
    });
    if (item.sourceId) {
      if (!bySource.has(item.sourceId)) bySource.set(item.sourceId, []);
      bySource.get(item.sourceId).push(index);
    }
  });

  const standalone = [];
  const rejected = [];
  let absorbed = 0;

  crawled.forEach((item) => {
    const urlIndex = byUrl.get(normalizeUrlKey(item.url));
    let targetIndex = typeof urlIndex === "number" ? urlIndex : -1;

    if (targetIndex < 0 && item.sourceId && bySource.has(item.sourceId)) {
      const options = bySource.get(item.sourceId);
      targetIndex = options
        .map((index) => ({ index, score: titleSimilarity(curatedItems[index].title, item.title) }))
        .sort((left, right) => right.score - left.score)[0].index;
    }

    // Copies of a curated programme found elsewhere (e.g. on a job board).
    if (targetIndex < 0) {
      const match = curatedItems
        .map((entry, index) => ({ index, score: titleSimilarity(entry.title, item.title, { strict: true }), entry }))
        .filter(({ entry }) => !entry.country || !item.country || entry.country === item.country)
        .sort((left, right) => right.score - left.score)[0];
      if (match && match.score >= 0.8) targetIndex = match.index;
    }

    if (targetIndex >= 0) {
      curatedItems[targetIndex] = absorbCrawledItem(
        curatedItems[targetIndex],
        item,
        now,
        typeof urlIndex === "number"
      );
      absorbed += 1;
      return;
    }

    const problem = crawledItemProblem(item, now);
    if (problem) {
      rejected.push({ title: item.title, url: item.url, problem });
      return;
    }

    standalone.push(item);
  });

  const seen = new Set();
  const uniqueStandalone = standalone.filter((item) => {
    const keys = [normalizeUrlKey(item.url), `${normalizeKey(item.title)}::${normalizeKey(item.institution)}`];
    if (keys.some((key) => key && seen.has(key))) return false;
    keys.forEach((key) => key && seen.add(key));
    return true;
  });

  return {
    items: [...curatedItems, ...uniqueStandalone].sort(compareItems),
    absorbed,
    rejected,
  };
}

function compareItems(left, right) {
  const statusDelta = (core.STATUS_PRIORITY[left.status] ?? 9) - (core.STATUS_PRIORITY[right.status] ?? 9);
  if (statusDelta) return statusDelta;

  const leftDeadline = left.nextDeadlineIso || "9999-12-31";
  const rightDeadline = right.nextDeadlineIso || "9999-12-31";
  if (leftDeadline !== rightDeadline) {
    return left.status === "closed"
      ? rightDeadline.localeCompare(leftDeadline)
      : leftDeadline.localeCompare(rightDeadline);
  }

  if (left.verified !== right.verified) return left.verified ? -1 : 1;
  return left.title.localeCompare(right.title);
}

function summarizeStatuses(items) {
  return items.reduce(
    (counts, item) => {
      counts[item.status] = (counts[item.status] || 0) + 1;
      return counts;
    },
    { open: 0, upcoming: 0, rolling: 0, closed: 0, unknown: 0 }
  );
}

module.exports = {
  applyTimeline,
  cleanCrawledTitle,
  cleanInstitution,
  compareItems,
  crawledItemProblem,
  finalizeCrawledItem,
  mergeCatalogue,
  normalizeCuratedEntry,
  normalizeDegreeLevel,
  normalizeUrlKey,
  resolveGeography,
  summarizeStatuses,
  titleSimilarity,
};
