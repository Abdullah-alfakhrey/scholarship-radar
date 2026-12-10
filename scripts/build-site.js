const fs = require("fs/promises");
const crypto = require("crypto");
const path = require("path");

const ROOT_DIR = path.join(__dirname, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(DIST_DIR, { recursive: true });

  await copyFile("index.html");
  await copyFile("styles.css");
  await copyFile("script.js");
  await copyFile("favicon.svg");
  await copyFile(".nojekyll");
  await copyFile("shared/scholarship-core.js");
  await copyDirectory("data");
  await stampAssetVersions();

  console.log(`Built static site in ${DIST_DIR}`);
}

async function copyFile(relativePath) {
  const sourcePath = path.join(ROOT_DIR, relativePath);
  const destinationPath = path.join(DIST_DIR, relativePath);

  await fs.mkdir(path.dirname(destinationPath), { recursive: true });
  await fs.copyFile(sourcePath, destinationPath);
}

async function copyDirectory(relativePath) {
  const sourcePath = path.join(ROOT_DIR, relativePath);
  const destinationPath = path.join(DIST_DIR, relativePath);
  await copyDirectoryRecursive(sourcePath, destinationPath);
}

async function copyDirectoryRecursive(sourcePath, destinationPath) {
  await fs.mkdir(destinationPath, { recursive: true });
  const entries = await fs.readdir(sourcePath, { withFileTypes: true });

  for (const entry of entries) {
    const sourceEntryPath = path.join(sourcePath, entry.name);
    const destinationEntryPath = path.join(destinationPath, entry.name);

    if (entry.isDirectory()) {
      await copyDirectoryRecursive(sourceEntryPath, destinationEntryPath);
    } else {
      await fs.copyFile(sourceEntryPath, destinationEntryPath);
    }
  }
}

// Browsers cache CSS and JS for a while. Giving each asset URL a version
// based on its content makes visitors fetch new files after every change,
// so a new page is never shown with an old stylesheet.
async function stampAssetVersions() {
  const indexPath = path.join(DIST_DIR, "index.html");
  let html = await fs.readFile(indexPath, "utf8");

  for (const asset of ["styles.css", "script.js", "shared/scholarship-core.js", "favicon.svg"]) {
    const content = await fs.readFile(path.join(ROOT_DIR, asset));
    const hash = crypto.createHash("sha1").update(content).digest("hex").slice(0, 10);
    const pattern = new RegExp(`(["'])${asset.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?:\\?v=[^"']*)?\\1`, "g");
    html = html.replace(pattern, `$1${asset}?v=${hash}$1`);
  }

  await fs.writeFile(indexPath, html);
}
