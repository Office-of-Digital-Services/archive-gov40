const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const prettier = require("prettier");
const { equivalentHtml } = require("./formatting_equivalence");

const root = path.resolve(__dirname, "..");
const cli = path.join(root, "prototype-2019/node_modules/@11ty/eleventy/cmd.cjs");
const pages = [
  "2019/01/index.html",
  "2019/07/25/index.html",
  "2019/01/07/executive-actions-on-emergency-preparedness/index.html",
];

function installVerifier(fixture, originals) {
  const verifier = path.join(fixture, "agent-scripts/verify_2019_prototype.js");
  fs.mkdirSync(path.dirname(verifier), { recursive: true });
  fs.copyFileSync(path.join(root, "agent-scripts/verify_2019_prototype.js"), verifier);
  fs.copyFileSync(path.join(root, "agent-scripts/formatting_equivalence.js"),
    path.join(fixture, "agent-scripts/formatting_equivalence.js"));
  for (const [page, content] of originals) {
    const destination = path.join(fixture, "_site", page);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, content);
    const image = content.match(/<meta property="og:image" content="([^"]*)">/);
    if (image && new URL(image[1]).search) {
      const relative = new URL(image[1]).pathname.replace(/^\/archive\/gov40\//, "");
      const asset = path.join(fixture, "_site", relative);
      fs.mkdirSync(path.dirname(asset), { recursive: true });
      fs.copyFileSync(path.join(root, "_site", relative), asset);
    }
  }
  return () => spawnSync(process.execPath, [verifier], {
    cwd: fixture,
    encoding: "utf8",
    env: { ...process.env, NODE_PATH: [path.join(root, "node_modules"),
      path.join(root, "prototype-2019/node_modules"), process.env.NODE_PATH]
      .filter(Boolean).join(path.delimiter) },
  });
}

test("formatting comparison preserves meaningful content and whitespace", async () => {
  assert.equal(await equivalentHtml('<div id="test">Example</div>',
    '<div\n id="test"\n>Example</div>'), true);
  for (const [before, after] of [
    ["<p>A  B</p>", "<p>A B</p>"],
    ["<span>A</span> <span>B</span>", "<span>A</span><span>B</span>"],
    ['<div style="white-space: pre">A  B</div>', '<div style="white-space: pre">A B</div>'],
    ['<div style="white-space: pre"> </div>', '<div style="white-space: pre"></div>'],
    ["<pre>A\n\nB</pre>", "<pre>A\nB</pre>"],
    ["<textarea>A\n\nB</textarea>", "<textarea>A\nB</textarea>"],
    ["<script>let x = 1;\n</script>", "<script>let x=1;\n</script>"],
    ["<style>p { color: red; }</style>", "<style>p{color:red;}</style>"],
    ['<div id="one">A</div>', '<div id="two">A</div>'],
  ]) {
    assert.equal(await equivalentHtml(before, after), false, `${before} vs ${after}`);
  }
});

test("includes do not wrap a single render", () => {
  function check(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) check(file);
      else if (entry.isFile() && file.endsWith(".liquid")) {
        assert.doesNotMatch(fs.readFileSync(file, "utf8"), /^\s*{%-?\s*render\s+[^%]*-?%}\s*$/, file);
      }
    }
  }
  check(path.join(root, "prototype-2019/_includes"));
});

test("page sources build independently, retain literal content, and use shared templates", async t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-2019-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });

  const archived = new Map();
  for (const page of pages) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  assert.equal(fs.existsSync(path.join(fixture, "_site")), false);

  const build = () => spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  const verify = installVerifier(fixture, archived);
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  const originals = new Map();
  for (const page of pages) {
    const output = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
    assert.match(archived.get(page), /The SEO Framework by Sybre Waaijer/);
    assert.doesNotMatch(output, /<!--/);
    originals.set(page, output);
  }
  for (const page of pages.slice(0, 2)) {
    const output = originals.get(page);
    assert.match(output, /id="dashicons-css" href="\/wp-includes\/css\/dashicons\.min\.css\?ver=7\.1\.5"/);
    assert.match(output, /id="jquery-core-js" src="\/wp-includes\/js\/jquery\/jquery\.min\.js\?ver=3\.7\.1"/);
  }

  const metadataTemplate = path.join(fixture, "prototype-2019/_includes/metadata.liquid");
  const metadataSource = fs.readFileSync(metadataTemplate, "utf8");
  const metadataConfig = await prettier.resolveConfig(path.join(root, "prototype-2019/_includes/metadata.liquid"));
  fs.writeFileSync(metadataTemplate, await prettier.format(metadataSource, { ...metadataConfig, filepath: metadataTemplate }));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const page of pages) {
    const output = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
    const script = /<script type="application\/ld\+json">[\s\S]*?<\/script>/;
    const originalScript = originals.get(page).match(script)?.[0];
    assert.ok(originalScript);
    assert.equal(output.match(script)?.[0], originalScript);
  }
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  fs.writeFileSync(metadataTemplate, metadataSource);

  const formattedPage = path.join(fixture, "pages", pages[0].replace(/\.html$/, ".liquid"));
  const originalSource = fs.readFileSync(formattedPage, "utf8");
  const config = await prettier.resolveConfig(path.join(root, "pages", pages[0].replace(/\.html$/, ".liquid")));
  const unformattedSource = originalSource.replace("{% include '2019/head-opening.liquid' -%}",
    '{% include "2019/head-opening.liquid" -%}');
  assert.notEqual(unformattedSource, originalSource);
  const formattedSource = await prettier.format(unformattedSource, { ...config, filepath: formattedPage });
  assert.notEqual(formattedSource, unformattedSource);
  fs.writeFileSync(formattedPage, formattedSource);
  result = build();
  assert.equal(result.status, 0, result.stderr);
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  fs.writeFileSync(formattedPage, originalSource);
  result = build();
  assert.equal(result.status, 0, result.stderr);

  const article = path.join(fixture, ".preview-2019", pages[2]);
  const articleOutput = originals.get(pages[2]);
  assert.match(articleOutput, /id="divi-custom-script-js" src="\/wp-content\/themes\/Divi\/js\/scripts\.min\.js\?ver=4\.27\.9"/);
  assert.match(articleOutput, /id="et-divi-customizer-global-cached-inline-styles" href="\/wp-content\/et-cache\//);
  const wrappedScript = articleOutput.replace('id="divi-custom-script-js" src=', 'id="divi-custom-script-js"\n src=');
  assert.notEqual(wrappedScript, articleOutput);
  fs.writeFileSync(article, wrappedScript);
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  fs.writeFileSync(article, wrappedScript.replace("scripts.min.js?ver=4.27.9", "scripts.min.js?ver=wrong"));
  result = verify();
  assert.notEqual(result.status, 0);
  const footerBoundary = '</script>\n<script id="google-translate-caweb-js"';
  assert.ok(articleOutput.includes(footerBoundary));
  fs.writeFileSync(article, articleOutput.replace(footerBoundary, footerBoundary.replace("\n", "\n\n \t\n")));
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  fs.writeFileSync(article, articleOutput.replace(footerBoundary, footerBoundary.replace("\n", "")));
  result = verify();
  assert.notEqual(result.status, 0);
  fs.writeFileSync(article, articleOutput.replace("function googleTranslateElementInit() {\n",
    "function googleTranslateElementInit() {\n\n"));
  result = verify();
  assert.notEqual(result.status, 0);
  for (const replacement of [
    "/wrong/scripts.min.js?ver=4.27.9",
    "/wp-content/themes/Divi/js/scripts.min.js?ver=wrong",
  ]) {
    fs.writeFileSync(article, articleOutput.replace("/wp-content/themes/Divi/js/scripts.min.js?ver=4.27.9", replacement));
    result = verify();
    assert.notEqual(result.status, 0);
  }
  fs.writeFileSync(article, articleOutput);

  const generated = path.join(fixture, ".preview-2019", pages[0]);
  fs.writeFileSync(generated, `<!-- Google Tag Manager (noscript) -->\n${originals.get(pages[0])}`);
  result = verify();
  assert.notEqual(result.status, 0);
  fs.writeFileSync(generated, originals.get(pages[0]));

  const changedPage = path.join(fixture, "pages", pages[0].replace(/\.html$/, ".liquid"));
  const literal = "<!-- {{ literal }} {% if literal %} -->\n";
  const source = fs.readFileSync(changedPage, "utf8");
  assert.match(source, /^schema_breadcrumb_title: "January 2019"$/m);
  assert.match(source, /<\/main>/);
  fs.writeFileSync(changedPage, source
    .replace('schema_breadcrumb_title: "January 2019"', 'schema_breadcrumb_title: "Edited January 2019"')
    .replace("</main>", `${literal}</main>`));
  const edited = originals.get(pages[0])
    .replace('"position":2,"name":"January 2019"', '"position":2,"name":"Edited January 2019"')
    .replace("</main>", `${literal}</main>`);
  assert.notEqual(edited, originals.get(pages[0]));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", pages[0]), "utf8"), edited);
  for (const page of pages.slice(1)) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"), originals.get(page));
  }

  const metadata = path.join(fixture, "prototype-2019/_includes/metadata.liquid");
  const originalMetadata = fs.readFileSync(metadata, "utf8");
  const oldLocale = '<meta property="og:locale" content="en_US">';
  const newLocale = '<meta property="og:locale" content="en_CA">';
  assert.ok(originalMetadata.includes(oldLocale));
  fs.writeFileSync(metadata, originalMetadata.replace(oldLocale, newLocale));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const page of pages) {
    const original = page === pages[0] ? edited : originals.get(page);
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      original.replace(oldLocale, newLocale));
  }
  fs.writeFileSync(metadata, originalMetadata);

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

