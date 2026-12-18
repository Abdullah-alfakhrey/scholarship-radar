const test = require("node:test");
const assert = require("node:assert/strict");

const crawler = require("../scripts/update-scholarships.js");
const catalogue = require("../scripts/lib/catalogue.js");

const NOW = new Date("2026-12-10T12:00:00Z");

test("opening dates are not mistaken for deadlines", () => {
  const text =
    "The 2099-2100 call for the scholarship programme. Applications open on 20 August 2099. " +
    "The application deadline for candidates from Pakistan is 31 October 2099.";
  const deadline = crawler.extractDeadline(text);
  assert.equal(deadline.iso, "2099-10-31");
  assert.ok(deadline.score >= 8);
});

test("a lone opening date gives no deadline", () => {
  const deadline = crawler.extractDeadline("Applications open from 1 September 2099 for the next cohort.");
  assert.equal(deadline.iso, "");
});

test("'apply now' text does not reopen a past deadline", () => {
  const status = crawler.extractApplicationStatus("Apply now! Call for applications.", "2020-01-01");
  assert.equal(status.code, "closed");
});

test("'apply now' alone is not evidence that a round is open", () => {
  assert.equal(crawler.extractApplicationStatus("Apply now for our programmes.", "").code, "needs-review");
  assert.equal(crawler.extractApplicationStatus("Applications are now open for 2027.", "").code, "open");
  assert.equal(crawler.extractApplicationStatus("Applications are closed for this cycle.", "").code, "closed");
});

test("degree level comes from the title before body text", () => {
  assert.equal(crawler.detectDegreeLevelFromText("Doctoral Programmes in Germany"), "PhD");
  assert.equal(crawler.detectDegreeLevelFromText("Study Scholarships - Master Studies"), "Master's");
  assert.equal(crawler.detectDegreeLevelFromText("Postgraduate funding"), "");
});

test("noisy page titles are cleaned", () => {
  const clean = (title, context) => catalogue.cleanCrawledTitle(title, context);
  assert.equal(clean("Home | McCall MacBain Scholars"), "McCall MacBain Scholars");
  assert.equal(clean("Home - Schwarzman Scholars"), "Schwarzman Scholars");
  assert.equal(
    clean("ADMISSIONS-Yenching Academy of Peking University"),
    "Yenching Academy of Peking University"
  );
  assert.equal(
    clean("Study Scholarships - Master Studies for All Academic Disciplines - DAAD - Deutscher Akademischer Austauschdienst", {
      institution: "Deutscher Akademischer Austauschdienst",
    }),
    "Study Scholarships – Master Studies for All Academic Disciplines"
  );
  assert.equal(
    clean("PhD scholarships | Postgraduate study | The University of Sheffield", {
      institution: "The University of Sheffield",
    }),
    "University of Sheffield PhD scholarships"
  );
  assert.equal(
    clean("Scholarships | Study", { fallbackTitle: "ANU University Research Scholarships" }),
    "ANU University Research Scholarships"
  );
  assert.equal(
    clean("Chevening", { preferredTitle: "Chevening Scholarships" }),
    "Chevening Scholarships"
  );
});

test("institution names are cleaned", () => {
  assert.equal(catalogue.cleanInstitution("Gates Cambridge -"), "Gates Cambridge");
  assert.equal(
    catalogue.cleanInstitution("Run by Korean Government", { sourceLabel: "Global Korea Scholarship" }),
    "Global Korea Scholarship"
  );
  assert.equal(
    catalogue.cleanInstitution("Study", { sourceLabel: "Australian National University – Scholarships" }),
    "Australian National University"
  );
});

test("geography prefers source hints and country domains over loose text", () => {
  assert.deepEqual(
    catalogue.resolveGeography({ regionHint: "Gulf", url: "https://www.hbku.edu.qa/scholarship", text: "US universities" }),
    { country: "Qatar", region: "Middle East" }
  );
  assert.deepEqual(
    catalogue.resolveGeography({ regionHint: "EU", url: "https://www.campusfrance.org/en/x", text: "Study in France" }),
    { country: "France", region: "Europe" }
  );
  assert.deepEqual(
    catalogue.resolveGeography({ regionHint: "UK", url: "https://warwick.ac.uk/x", text: "" }),
    { country: "United Kingdom", region: "United Kingdom" }
  );
});

