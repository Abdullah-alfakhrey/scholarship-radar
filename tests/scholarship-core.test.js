const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../shared/scholarship-core");

const at = (iso) => new Date(`${iso}T12:00:00Z`);

test("confirmed future deadline is open with a countdown", () => {
  const t = core.resolveTimeline(
    { deadlineIso: "2027-01-06", deadlineType: "confirmed", opensIso: "2026-09-01" },
    at("2026-12-10")
  );
  assert.equal(t.status, "open");
  assert.equal(t.deadlineIso, "2027-01-06");
  assert.equal(t.estimated, false);
  assert.equal(t.daysLeft, 27);
});

test("future deadline with a future opening date is upcoming", () => {
  const t = core.resolveTimeline(
    { deadlineIso: "2027-02-20", deadlineType: "estimated", opensIso: "2027-01-10" },
    at("2026-12-10")
  );
  assert.equal(t.status, "upcoming");
  assert.equal(t.daysUntilOpen, 31);
  assert.equal(t.estimated, true);
});

test("passed confirmed deadline without a cycle is closed", () => {
  const t = core.resolveTimeline({ deadlineIso: "2026-10-06", deadlineType: "confirmed" }, at("2026-12-10"));
  assert.equal(t.status, "closed");
  assert.equal(t.deadlineIso, "2026-10-06");
});

test("passed deadline with an annual cycle rolls to the next estimated window", () => {
  // Chevening-style: closed 6 Oct 2026, next window ~4 Aug – 6 Oct 2027.
  const t = core.resolveTimeline(
    {
      deadlineIso: "2026-10-06",
      deadlineType: "confirmed",
      cycle: { opens: "08-04", closes: "10-06" },
    },
    at("2026-12-10")
  );
  assert.equal(t.status, "upcoming");
  assert.equal(t.opensIso, "2027-08-04");
  assert.equal(t.deadlineIso, "2027-10-06");
  assert.equal(t.estimated, true);
  assert.equal(t.rolledOver, true);
});

test("rollover never reopens the window a known deadline just closed", () => {
  // Deadline passed yesterday; the cycle close date is a few days later.
  const t = core.resolveTimeline(
    { deadlineIso: "2026-10-06", deadlineType: "confirmed", cycle: { opens: "08-01", closes: "10-10" } },
    at("2026-10-07")
  );
  assert.equal(t.status, "upcoming");
  assert.equal(t.deadlineIso, "2027-10-10");
});

test("cycle crossing the new year computes the opening in the previous year", () => {
  const t = core.resolveTimeline({ deadlineType: "varies", cycle: { opens: "09-01", closes: "01-31" } }, at("2026-12-10"));
  assert.equal(t.status, "open");
  assert.equal(t.opensIso, "2026-09-01");
  assert.equal(t.deadlineIso, "2027-01-31");
  assert.equal(t.varies, true);
});

test("cycle-only item before its window is upcoming", () => {
  const t = core.resolveTimeline({ deadlineType: "estimated", cycle: { opens: "02-01", closes: "05-15" } }, at("2026-12-10"));
  assert.equal(t.status, "upcoming");
  assert.equal(t.opensIso, "2027-02-01");
  assert.equal(t.deadlineIso, "2027-05-15");
});

test("legacy month/day cycle objects are still understood", () => {
  const cycle = core.parseCycle({ opensMonth: 8, closesMonth: 11, closesDay: 7 });
  assert.deepEqual(cycle, [{ opens: { month: 8, day: 1 }, closes: { month: 11, day: 7 } }]);
});

test("multi-intake cycles pick the earliest upcoming window", () => {
  // SINGA-style: two application windows a year.
  const cycle = [
    { opens: "12-02", closes: "06-01" },
    { opens: "06-02", closes: "12-01" },
  ];
  const winter = core.resolveTimeline({ deadlineType: "estimated", cycle }, at("2026-12-10"));
  assert.equal(winter.status, "open");
  assert.equal(winter.opensIso, "2026-12-02");
  assert.equal(winter.deadlineIso, "2027-06-01");

  const summer = core.resolveTimeline({ deadlineIso: "2027-06-01", deadlineType: "confirmed", cycle }, at("2027-06-05"));
  assert.equal(summer.status, "open");
  assert.equal(summer.deadlineIso, "2027-12-01");
});

test("varies deadlines are indicative, not estimated", () => {
  const t = core.resolveTimeline({ deadlineIso: "2027-01-06", deadlineType: "varies" }, at("2026-12-10"));
  assert.equal(t.status, "open");
  assert.equal(t.estimated, false);
  assert.equal(t.varies, true);
});

test("rolling and unknown statuses", () => {
  assert.equal(core.resolveTimeline({ deadlineType: "rolling" }, at("2026-12-10")).status, "rolling");
  assert.equal(core.resolveTimeline({}, at("2026-12-10")).status, "unknown");
});

test("invalid dates are ignored", () => {
  assert.equal(core.parseIsoDate("2026-02-30"), null);
  assert.equal(core.parseIsoDate("not a date"), null);
  assert.equal(core.resolveTimeline({ deadlineIso: "2026-13-01" }, at("2026-12-10")).status, "unknown");
});

test("describeTimeline labels estimates with a tilde", () => {
  const label = core.describeTimeline({ status: "open", deadlineIso: "2027-01-15", estimated: true });
  assert.equal(label.headline, "Closes ~15 Jan 2027");
  const upcoming = core.describeTimeline({ status: "upcoming", opensIso: "2027-08-04", deadlineIso: "2027-10-06", estimated: true });
  assert.equal(upcoming.headline, "Opens ~Aug 2027");
});

test("country detection uses hostnames before text", () => {
  assert.equal(core.countryFromUrl("https://www.hbku.edu.qa/scholarship"), "Qatar");
  assert.equal(core.countryFromUrl("https://warwick.ac.uk/services"), "United Kingdom");
  assert.equal(core.countryFromUrl("https://gradadmissions.mit.edu/"), "United States");
  assert.equal(core.countryFromUrl("https://www.anu.edu.au/study"), "Australia");
  assert.equal(core.countryFromUrl("https://euraxess.ec.europa.eu/jobs"), "Multiple (Europe)");
  assert.equal(core.countryFromUrl("https://www.campusfrance.org/en"), "");
});

test("text country detection matches whole words only", () => {
  assert.equal(core.detectCountryInText("Scholarships for students from Ukraine and a bonus"), "");
  assert.equal(core.detectCountryInText("Study in the UK with full funding"), "United Kingdom");
  assert.equal(core.detectCountryInText("Bursaries for foreign students to study in France"), "France");
  assert.equal(core.detectCountryInText("Graduate study in Doha, Qatar"), "Qatar");
  assert.equal(core.detectCountryInText("Women in science"), "");
});

test("regions are derived from countries and legacy hints", () => {
  assert.equal(core.regionForCountry("Germany"), "Europe");
  assert.equal(core.regionForCountry("Qatar"), "Middle East");
  assert.deepEqual(core.regionFromLegacyHint("Gulf"), { country: "", region: "Middle East" });
  assert.deepEqual(core.regionFromLegacyHint("UK"), { country: "United Kingdom", region: "United Kingdom" });
});

test("coverage detection and funding level", () => {
  const coverage = core.detectCoverage(
    "Fully funded: tuition fees, monthly stipend, return airfare, accommodation and health insurance."
  );
  assert.deepEqual(coverage, ["tuition", "stipend", "travel", "housing", "insurance"]);
  assert.equal(core.fundingLevel(coverage), "full");
  assert.equal(core.fundingLevel(core.detectCoverage("Covers the overseas tuition fee differential.")), "partial");
});
