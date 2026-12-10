const fs = require("fs/promises");
const path = require("path");
const core = require("../shared/scholarship-core");

const DATA_PATH = path.join(__dirname, "..", "data", "scholarships.json");
const REQUIRED_FIELDS = [
  "id",
  "title",
  "institution",
  "location",
  "region",
  "url",
  "applyUrl",
  "sourceType",
  "status",
  "applicationStatus",
  "benefits",
];
const DEADLINE_TYPES = new Set(["", "confirmed", "estimated", "varies", "rolling"]);

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

async function main() {
  const payload = JSON.parse(await fs.readFile(DATA_PATH, "utf8"));

  if (!payload.meta || !Array.isArray(payload.items)) {
    throw new Error("Scholarship feed must include meta and items.");
  }

  const ids = new Set();

  payload.items.forEach((item, index) => {
    const label = `Item ${index} (${item.id || "no id"})`;

    REQUIRED_FIELDS.forEach((field) => {
      if (!item[field]) {
        throw new Error(`${label} is missing required field "${field}".`);
      }
    });

    if (ids.has(item.id)) {
      throw new Error(`${label} has a duplicate id.`);
    }
    ids.add(item.id);

    ["requirements", "criteria", "coverage"].forEach((field) => {
      if (!Array.isArray(item[field])) {
        throw new Error(`${label} must contain a ${field} array.`);
      }
    });

    if (!core.STATUS_LABELS[item.status]) {
      throw new Error(`${label} has an unknown status "${item.status}".`);
    }

    if (!core.REGIONS.includes(item.region)) {
      throw new Error(`${label} has an unknown region "${item.region}".`);
    }

    if (!DEADLINE_TYPES.has(item.deadlineType || "")) {
      throw new Error(`${label} has an unknown deadlineType "${item.deadlineType}".`);
    }

    ["deadlineIso", "opensIso", "nextDeadlineIso", "nextOpensIso"].forEach((field) => {
      if (item[field] && !core.parseIsoDate(item[field])) {
        throw new Error(`${label} has an invalid date in ${field}: "${item[field]}".`);
      }
    });

    [item.url, item.applyUrl].forEach((url) => {
      if (!/^https?:\/\//.test(url)) {
        throw new Error(`${label} has a non-http link: "${url}".`);
      }
    });
  });

  console.log(`Validated ${payload.items.length} scholarship entries.`);
}