test("crawled pages fold into the curated programme they belong to", () => {
  const curated = [
    catalogue.normalizeCuratedEntry(
      {
        id: "chevening",
        sourceId: "chevening",
        title: "Chevening Scholarships",
        institution: "FCDO",
        country: "United Kingdom",
        degreeLevel: "Master's",
        benefits: "Tuition and a monthly stipend.",
        url: "https://www.chevening.org/scholarships/",
        deadlineIso: "2026-10-06",
        deadlineType: "confirmed",
        cycle: { opens: "08-04", closes: "10-06" },
      },
      NOW
    ),
  ];
  const crawled = [
    catalogue.finalizeCrawledItem(
      {
        id: "x1",
        sourceId: "chevening",
        title: "Chevening Scholarships",
        institution: "Chevening",
        url: "https://www.chevening.org/apply/",
        benefits: "Tuition and stipend",
        deadlineIso: "2027-10-05",
        deadlineType: "confirmed",
        lastSeenAt: "2026-12-10T00:00:00Z",
      },
      { now: NOW, source: { id: "chevening", label: "Chevening Scholarships", regionHint: "UK" } }
    ),
    catalogue.finalizeCrawledItem(
      {
        id: "x2",
        title: "Sheffield PhD Scholarships",
        institution: "University of Sheffield",
        url: "https://www.sheffield.ac.uk/phd",
        benefits: "Tuition fees and a stipend",
      },
      { now: NOW, source: { id: "sheffield-phd", label: "University of Sheffield", regionHint: "UK" } }
    ),
  ];

  const result = catalogue.mergeCatalogue({ curated, crawled, now: NOW });
  assert.equal(result.items.length, 2);
  assert.equal(result.absorbed, 1);

  const chevening = result.items.find((item) => item.id === "chevening");
  assert.equal(chevening.deadlineIso, "2027-10-05");
  assert.equal(chevening.deadlineSource, "crawler");
  assert.equal(chevening.status, "open");
  assert.equal(chevening.estimated, false);
});

test("curated deadlines are not overridden while they are still current", () => {
  const curated = [
    catalogue.normalizeCuratedEntry(
      {
        id: "kaust",
        sourceId: "kaust",
        title: "KAUST Fellowship",
        institution: "KAUST",
        country: "Saudi Arabia",
        benefits: "Tuition, living allowance, housing.",
        url: "https://admissions.kaust.edu.sa/",
        deadlineIso: "2027-01-03",
        deadlineType: "confirmed",
      },
      NOW
    ),
  ];
  const crawled = [
    catalogue.finalizeCrawledItem(
      {
        id: "k1",
        sourceId: "kaust",
        title: "KAUST Fellowship",
        url: "https://admissions.kaust.edu.sa/fellowship",
        benefits: "",
        deadlineIso: "2027-05-01",
        deadlineType: "confirmed",
      },
      { now: NOW, source: { id: "kaust", label: "KAUST", regionHint: "Gulf" } }
    ),
  ];

  const [item] = catalogue.mergeCatalogue({ curated, crawled, now: NOW }).items;
  assert.equal(item.deadlineIso, "2027-01-03");
});

test("curated entries get region, coverage and funding level", () => {
  const item = catalogue.normalizeCuratedEntry(
    {
      id: "eiffel",
      title: "Eiffel",
      institution: "Campus France",
      country: "France",
      coverage: ["stipend", "travel"],
      benefits: "Monthly allowance and travel.",
      url: "https://www.campusfrance.org/",
      deadlineType: "varies",
    },
    NOW
  );
  assert.equal(item.region, "Europe");
  assert.equal(item.funding, "partial");
  assert.deepEqual(item.coverage, ["stipend", "travel"]);
  assert.equal(item.status, "unknown");
});