test("navigation links resolve from each page while non-navigation URLs stay unchanged", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-links-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = ["2019/01/index.html", "2019/10/page/3/index.html"];
  const relative = "../file%20name?q=one&amp;other=two#section";
  const examples = [
    `<a href="${relative}">Relative</a>`,
    '<a href="../empty?#">Empty query and fragment</a>',
    '<a href="#section">Fragment</a>',
    '<a href="?q=one">Query</a>',
    '<a href="/already/">Root</a>',
    '<a href="//example.test/path">Protocol-relative</a>',
    '<a href="https://example.test/path">External</a>',
    '<a href="mailto:test@example.test">Email</a>',
    '<img src="../image.png">',
    '<span>One</span> <span>Two</span>',
    '<pre>First\n\nSecond</pre>',
    '<textarea>First\n\nSecond</textarea>',
    '<style>.example {\n\n color: red;\n}</style>',
    '<script>const example = \'<a href="../script-only/">\';</script>',
  ].join("\n");
  const convertedExamples = page => {
    const resolve = href => {
      const url = new URL(href, `https://archive.invalid/${page}`);
      return url.href.slice(url.origin.length);
    };
    return examples.replace(relative, resolve(relative)).replace("../empty?#", resolve("../empty?#"));
  };
  const archived = new Map();
  for (const page of selected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const archive = fs.readFileSync(path.join(root, "_site", page), "utf8");
    archived.set(page, archive.replace("</main>", `${examples}</main>`));
    const template = fs.readFileSync(path.join(root, "pages", source), "utf8");
    fs.writeFileSync(destination, template.replace("</main>",
      `${convertedExamples(page)}</main>`));
  }
  const build = spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  assert.equal(build.status, 0, build.stderr);
  const verify = installVerifier(fixture, archived);
  let result = verify();
  assert.equal(result.status, 0, result.stderr);
  for (const page of selected) {
    const output = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
    assert.ok(output.includes(convertedExamples(page)));
    assert.ok(output.includes('<a href="/contact/">'));
  }
  const deepPage = path.join(fixture, ".preview-2019", selected[1]);
  const output = fs.readFileSync(deepPage, "utf8");
  assert.ok(output.includes('href="/2019/10/page/file%20name?q=one&amp;other=two#section"'));
  assert.ok(output.includes('href="/2019/10/page/empty?#"'));
  assert.ok(output.includes('href="/tag/budget/"'));
  for (const [before, after] of [
    ["<span>One</span> <span>Two</span>", "<span>One</span><span>Two</span>"],
    ["<pre>First\n\nSecond</pre>", "<pre>First\nSecond</pre>"],
    ["<textarea>First\n\nSecond</textarea>", "<textarea>First\nSecond</textarea>"],
    [".example {\n\n color: red;", ".example {\n color: red;"],
  ]) {
    assert.ok(output.includes(before));
    fs.writeFileSync(deepPage, output.replace(before, after));
    result = verify();
    assert.notEqual(result.status, 0);
  }
  fs.writeFileSync(deepPage, output.replace('href="/tag/budget/"', 'href="/wrong/"'));
  result = verify();
  assert.notEqual(result.status, 0);
});

