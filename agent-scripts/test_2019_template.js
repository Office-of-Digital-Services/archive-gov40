const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const cli = path.join(root, "prototype-2019/node_modules/@11ty/eleventy/cmd.cjs");
const pages = [
  "2019/01/index.html",
  "2019/07/25/index.html",
  "2019/01/07/executive-actions-on-emergency-preparedness/index.html",
];

test("page sources build independently, retain literal content, and use shared templates", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-2019-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });

  const originals = new Map();
  for (const page of pages) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    originals.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  assert.equal(fs.existsSync(path.join(fixture, "_site")), false);

  const build = () => spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const page of pages) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"), originals.get(page));
  }

  const changedPage = path.join(fixture, "pages", pages[0].replace(/\.html$/, ".liquid"));
  const literal = "<!-- {{ literal }} {% if literal %} -->\n";
  const source = fs.readFileSync(changedPage, "utf8");
  assert.match(source, /<title>/);
  assert.match(source, /<\/main>/);
  fs.writeFileSync(changedPage, source
    .replace("<title>", "<title>Edited ")
    .replace("</main>", `${literal}</main>`));
  const edited = originals.get(pages[0])
    .replace("<title>", "<title>Edited ")
    .replace("</main>", `${literal}</main>`);
  assert.notEqual(edited, originals.get(pages[0]));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", pages[0]), "utf8"), edited);
  for (const page of pages.slice(1)) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"), originals.get(page));
  }

  const header = path.join(fixture, "prototype-2019/_includes/header.liquid");
  const footer = path.join(fixture, "prototype-2019/_includes/footer.liquid");
  const oldHeader = 'aria-label="Google Custom Translate"';
  const newHeader = 'aria-label="Prototype translate"';
  const oldFooter = ">Conditions of Use</a>";
  const newFooter = ">Prototype Conditions</a>";
  for (const [file, before, after] of [[header, oldHeader, newHeader], [footer, oldFooter, newFooter]]) {
    const text = fs.readFileSync(file, "utf8");
    assert.equal(text.split(before).length, 2);
    fs.writeFileSync(file, text.replace(before, after));
  }
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const page of pages) {
    const original = page === pages[0] ? edited : originals.get(page);
    const expected = original.replace(oldHeader, newHeader).replace(oldFooter, newFooter);
    assert.notEqual(expected, original);
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"), expected);
  }

  fs.unlinkSync(changedPage);
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Stale generated page needs review before removal/);
});

test("untemplated pages copy unchanged and cannot collide with template output", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-untemplated-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });

  const template = path.join(fixture, "pages/2019/01/index.liquid");
  fs.mkdirSync(path.dirname(template), { recursive: true });
  fs.copyFileSync(path.join(root, "pages/2019/01/index.liquid"), template);
  const templateContent = fs.readFileSync(template, "utf8");
  const untemplated = path.join(fixture, "pages/notemplate");
  const copied = new Map([
    ["2019/07/25/index.html", Buffer.from("\uFEFF<html>\r\n{{ literal }} {% if literal %}\r\n</html>\r\n")],
    ["2020/example/index.html", Buffer.from("<html>Another year</html>\n")],
  ]);
  for (const [file, content] of copied) {
    const destination = path.join(untemplated, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, content);
  }
  fs.writeFileSync(path.join(untemplated, "README.md"), "Not an HTML page");

  const build = () => spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [file, content] of copied) {
    assert.deepEqual(fs.readFileSync(path.join(fixture, ".preview-2019", file)), content);
  }
  assert.equal(fs.existsSync(path.join(fixture, ".preview-2019/README.md")), false);

  const collision = path.join(untemplated, "2019/01/index.html");
  fs.mkdirSync(path.dirname(collision), { recursive: true });
  fs.writeFileSync(collision, "Conflicting page");
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Both a template and an untemplated page target/);
  fs.unlinkSync(collision);

  const changedPermalink = templateContent.replace(
    'permalink: "/2019/01/index.html"',
    'permalink: "/2020/example/index.html"',
  );
  assert.notEqual(changedPermalink, templateContent);
  fs.writeFileSync(template, changedPermalink);
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Both a template and an untemplated page target/);
  assert.deepEqual(
    fs.readFileSync(path.join(fixture, ".preview-2019/2020/example/index.html")),
    copied.get("2020/example/index.html"),
  );

  fs.writeFileSync(template, templateContent);
  fs.unlinkSync(path.join(untemplated, "2020/example/index.html"));
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Stale generated page needs review before removal/);

  fs.writeFileSync(path.join(untemplated, "2020/example/index.html"), copied.get("2020/example/index.html"));
  fs.unlinkSync(template);
  fs.unlinkSync(path.join(fixture, ".preview-2019/2019/01/index.html"));
  fs.rmdirSync(path.dirname(template));
  fs.rmdirSync(path.join(fixture, "pages/2019"));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [file, content] of copied) {
    assert.deepEqual(fs.readFileSync(path.join(fixture, ".preview-2019", file)), content);
  }
});

test("description defaults and overrides are rendered safely", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-descriptions-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const page = pages[2];
  const template = path.join(fixture, "pages", page.replace(/\.html$/, ".liquid"));
  fs.mkdirSync(path.dirname(template), { recursive: true });
  fs.copyFileSync(path.join(root, "pages", page.replace(/\.html$/, ".liquid")), template);
  const original = fs.readFileSync(template, "utf8");
  assert.match(original, /^description: /m);
  assert.doesNotMatch(original, /^short_description: /m);

  function build(description, shortDescription) {
    let fields = `description: ${JSON.stringify(description)}`;
    if (shortDescription !== undefined) fields += `\nshort_description: ${JSON.stringify(shortDescription)}`;
    fs.writeFileSync(template, original.replace(/^description: .*$/m, () => fields));
    const result = spawnSync(process.execPath, [
      cli, "--config=eleventy.config.js", "--quiet",
    ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const output = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
    const script = output.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(script);
    const schema = JSON.parse(script[1])["@graph"].find(item => item["@type"] === "WebPage");
    assert.ok(schema);
    return { output, script: script[1], short: schema.description };
  }

  const boundary = "🌲".repeat(160);
  let result = build(boundary);
  assert.equal(result.short, boundary);
  assert.ok(result.output.includes(`<meta name="description" content="${boundary}">`));

  result = build(`${boundary}🌲`);
  assert.equal(result.short, `${boundary}…`);
  const word = "a".repeat(155);
  result = build(`${word} longword`);
  assert.equal(result.short, `${word}…`);
  result = build(`${word}\tlongword`);
  assert.equal(result.short, `${word}…`);
  assert.ok(result.output.includes(`<meta property="og:description" content="${word}&#9;longword">`));

  result = build('A "quote" & <tag> content', 'Short "quote" & </script>');
  assert.equal(result.short, 'Short "quote" & </script>');
  assert.ok(result.output.includes('<meta name="description" content="Short &quot;quote&quot; &amp; &lt;/script&gt;">'));
  assert.ok(result.output.includes('<meta property="og:description" content="A &quot;quote&quot; &amp; &lt;tag&gt; content">'));
  assert.ok(result.output.includes('<meta name="twitter:description" content="A &quot;quote&quot; &amp; &lt;tag&gt; content">'));
  assert.ok(result.script.includes("\\u003c/script>"));

  result = build("Social description", "s".repeat(180));
  assert.equal(result.short, "s".repeat(180));
  result = build("Social description", "");
  assert.equal(result.short, "");

  fs.writeFileSync(template, original.replace(/^description: .*$/m, "description: 123"));
  const invalid = spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr + invalid.stdout, /Description must be a string/);
});