test("junk pages seen in live crawls are not listed", () => {
  const problem = (title, url = "https://example.ac.uk/x", institution = "") =>
    catalogue.crawledItemProblem({ title, url, institution }, NOW);
  assert.equal(problem("Politics with Economics BSc (Hons)", "https://www.bath.ac.uk/courses/undergraduate-2027/politics/"), "undergraduate");
  assert.equal(problem("ASEAN Undergraduate Scholarships at National University of Singapore"), "undergraduate");
  assert.equal(problem("$100,000 – $149,999 jobs – PhD"), "listing page");
  assert.equal(problem("26,000+ International Scholarships for Indian Students"), "listing page");
  assert.equal(problem("BS MS PhD Scholarships in Australia in 2026 (Fully Funded)"), "listing page");
  assert.equal(problem("Fully Funded PhD Scholarships 2027 (For International Students)"), "listing page");
  assert.equal(problem("Graduate Admissions", undefined, "Qatar University"), "generic page");
  assert.equal(problem("Qatar University", undefined, "Qatar University"), "generic page");
  assert.equal(problem("University of Nottingham Fees, scholarships and funding"), "not a scholarship");
  assert.equal(problem("Funding opportunity: Doctoral focal award: UKRI venture doctoral"), "not a scholarship");
  assert.equal(problem("Commonwealth PhD Scholarships 2025"), "outdated");
});

test("real scholarship pages pass the quality check", () => {
  const problem = (title, institution = "") => catalogue.crawledItemProblem({ title, url: "https://x.ac.uk/a", institution }, NOW);
  assert.equal(problem("50 fully funded 4-year EPSRC PhD Studentships in Engineering"), "");
  assert.equal(problem("University of Sheffield PhD scholarships", "The University of Sheffield"), "");
  assert.equal(problem("Nanyang President's Graduate Scholarship – NTU Singapore"), "");
  assert.equal(problem("Edinburgh Doctoral College Scholarships 2027-2028"), "");
});

test("third-party copies fold into the curated programme, other pages do not", () => {
  const curated = [
    catalogue.normalizeCuratedEntry(
      {
        id: "edinburgh",
        sourceId: "edinburgh-phd",
        title: "Edinburgh Doctoral College Scholarships",
        institution: "University of Edinburgh",
        country: "United Kingdom",
        benefits: "Tuition and stipend.",
        url: "https://registryservices.ed.ac.uk/doctoral-college",
        deadlineIso: "2027-02-02",
        deadlineType: "varies",
      },
      NOW
    ),
    catalogue.normalizeCuratedEntry(
      {
        id: "cambridge-intl",
        title: "Cambridge International Scholarships (PhD)",
        institution: "Cambridge Trust",
        country: "United Kingdom",
        benefits: "Tuition and stipend.",
        url: "https://www.cambridgetrust.org/",
      },
      NOW
    ),
  ];
  const crawl = (title, url, deadlineIso) =>
    catalogue.finalizeCrawledItem(
      { id: url, title, url, benefits: "Tuition and stipend", deadlineIso, deadlineType: "confirmed" },
      { now: NOW, source: { id: "jobs-ac-uk", label: "jobs.ac.uk", regionHint: "UK", sourceType: "directory" } }
    );
  const result = catalogue.mergeCatalogue({
    curated,
    crawled: [
      crawl("Edinburgh Doctoral College Scholarships 2027-2028", "https://blog.example.com/edinburgh", "2027-01-04"),
      crawl("Fully funded PhD studentship in coastal engineering", "https://www.jobs.ac.uk/job/ABC123", ""),
    ],
    now: NOW,
  });
  const edinburgh = result.items.find((item) => item.id === "edinburgh");
  assert.equal(result.absorbed, 1);
  assert.equal(edinburgh.deadlineIso, "2027-02-02", "a third-party site never moves a curated deadline");
  assert.ok(result.items.some((item) => item.title === "Fully funded PhD studentship in coastal engineering"));
});

test("weak crawled dates are dropped instead of shown as estimates", () => {
  const item = catalogue.finalizeCrawledItem(
    { id: "w", title: "Global PhD Scholarship", url: "https://x.ac.uk/s", benefits: "", deadlineIso: "2026-12-30", deadlineType: "estimated" },
    { now: NOW, source: { id: "x", label: "X University", regionHint: "UK" } }
  );
  assert.equal(item.deadlineIso, "");
  assert.equal(item.status, "unknown");
});