test("shared footer retains variant scripts and their order", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-footer-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    "2019/01/page/6/index.html",
    pages[2],
    "2019/06/page/2/index.html",
    "2019/04/index.html",
    "2019/02/index.html",
    "2019/01/10/governor-newsom-proposes-2019-20-california-for-all-state-budget/index.html",
  ];
  const archived = new Map();
  for (const page of selected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  result = installVerifier(fixture, archived)();
  assert.equal(result.status, 0, result.stderr);
  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  const ids = [
    ["magnific-popup-js", "easypiechart-js", "salvattore-js", "caweb-module-extension-frontend-bundle-js",
      "caweb-external-custom-2-scripts-js", "caweb-external-custom-4-scripts-js"],
    ["divi-custom-script-js", "fitvids-js", "caweb-module-extension-frontend-bundle-js",
      "caweb-external-custom-2-scripts-js", "caweb-external-custom-3-scripts-js",
      "caweb-external-custom-4-scripts-js"],
    ["divi-custom-script-js", "fitvids-js", "easypiechart-js", "salvattore-js",
      "caweb-module-extension-frontend-bundle-js", "caweb-external-custom-2-scripts-js",
      "caweb-external-custom-4-scripts-js"],
    [], [], [],
  ];
  for (const [index, output] of outputs.entries()) {
    let previous = -1;
    for (const id of ids[index]) {
      const position = output.search(new RegExp(`<script\\s+id="${id}"`));
      assert.ok(position > previous, `${id} must be present in order`);
      previous = position;
    }
  }
  assert.doesNotMatch(outputs[0], /id="caweb-external-custom-3-scripts-js"/);
  assert.doesNotMatch(outputs[2], /id="caweb-external-custom-3-scripts-js"/);
  assert.match(outputs[1], /var et_pb_box_shadow_elements = \[\];\n\/\/# sourceURL=divi-custom-script-js-extra\n<\/script>/);
  assert.match(outputs[4], /<iframe name="votingFrame" frameborder="0" title="Google Translate Vote"><\/iframe>/);
  for (const index of [3, 5]) {
    assert.match(outputs[index], /<iframe name="votingFrame" frameborder="0"><\/iframe>/);
  }

  const assetIds = [
    "dashicons-css", "thickbox-css", "toc-screen-css", "toc-screen-inline-css",
    "thickbox-js-extra", "thickbox-js", "toc-front-js-extra", "toc-front-js",
  ];
  for (const output of outputs) {
    let previous = -1;
    for (const id of assetIds) {
      const marker = `id="${id}"`;
      assert.equal(output.split(marker).length, 2, id);
      const position = output.indexOf(marker);
      assert.ok(position > previous, id);
      previous = position;
    }
    assert.match(output, /"loadingAnimation":"https:\/\/www\.archive\.gov\.ca\.gov\/archive\/gov40\/wp-includes\/js\/thickbox\/loadingAnimation\.gif"/);
  }
  const assetEdits = [
    ["head-dashicons-thickbox.liquid", 'id="thickbox-css"', 'id="prototype-thickbox-css"'],
    ["head-toc-styles.liquid", 'id="toc-screen-css"', 'id="prototype-toc-screen-css"'],
    ["footer-thickbox-toc.liquid", 'id="thickbox-js"', 'id="prototype-thickbox-js"'],
  ];
  for (const [name, before, after] of assetEdits) {
    const file = path.join(fixture, "prototype-2019/_includes/2019", name);
    const source = fs.readFileSync(file, "utf8");
    assert.equal(source.split(before).length, 2);
    fs.writeFileSync(file, source.replace(before, after));
  }
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    const expected = assetEdits.reduce((output, [, before, after]) => output.replace(before, after), outputs[index]);
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"), expected);
  }
  for (const [name, before, after] of assetEdits) {
    const file = path.join(fixture, "prototype-2019/_includes/2019", name);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(after, before));
  }

  const shared = path.join(fixture, "prototype-2019/_includes/2019/footer-common-scripts.liquid");
  const original = fs.readFileSync(shared, "utf8");
  const before = 'id="caweb-service-tiles-script-js"';
  const after = 'id="prototype-service-tiles-script-js"';
  assert.equal(original.split(before).length, 2);
  fs.writeFileSync(shared, original.replace(before, after));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      index < 3 ? outputs[index].replace(before, after) : outputs[index]);
  }
  fs.writeFileSync(shared, original);
  const widget = path.join(fixture, "prototype-2019/_includes/2019/footer-translation-opening.liquid");
  const widgetSource = fs.readFileSync(widget, "utf8");
  const widgetText = "Your feedback will be used to help improve Google Translate";
  const editedWidgetText = "Prototype translation feedback";
  assert.equal(widgetSource.split(widgetText).length, 2);
  fs.writeFileSync(widget, widgetSource.replace(widgetText, editedWidgetText));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      outputs[index].replace(widgetText, editedWidgetText));
  }
});

test("shared Divi scripts retain page variants and remain editable", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-divi-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    "2019/01/index.html",
    pages[2],
    "2019/01/page/6/index.html",
    "2019/01/10/governor-newsom-proposes-2019-20-california-for-all-state-budget/index.html",
    "2019/07/06/governor-newsom-requests-presidential-emergency-declaration-for-direct-federal-assistance-for-earthquakes-near-ridgecrest/index.html",
  ];
  const archived = new Map();
  for (const page of selected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  result = installVerifier(fixture, archived)();
  assert.equal(result.status, 0, result.stderr);

  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  const expected = [
    ["divi-custom-script-js", "fitvids-js", "easypiechart-js", "salvattore-js",
      "caweb-module-extension-frontend-bundle-js"],
    ["divi-custom-script-js", "fitvids-js", "caweb-module-extension-frontend-bundle-js"],
    ["divi-custom-script-js", "fitvids-js", "magnific-popup-js"],
    ["divi-custom-script-js", "caweb-module-extension-frontend-bundle-js"],
    ["divi-custom-script-js", "fitvids-js", "caweb-module-extension-frontend-bundle-js"],
  ];
  const original = "var et_pb_box_shadow_elements = [];";
  const edited = "var et_pb_box_shadow_elements = [1];";
  for (const [index, output] of outputs.entries()) {
    const start = output.indexOf(original);
    assert.notEqual(start, -1, selected[index]);
    const scripts = [...output.slice(start).matchAll(/<script id="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(scripts.slice(0, expected[index].length), expected[index], selected[index]);
  }
  for (const output of outputs.slice(3)) {
    assert.match(output, /var et_pb_custom = [^\r\n]*;\nvar et_pb_box_shadow_elements = \[\];/);
  }

  const shared = path.join(fixture, "prototype-2019/_includes/2019/footer-divi-scripts.liquid");
  const text = fs.readFileSync(shared, "utf8");
  assert.equal(text.split(original).length, 2);
  fs.writeFileSync(shared, text.replace(original, edited));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      outputs[index].replace(original, edited));
  }
});

