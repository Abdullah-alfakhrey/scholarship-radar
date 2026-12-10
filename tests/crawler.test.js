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
