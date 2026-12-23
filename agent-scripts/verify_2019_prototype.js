const fs = require("node:fs");
const path = require("node:path");

const source = path.resolve(__dirname, "../_site/2019");
const output = path.resolve(__dirname, "../.preview-2019/2019");

function htmlFiles(directory, relative = "") {
  return fs.readdirSync(path.join(directory, relative), { withFileTypes: true })
    .flatMap(entry => {
      const next = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink: ${next}`);
      if (entry.isDirectory()) return htmlFiles(directory, next);
      return entry.isFile() && entry.name.endsWith(".html") ? [next] : [];
    });
}

try {
  const originals = htmlFiles(source).sort();
  const generated = htmlFiles(output).sort();
  if (!originals.length) throw new Error("No 2019 source HTML found.");
  const all = [...new Set([...originals, ...generated])].sort();
  const sourceSet = new Set(originals);
  const outputSet = new Set(generated);
  const differences = all.filter(file =>
    !sourceSet.has(file) || !outputSet.has(file) ||
    !fs.readFileSync(path.join(source, file)).equals(fs.readFileSync(path.join(output, file)))
  );
  if (differences.length) {
    console.error(`${differences.length} missing, extra, or differing pages:`);
    differences.slice(0, 20).forEach(file => console.error(`  ${file}`));
    process.exitCode = 1;
  } else {
    console.log(`All ${originals.length} generated 2019 pages match the archive byte-for-byte.`);
  }
} catch (error) {
  console.error(`Verification failed: ${error.message}`);
  process.exitCode = 1;
}