test("archive dropdown preserves selected months and shares its options", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-dropdown-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    "2019/01/page/2/index.html",
    "2019/02/page/3/index.html",
    "2019/03/index.html",
    "2019/07/24/governor-gavin-newsom-signs-bill-creating-safe-drinking-water-fund/index.html",
    "2019/01/10/governor-newsom-proposes-2019-20-california-for-all-state-budget/index.html",
  ];
  const archived = new Map();
  for (const page of selected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  result = installVerifier(fixture, archived)();
  assert.equal(result.status, 0, result.stderr);
  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  for (const [index, output] of outputs.slice(0, 4).entries()) {
    const dropdown = output.match(/<select id="wp-block-archives-2"[\s\S]*?<\/select>/);
    assert.ok(dropdown);
    assert.equal([...dropdown[0].matchAll(/<option\b/g)].length, 97);
    const selectedOptions = [...dropdown[0].matchAll(/<option value="([^"]*)" selected="selected">/g)];
    assert.equal(selectedOptions.length, index < 3 ? 1 : 0);
    if (index < 3) assert.equal(selectedOptions[0][1], `https://www.gov.ca.gov/2019/0${index + 1}/`);
  }
  assert.doesNotMatch(outputs[4], /id="wp-block-archives-2"/);

  const shared = path.join(fixture, "prototype-2019/_includes/2019/archive-month-dropdown.liquid");
  const original = fs.readFileSync(shared, "utf8");
  const before = "> February 2020 </option>";
  const after = "> Edited February 2020 </option>";
  assert.equal(original.split(before).length, 2);
  fs.writeFileSync(shared, original.replace(before, after));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      outputs[index].replace(before, after));
  }
  fs.writeFileSync(shared, original);
  const march = path.join(fixture, "pages", selected[2].replace(/\.html$/, ".liquid"));
  const marchSource = fs.readFileSync(march, "utf8");
  for (const [month, error] of [["2019/13", /Archive month must use YYYY\/MM/],
    ["1900/01", /Archive month is missing or duplicated: 1900\/01/]]) {
    fs.writeFileSync(march, marchSource.replace("selected_month: '2019/03'", `selected_month: '${month}'`));
    result = build();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr + result.stdout, error);
  }
});

test("shared head variants preserve CSS and stylesheet versions", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-head-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    "2019/12/13/governor-newsom-announces-appointments-17/index.html",
    "2019/06/25/ahead-of-implementation-date-of-new-gun-safety-policies-in-california-governor-newsom-and-state-leaders-reaffirm-commitment-to-ending-epidemic-of-gun-violence/index.html",
    "2019/01/page/6/index.html",
    "2019/06/page/2/index.html",
    "2019/06/page/3/index.html",
    "2019/06/page/4/index.html",
  ];
  const archived = new Map();
  for (const page of selected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  result = installVerifier(fixture, archived)();
  assert.equal(result.status, 0, result.stderr);
  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  const extraCss = "@media (min-width:981px){.et_pb_gutter.et_pb_gutters1 #left-area{width:75%}";
  assert.ok(!outputs[0].includes(extraCss));
  assert.ok(outputs[1].includes(extraCss));
  assert.match(outputs[2], /et-divi-customizer-global\.min\.51f95fbecee0\.css\?ver=1796952591/);
  assert.match(outputs[3], /et-divi-customizer-global\.min\.51f95fbecee0\.css\?ver=1796948584/);
  assert.match(outputs[4], /et-divi-customizer-global\.min\.51f95fbecee0\.css\?ver=1796948584/);
  assert.match(outputs[5], /et-divi-customizer-global\.min\.51f95fbecee0\.css\?ver=1797023698/);
  for (const output of outputs) {
    assert.equal(output.split("</head>").length, 2);
    assert.equal(output.split('id="et-divi-customizer-global-cached-inline-styles"').length, 2);
  }

  const edits = [
    ["head-shared-assets.liquid", 'id="wp-block-library-inline-css"', 'id="prototype-block-library-inline-css"'],
    ["head-archive-common.liquid", 'id="et-divi-customizer-global-cached-inline-styles"',
      'id="prototype-customizer-global-cached-inline-styles"'],
  ];
  for (const [name, before, after] of edits) {
    const file = path.join(fixture, "prototype-2019/_includes/2019", name);
    const source = fs.readFileSync(file, "utf8");
    assert.equal(source.split(before).length, 2);
    fs.writeFileSync(file, source.replace(before, after));
  }
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    let expected = outputs[index].replace(edits[0][1], edits[0][2]);
    if (index >= 2 && index <= 4) expected = expected.replace(edits[1][1], edits[1][2]);
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      expected);
  }
});

test("shared head opening preserves height and robots variants and page metadata", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-head-opening-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    pages[2],
    "2019/06/12/governor-newsom-statement-on-death-of-los-angeles-police-officer/index.html",
    pages[0],
  ];
  const archived = new Map();
  for (const page of selected) {
    const destination = path.join(fixture, "pages", page.replace(/\.html$/, ".liquid"));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", page.replace(/\.html$/, ".liquid")), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  result = installVerifier(fixture, archived)();
  assert.equal(result.status, 0, result.stderr);
  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  assert.match(outputs[0], /<html class="no-js" lang="en" style="height: 100%;"><head>/);
  assert.match(outputs[1], /<html class="no-js" lang="en"><head>/);
  const defaultRobots = '<meta name="robots" content="max-snippet:-1,max-image-preview:standard,max-video-preview:-1">';
  const noindexRobots = defaultRobots.replace('content="', 'content="noindex,');
  assert.ok(outputs[0].includes(defaultRobots));
  assert.ok(outputs[1].includes(defaultRobots));
  assert.ok(outputs[2].includes(noindexRobots));

  const opening = path.join(fixture, "prototype-2019/_includes/2019/head-opening.liquid");
  const source = fs.readFileSync(opening, "utf8");
  const title = "{% include 'metadata-title.liquid' -%}";
  const marker = '<meta name="shared-opening-test" content="yes">\n';
  assert.equal(source.split(title).length, 2);
  fs.writeFileSync(opening, source.replace(title, marker + title));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  const editedOutputs = [];
  for (const [index, page] of selected.entries()) {
    const output = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
    assert.equal(output.split(marker).length, 2);
    assert.equal(output.replace(marker, ""), outputs[index]);
    editedOutputs.push(output);
  }

  const archive = path.join(fixture, "pages", selected[2].replace(/\.html$/, ".liquid"));
  const archiveSource = fs.readFileSync(archive, "utf8");
  const variant = /({%-?\s*render\s+['"]2019\/head-open-sans-robots\.liquid['"]),\s*noindex:\s*true(\s*-?%})/g;
  assert.equal([...archiveSource.matchAll(variant)].length, 1);
  fs.writeFileSync(archive, archiveSource.replace(variant, "$1$2"));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    const expected = index === 2 ? editedOutputs[index].replace(noindexRobots, defaultRobots) : editedOutputs[index];
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"), expected);
  }
});

test("shared head prelude reaches each page variant", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-head-prelude-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    "2019/03/index.html",
    "2019/06/page/4/index.html",
    "2019/06/page/3/index.html",
    "2019/06/page/2/index.html",
    "2019/11/page/2/index.html",
  ];
  const archived = new Map();
  for (const page of selected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  result = installVerifier(fixture, archived)();
  assert.equal(result.status, 0, result.stderr);
  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  const before = "let jqueryParams=[]";
  const after = "let jqueryParams=[1]";
  for (const output of outputs) {
    assert.equal(output.split(before).length, 2);
    assert.equal(output.split('href="//static.addtoany.com"').length, 2);
    assert.equal(output.split('title="Governor of California » Feed"').length, 2);
  }
  const shared = path.join(fixture, "prototype-2019/_includes/2019/head-jquery-prefetch-and-feed.liquid");
  const source = fs.readFileSync(shared, "utf8");
  assert.equal(source.split(before).length, 2);
  fs.writeFileSync(shared, source.replace(before, after));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      outputs[index].replace(before, after));
  }
});

test("shared head styles preserve closing head variants", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-head-close-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    "2019/06/12/governor-newsom-statement-on-death-of-los-angeles-police-officer/index.html",
    pages[2],
    "2019/12/04/governor-newsom-and-governors-from-baja-california-states-re-establish-commission-of-the-californias/index.html",
    "2019/12/13/governor-newsom-announces-appointments-17/index.html",
    "2019/07/24/governor-gavin-newsom-signs-bill-creating-safe-drinking-water-fund/index.html",
    "2019/11/page/2/index.html",
  ];
  const archived = new Map();
  for (const page of selected) {
    const destination = path.join(fixture, "pages", page.replace(/\.html$/, ".liquid"));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", page.replace(/\.html$/, ".liquid")), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  result = installVerifier(fixture, archived)();
  assert.equal(result.status, 0, result.stderr);
  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  const heads = outputs.map(output => output.split("</head>")[0]);
  assert.match(heads[0], /<html class="no-js" lang="en"><head>/);
  assert.match(heads[1], /<html class="no-js" lang="en" style="height: 100%;"><head>/);
  assert.match(heads[0], /<style id="et-critical-inline-css"><\/style>/);
  assert.doesNotMatch(heads[0], /translate_http/);
  assert.doesNotMatch(heads[1], /id="et-critical-inline-css"/);
  assert.match(heads[1], /https:\/\/www\.gstatic\.com\/_\/translate_http\//);
  assert.match(heads[1], /https:\/\/translate\.googleapis\.com\/_\/translate_http\//);
  assert.match(heads[2], /<style id="et-critical-inline-css"><\/style>/);
  assert.match(heads[2], /https:\/\/www\.gstatic\.com\/_\/translate_http\//);
  assert.match(heads[2], /https:\/\/translate\.googleapis\.com\/_\/translate_http\//);
  assert.match(heads[1], /et-divi-customizer-global\.min\.51f95fbecee0\.css\?ver=1796948584/);
  assert.match(heads[3], /et-divi-customizer-global\.min\.51f95fbecee0\.css\?ver=1796952591/);
  assert.doesNotMatch(heads[3], /id="et-critical-inline-css"/);
  assert.match(heads[3], /https:\/\/www\.gstatic\.com\/_\/translate_http\//);

  const shared = path.join(fixture, "prototype-2019/_includes/2019/head-navigation-styles.liquid");
  const source = fs.readFileSync(shared, "utf8");
  const before = ".feedzy-rss-link-icon:after";
  const after = ".prototype-rss-link-icon:after";
  assert.equal(source.split(before).length, 2);
  fs.writeFileSync(shared, source.replace(before, after));
  const opening = path.join(fixture, "prototype-2019/_includes/2019/head-document-and-icons.liquid");
  const openingSource = fs.readFileSync(opening, "utf8");
  const openingBefore = '<meta name="Author" content="State of California">';
  const openingAfter = '<meta name="Author" content="Prototype">';
  assert.equal(openingSource.split(openingBefore).length, 2);
  fs.writeFileSync(opening, openingSource.replace(openingBefore, openingAfter));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      outputs[index].replace(before, after).replace(openingBefore, openingAfter));
  }

  const closing = path.join(fixture, "prototype-2019/_includes/2019/head-close-common.liquid");
  const closingSource = fs.readFileSync(closing, "utf8");
  const closingBefore = 'id="fit-vids-style"';
  const closingAfter = 'id="prototype-fit-vids-style"';
  assert.equal(closingSource.split(closingBefore).length, 2);
  fs.writeFileSync(closing, closingSource.replace(closingBefore, closingAfter));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    let expected = outputs[index].replace(before, after).replace(openingBefore, openingAfter);
    if (index < 4) expected = expected.replace(closingBefore, closingAfter);
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"), expected);
  }

  const page = path.join(fixture, "pages", selected[1].replace(/\.html$/, ".liquid"));
  const pageSource = fs.readFileSync(page, "utf8");
  const render = /({%-?\s*render\s+['"]2019\/head-close-common\.liquid['"])(\s*-?%})/g;
  assert.equal([...pageSource.matchAll(render)].length, 1);
  fs.writeFileSync(page, pageSource.replace(render, "$1, omit_translation_assets: true$2"));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  const head = fs.readFileSync(path.join(fixture, ".preview-2019", selected[1]), "utf8").split("</head>")[0];
  assert.doesNotMatch(head, /id="et-critical-inline-css"|translate_http/);
  assert.match(head, /id="prototype-fit-vids-style"/);
});

test("topic counts are shared across sidebar variants", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-topics-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const selected = [
    "2019/01/page/2/index.html",
    "2019/01/page/7/index.html",
    "2019/07/24/governor-gavin-newsom-signs-bill-creating-safe-drinking-water-fund/index.html",
    "2019/12/13/governor-newsom-announces-appointments-17/index.html",
    pages[2],
  ];
  const archived = new Map();
  for (const page of selected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    archived.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [cli, "--config=eleventy.config.js", "--quiet"], {
    cwd: path.join(fixture, "prototype-2019"), encoding: "utf8",
  });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  const verify = installVerifier(fixture, archived);
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  const outputs = selected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  for (const output of outputs) {
    assert.ok(output.includes('aria-label="Appointments (734 items)"'));
    assert.ok(output.includes('aria-label="Climate (720 items)"'));
  }
  const waterSizes = ["11.3541666667pt", "11.5pt", "11.28125pt", "11.3541666667pt", "11.3541666667pt"];
  for (const [index, output] of outputs.entries()) {
    assert.ok(output.includes(`tag-link-201 tag-link-position-19" style="font-size: ${waterSizes[index]};"`));
  }
  assert.ok(outputs[0].includes('value="https://www.gov.ca.gov/2019/01/" selected="selected"'));
  assert.ok(outputs[0].includes("var makeSpace = false;"));
  assert.doesNotMatch(outputs[3], /var makeSpace = false;/);

  const sidebar = path.join(fixture, "prototype-2019/_includes/2019/sidebar-opening.liquid");
  const originalSidebar = fs.readFileSync(sidebar, "utf8");
  const search = 'placeholder="Search News"';
  const changedSearch = 'placeholder="Search archive"';
  assert.equal(originalSidebar.split(search).length, 2);
  fs.writeFileSync(sidebar, originalSidebar.replace(search, changedSearch));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"),
      outputs[index].replace(search, changedSearch));
  }
  fs.writeFileSync(sidebar, originalSidebar);

  const data = path.join(fixture, "prototype-2019/_data/topic-counts.json");
  const counts = JSON.parse(fs.readFileSync(data, "utf8"));
  counts.appointments = 739;
  counts.climate = 721;
  fs.writeFileSync(data, JSON.stringify(counts));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  for (const [index, page] of selected.entries()) {
    const updated = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
    assert.equal(updated, outputs[index]
      .replace("Appointments (734 items)", "Appointments (739 items)")
      .replace("Climate (720 items)", "Climate (721 items)"));
  }
  const generated = path.join(fixture, ".preview-2019", selected[0]);
  const output = fs.readFileSync(generated, "utf8");
  fs.writeFileSync(generated, output.replace("Appointments (739 items)", "Appointments (738 items)"));
  assert.notEqual(verify().status, 0);

  counts.appointments = 0;
  fs.writeFileSync(data, JSON.stringify(counts));
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Invalid topic count for appointments/);
});

test("inlined fragments can be edited independently on their pages", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-inlined-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const affected = [
    "2019/05/22/tomorrow-governor-gavin-newsom-to-speak-at-sacramento-host-breakfast/index.html",
    "2019/05/page/3/index.html",
  ];
  for (const page of affected) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
  }
  const build = () => spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  const outputs = affected.map(page => fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8"));
  const template = path.join(fixture, "pages", affected[0].replace(/\.html$/, ".liquid"));
  const source = fs.readFileSync(template, "utf8");
  const before = '"page_id":"60166"';
  const after = '"page_id":"987654321"';
  assert.equal(source.split(before).length, 2);
  assert.ok(outputs.every(output => output.includes(before)));
  fs.writeFileSync(template, source.replace(before, after));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", affected[0]), "utf8"),
    outputs[0].replace(before, after));
  assert.equal(fs.readFileSync(path.join(fixture, ".preview-2019", affected[1]), "utf8"), outputs[1]);
});

test("article timestamps are shared by metadata and JSON-LD", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-timestamps-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const missingImageFields = "2019/06/05/governor-newsom-issues-executive-order-to-support-schools-impacted-by-wildfires/index.html";
  for (const page of [pages[0], pages[2], missingImageFields]) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
  }
  const template = path.join(fixture, "pages", pages[2].replace(/\.html$/, ".liquid"));
  const original = fs.readFileSync(template, "utf8");
  const published = "2021-04-02T18:24:37-07:00";
  const modified = "2024-12-31T23:59:59+00:00";
  const breadcrumbs = [
    { url: "https://example.test/one/", name: 'Category "one"' },
    { url: "https://example.test/two/", name: "Category <two>" },
  ];
  const author = 'Author "Example" <editor>';
  fs.writeFileSync(template, original
    .replace(/^published_time: .*$/m, `published_time: "${published}"`)
    .replace(/^modified_time: .*$/m, `modified_time: "${modified}"`)
    .replace(/^schema_breadcrumbs: .*$/m, `schema_breadcrumbs: ${JSON.stringify(breadcrumbs)}`)
    .replace(/^schema_author_id: .*$/m, match => `${match}\nschema_author_name: ${JSON.stringify(author)}`));
  const missingFieldsTemplate = path.join(fixture, "pages", missingImageFields.replace(/\.html$/, ".liquid"));
  const missingFieldsSource = fs.readFileSync(missingFieldsTemplate, "utf8");
  fs.writeFileSync(missingFieldsTemplate, missingFieldsSource.replace(/^image_path: .*$/m,
    match => `${match}\nimage_alt: "New alt"\nimage_width: 640\nimage_height: 480`));
  const listingTemplate = path.join(fixture, "pages", pages[0].replace(/\.html$/, ".liquid"));
  const listingSource = fs.readFileSync(listingTemplate, "utf8");
  fs.writeFileSync(listingTemplate, listingSource
    .replace(/^schema_breadcrumb_title: .*$/m, 'schema_breadcrumb_title: "Custom archive"')
    .replace(/^title: .*$/m, match => `${match}\ndescription: "Archive description"`));
  const build = () => spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  const article = fs.readFileSync(path.join(fixture, ".preview-2019", pages[2]), "utf8");
  assert.ok(article.includes(`<meta property="article:published_time" content="${published}">`));
  assert.ok(article.includes(`<meta property="article:modified_time" content="${modified}">`));
  const graph = JSON.parse(article.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
  const schema = graph.find(item => item["@type"] === "WebPage");
  assert.equal(schema.datePublished, published);
  assert.equal(schema.dateModified, modified);
  assert.equal(schema.author.name, author);
  assert.deepEqual(schema.breadcrumb.itemListElement.slice(1, -1), breadcrumbs.map((breadcrumb, index) => ({
    "@type": "ListItem", position: index + 2, item: breadcrumb.url, name: breadcrumb.name,
  })));
  assert.equal(schema.breadcrumb.itemListElement.at(-1).position, 4);
  assert.ok(article.includes("\\u003c"));
  const listing = fs.readFileSync(path.join(fixture, ".preview-2019", pages[0]), "utf8");
  assert.doesNotMatch(listing, /article:(?:published|modified)_time|"datePublished"|"dateModified"/);
  assert.ok(listing.includes('<meta name="description" content="Archive description">'));
  const listingGraph = JSON.parse(listing.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
  const listingSchema = listingGraph.find(item => item["@type"] === "CollectionPage");
  assert.equal(listingSchema.description, "Archive description");
  assert.equal(listingSchema.breadcrumb.itemListElement.at(-1).name, "Custom archive");
  const addedFields = fs.readFileSync(path.join(fixture, ".preview-2019", missingImageFields), "utf8");
  assert.ok(addedFields.includes('<meta property="og:image:alt" content="New alt">'));
  assert.ok(addedFields.includes('<meta name="twitter:image:alt" content="New alt">'));
  assert.ok(addedFields.includes('<meta property="og:image:width" content="640">'));
  assert.ok(addedFields.includes('<meta property="og:image:height" content="480">'));

  fs.writeFileSync(template, original.replace(/^published_time: .*$/m, "published_time: 123"));
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Metadata must be a string/);

  fs.writeFileSync(template, original.replace(/^schema_breadcrumbs: .*$/m, "schema_breadcrumbs: null"));
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Schema breadcrumbs must be an array/);

  const invalidKind = original.replace(/kind:\s*(["'])article\1/, "kind: 'invalid'");
  assert.notEqual(invalidKind, original);
  fs.writeFileSync(template, invalidKind);
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Metadata kind must be article or archive/);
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
  assert.match(invalid.stderr + invalid.stdout, /Metadata must be a string/);
});

test("pagination links use optional paths and the canonical base", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-pagination-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const paginationPages = [
    pages[0],
    "2019/10/page/3/index.html",
    "2019/02/page/6/index.html",
    pages[1],
  ];
  const originals = new Map();
  for (const page of paginationPages) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    originals.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  const siteFile = path.join(fixture, "prototype-2019/_data/site.json");
  const site = JSON.parse(fs.readFileSync(siteFile, "utf8"));
  function checkPagination(base) {
    for (const page of paginationPages) {
      const output = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
      for (const rel of ["prev", "next"]) {
        const pattern = new RegExp(`<link rel="${rel}" href="([^"]*)">`, "g");
        const before = [...originals.get(page).matchAll(pattern)];
        const after = [...output.matchAll(pattern)];
        assert.equal(after.length, before.length);
        if (before.length) {
          const route = new URL(before[0][1]).pathname.slice(1);
          assert.equal(after[0][1], new URL(route, base).href);
        }
      }
    }
  }
  let result = build();
  assert.equal(result.status, 0, result.stderr);
  checkPagination(site.canonicalBaseUrl);
  const verify = installVerifier(fixture, originals);
  result = verify();
  assert.equal(result.status, 0, result.stderr);

  const changedBase = "https://canonical.example.test/archive/gov40/";
  fs.writeFileSync(siteFile, JSON.stringify({ ...site, canonicalBaseUrl: changedBase }));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  checkPagination(changedBase);
  result = verify();
  assert.equal(result.status, 0, result.stderr);

  const generated = path.join(fixture, ".preview-2019", paginationPages[1]);
  const output = fs.readFileSync(generated, "utf8");
  fs.writeFileSync(generated, output.replace(
    '<link rel="next" href="https://canonical.example.test/archive/gov40/2019/10/page/4/">',
    '<link rel="next" href="https://incorrect.example/">',
  ));
  result = verify();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /differing pages/);
  fs.writeFileSync(generated, output);

  const template = path.join(fixture, "pages", pages[1].replace(/\.html$/, ".liquid"));
  const original = fs.readFileSync(template, "utf8");
  fs.writeFileSync(template, original.replace(/^title: .*$/m, match =>
    `${match}\nprevpage: "/2019/07/"\nnextpage: "/2019/07/page/2/"`));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  const added = fs.readFileSync(path.join(fixture, ".preview-2019", pages[1]), "utf8");
  assert.ok(added.includes(`<link rel="prev" href="${changedBase}2019/07/">`));
  assert.ok(added.includes(`<link rel="next" href="${changedBase}2019/07/page/2/">`));

  for (const invalid of ["", "//outside.example/page/", "/2019/07/?page=2"]) {
    fs.writeFileSync(template, original.replace(/^title: .*$/m, match =>
      `${match}\nnextpage: ${JSON.stringify(invalid)}`));
    result = build();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr + result.stdout, /URL path must be absolute/);
  }
});

test("canonical page URLs use the shared base without changing unrelated URLs", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-urls-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const urlPages = [
    pages[0],
    pages[1],
    "2019/01/31/asylum-seekers-and-refugees/index.html",
    pages[2],
    "2019/06/05/governor-newsom-issues-executive-order-to-support-schools-impacted-by-wildfires/index.html",
    "2019/06/09/statement-on-budget-conference-committee/index.html",
    "2019/12/13/governor-newsom-announces-appointments-17/index.html",
  ];
  const originals = new Map();
  for (const page of urlPages) {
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
  const siteFile = path.join(fixture, "prototype-2019/_data/site.json");
  const site = JSON.parse(fs.readFileSync(siteFile, "utf8"));

  function checkUrls(base) {
    for (const page of urlPages) {
      const output = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
      const expected = new URL(page.replace(/index\.html$/, ""), base).href;
      const originalImage = originals.get(page).match(/<meta property="og:image" content="([^"]*)">/)[1];
      const imagePath = new URL(originalImage).pathname.replace(/^\/archive\/gov40\//, "");
      const image = new URL(imagePath, base).href;
      assert.ok(output.includes(`<meta property="og:image" content="${image}">`));
      assert.ok(output.includes(`<meta name="twitter:image" content="${image}">`));
      for (const [attribute, name] of [["property", "og:image:alt"], ["name", "twitter:image:alt"]]) {
        const pattern = new RegExp(`<meta ${attribute}="${name}" content="[^"]*">`);
        assert.equal(output.match(pattern)?.[0], originals.get(page).match(pattern)?.[0]);
      }
      if (page.includes("support-schools-impacted-by-wildfires")) {
        assert.doesNotMatch(output, /<meta property="og:image:(?:width|height|alt)"/);
      }
      if (page === pages[2]) {
        assert.ok(output.includes('<meta property="og:image:width" content="4281">'));
        assert.ok(output.includes('<meta property="og:image:height" content="2843">'));
      }
      const canonical = [...output.matchAll(/<link rel="canonical" href="([^"]*)">/g)];
      assert.equal(canonical.length, 1);
      assert.equal(canonical[0][1], expected);
      assert.ok(output.includes(`<meta property="og:url" content="${expected}">`));
      const script = output.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
      const graph = JSON.parse(script)["@graph"];
      const schema = graph.find(item => item["@type"] === "WebPage" || item["@type"] === "CollectionPage");
      assert.equal(schema["@id"], expected);
      assert.equal(schema.url, expected);
      const website = graph.find(item => item["@type"] === "WebSite");
      assert.equal(website.url, "https://www.gov.ca.gov/");
      const embeds = [...output.matchAll(/<link\s+rel="alternate"\s+title="oEmbed \((JSON|XML)\)"[^>]*href="([^"]*)"\s*>/g)];
      if (schema["@type"] === "WebPage") {
        assert.equal(schema.potentialAction.target, expected);
        assert.equal(embeds.length, 2);
        for (const [, format, href] of embeds) {
          const url = new URL(href.replace(/&amp;/g, "&"));
          assert.equal(url.origin + url.pathname, "https://www.gov.ca.gov/wp-json/oembed/1.0/embed");
          assert.equal(url.searchParams.get("url"), expected);
          if (format === "XML") assert.equal(url.searchParams.get("format"), "xml");
        }
      } else {
        assert.equal(embeds.length, 0);
      }
    }
  }

  let result = build();
  assert.equal(result.status, 0, result.stderr);
  checkUrls(site.canonicalBaseUrl);
  const verify = installVerifier(fixture, originals);
  result = verify();
  assert.equal(result.status, 0, result.stderr);

  const changedBase = "https://canonical.example.test/archive/gov40/";
  fs.writeFileSync(siteFile, JSON.stringify({ ...site, canonicalBaseUrl: changedBase }));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  checkUrls(changedBase);
  result = verify();
  assert.equal(result.status, 0, result.stderr);

  const articleOutput = path.join(fixture, ".preview-2019", urlPages[2]);
  const output = fs.readFileSync(articleOutput, "utf8");
  const expected = new URL(urlPages[2].replace(/index\.html$/, ""), changedBase).href;
  fs.writeFileSync(articleOutput, output.replace(
    `<meta property="og:url" content="${expected}">`,
    '<meta property="og:url" content="https://incorrect.example/">',
  ));
  result = verify();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /differing pages/);
  fs.writeFileSync(articleOutput, output);

  const resizedOutput = path.join(fixture, ".preview-2019", pages[2]);
  const resized = fs.readFileSync(resizedOutput, "utf8");
  fs.writeFileSync(resizedOutput, resized.replace('og:image:width" content="4281"', 'og:image:width" content="1"'));
  result = verify();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /differing pages/);
  fs.writeFileSync(resizedOutput, resized);

  const imagePages = [pages[2], urlPages[6]];
  const templateSources = new Map();
  for (const page of imagePages) {
    const template = path.join(fixture, "pages", page.replace(/\.html$/, ".liquid"));
    const source = fs.readFileSync(template, "utf8");
    templateSources.set(template, source);
    fs.writeFileSync(template, source
      .replace(/^image_path: .*$/m, 'image_path: "/wp-content/uploads/a&b.jpg"')
      .replace(/^image_alt: .*$/m, `image_alt: ${JSON.stringify('A "quote" & <tag>')}`)
      .replace(/^image_width: .*$/m, "image_width: 640")
      .replace(/^image_height: .*$/m, "image_height: 480"));
  }
  result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const page of imagePages) {
    const edited = fs.readFileSync(path.join(fixture, ".preview-2019", page), "utf8");
    const image = `${changedBase}wp-content/uploads/a&amp;b.jpg`;
    assert.ok(edited.includes(`<meta property="og:image" content="${image}">`));
    assert.ok(edited.includes(`<meta name="twitter:image" content="${image}">`));
    assert.ok(edited.includes('<meta property="og:image:width" content="640">'));
    assert.ok(edited.includes('<meta property="og:image:height" content="480">'));
    for (const tag of ['property="og:image:alt"', 'name="twitter:image:alt"']) {
      assert.ok(edited.includes(`<meta ${tag} content="A &quot;quote&quot; &amp; &lt;tag&gt;">`));
    }
  }
  const editedTemplate = path.join(fixture, "pages", pages[2].replace(/\.html$/, ".liquid"));
  fs.writeFileSync(editedTemplate, templateSources.get(editedTemplate).replace(/^image_width: .*$/m, "image_width: 0"));
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Image dimensions must be positive integers/);

  fs.writeFileSync(editedTemplate, templateSources.get(editedTemplate)
    .replace(/^image_path: .*$/m, 'image_path: "//outside.example/image.jpg"'));
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /URL path must be absolute/);
  fs.writeFileSync(editedTemplate, templateSources.get(editedTemplate));

  fs.writeFileSync(siteFile, JSON.stringify({ ...site, canonicalBaseUrl: "https://canonical.example.test/missing-slash" }));
  result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Canonical base URL must be an HTTP/);
});

test("titles retain headings while metadata normalizes en dashes", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "gov40-titles-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "prototype-2019"), path.join(fixture, "prototype-2019"), {
    recursive: true,
    filter: source => path.basename(source) !== "node_modules",
  });
  const titlePages = [
    "2019/08/20/governor-newsom-announces-appointments-8-20-19-1/index.html",
    "2019/08/20/governor-newsom-announces-appointments-8-20-19-2/index.html",
    "2019/10/07/tomorrow-governor-gavin-newsom-launches-statewide-rent-and-housing-tour-in-oakland-with-signing-of-ab-1482-nations-strongest-statewide-renter-protections/index.html",
    pages[0],
  ];
  const originals = new Map();
  for (const page of titlePages) {
    const source = page.replace(/\.html$/, ".liquid");
    const destination = path.join(fixture, "pages", source);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, "pages", source), destination);
    originals.set(page, fs.readFileSync(path.join(root, "_site", page), "utf8"));
  }
  const build = () => spawnSync(process.execPath, [
    cli, "--config=eleventy.config.js", "--quiet",
  ], { cwd: path.join(fixture, "prototype-2019"), encoding: "utf8" });
  let result = build();
  assert.equal(result.status, 0, result.stderr);

  const changed = titlePages[2];
  const original = originals.get(changed);
  const outputPath = path.join(fixture, ".preview-2019", changed);
  const output = fs.readFileSync(outputPath, "utf8");
  const heading = original.match(/<h1 class="page-title">([\s\S]*?)<\/h1>/)[0];
  assert.ok(output.includes(heading));
  const oldTitle = original.match(/<title>([\s\S]*?)<\/title>/)[1];
  assert.ok(oldTitle.includes("–"));
  const normalizedTitle = oldTitle.replace(/–/g, "-");
  assert.ok(output.includes(`<title>${normalizedTitle}</title>`));
  assert.ok(output.includes(`<meta property="og:title" content="${normalizedTitle}">`));
  assert.ok(output.includes(`<meta name="twitter:title" content="${normalizedTitle}">`));
  const changedScript = output.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const changedSchema = JSON.parse(changedScript)["@graph"].find(item => item["@type"] === "WebPage");
  assert.equal(changedSchema.name, normalizedTitle);
  assert.equal(changedSchema.breadcrumb.itemListElement.at(-1).name,
    normalizedTitle.replace(/ \| Governor of California$/, ""));

  const verify = installVerifier(fixture, originals);
  result = verify();
  assert.equal(result.status, 0, result.stderr);
  fs.writeFileSync(outputPath, output.replace(heading, heading.replace("–", "-")));
  result = verify();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /differing pages/);
  fs.writeFileSync(outputPath, output);

  const template = path.join(fixture, "pages", titlePages[0].replace(/\.html$/, ".liquid"));
  const source = fs.readFileSync(template, "utf8");
  const newTitle = 'A\u00a0Title – <unsafe> & "quotes"';
  fs.writeFileSync(template, source.replace(/^title: .*$/m, () => `title: ${JSON.stringify(newTitle)}`));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  const edited = fs.readFileSync(path.join(fixture, ".preview-2019", titlePages[0]), "utf8");
  assert.ok(edited.includes('<h1 class="page-title">A&nbsp;Title – &lt;unsafe&gt; &amp; "quotes"</h1>'));
  assert.ok(edited.includes('<title>A Title - &lt;unsafe&gt; &amp; "quotes" | Governor of California</title>'));
  const social = 'A Title - &lt;unsafe&gt; &amp; &quot;quotes&quot; | Governor of California';
  assert.ok(edited.includes(`<meta property="og:title" content="${social}">`));
  assert.ok(edited.includes(`<meta name="twitter:title" content="${social}">`));
  const script = edited.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.ok(script.includes("\\u003cunsafe>"));
  const schema = JSON.parse(script)["@graph"].find(item => item["@type"] === "WebPage");
  assert.equal(schema.name, 'A Title - <unsafe> & "quotes" | Governor of California');
  assert.equal(schema.breadcrumb.itemListElement.at(-1).name, 'A Title - <unsafe> & "quotes"');

  const archiveTemplate = path.join(fixture, "pages", titlePages[3].replace(/\.html$/, ".liquid"));
  const archiveSource = fs.readFileSync(archiveTemplate, "utf8");
  fs.writeFileSync(archiveTemplate, archiveSource.replace(/^title: .*$/m, 'title: "Custom – archive"'));
  result = build();
  assert.equal(result.status, 0, result.stderr);
  const archiveOutput = fs.readFileSync(path.join(fixture, ".preview-2019", titlePages[3]), "utf8");
  const archiveScript = archiveOutput.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const archiveSchema = JSON.parse(archiveScript)["@graph"].find(item => item["@type"] === "CollectionPage");
  assert.equal(archiveSchema.name, "Custom - archive | Governor of California");
  assert.equal(archiveSchema.breadcrumb.itemListElement.at(-1).name, "January 2019");
});
