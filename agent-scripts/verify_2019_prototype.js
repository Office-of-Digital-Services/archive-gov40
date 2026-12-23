const fs = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { equivalentHtml } = require("./formatting_equivalence");

const source = path.resolve(__dirname, "../_site/2019");
const output = path.resolve(__dirname, "../.preview-2019/2019");
const { canonicalBaseUrl } = require("../prototype-2019/_data/site.json");
const topicCounts = require("../prototype-2019/_data/topic-counts.json");
const imageDimensions = new Map();
let imageDimensionsFromData;

function htmlFiles(directory, relative = "") {
  return fs.readdirSync(path.join(directory, relative), { withFileTypes: true })
    .flatMap(entry => {
      const next = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink: ${next}`);
      if (entry.isDirectory()) return htmlFiles(directory, next);
      return entry.isFile() && entry.name.endsWith(".html") ? [next] : [];
    });
}

function replaceOnce(content, before, after, file) {
  const index = content.indexOf(before);
  if (index === -1 || content.indexOf(before, index + before.length) !== -1) {
    throw new Error(`Unexpected archived metadata in ${file}: ${before.slice(0, 120)}`);
  }
  return content.slice(0, index) + after + content.slice(index + before.length);
}

function replaceCount(content, before, after, count, file) {
  const parts = content.split(before);
  if (parts.length !== count + 1) {
    throw new Error(`Unexpected number of archived URL references in ${file}: ${before}`);
  }
  return parts.join(after);
}

function normalizeArchiveUrls(html, file) {
  const relative = file.split(path.sep).join("/");
  if (!relative.endsWith("index.html")) throw new Error(`Unexpected archive page path: ${file}`);
  const route = `2019/${relative.slice(0, -"index.html".length)}`;
  const base = new URL(canonicalBaseUrl);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password ||
      base.search || base.hash || !base.pathname.endsWith("/")) {
    throw new Error("Canonical base URL must be an HTTP(S) URL ending in /, without credentials, query, or fragment.");
  }
  const canonical = new URL(route, base).href;
  const attribute = canonical.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const pagination = [...html.matchAll(/<link rel="(prev|next)" href="([^"]*)">/g)];
  const seen = new Set();
  for (const [tag, rel, href] of pagination) {
    const target = new URL(href);
    if (seen.has(rel) || target.origin !== "https://www.gov.ca.gov" ||
        !target.pathname.startsWith("/2019/") || target.search || target.hash) {
      throw new Error(`Unexpected archived pagination link in ${file}: ${tag}`);
    }
    seen.add(rel);
    const url = new URL(target.pathname.slice(1), base).href.replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    html = replaceOnce(html, tag, `<link rel="${rel}" href="${url}">`, file);
  }
  const legacy = `https://www.archive.gov.ca.gov/archive/gov40/${route}`;
  const live = `https://www.gov.ca.gov/${route}`;
  const oldOg = `<meta property="og:url" content="${legacy}">`;
  const oldCanonical = `<link rel="canonical" href="${legacy}">`;
  const newCanonical = `<link rel="canonical" href="${attribute}">`;
  const hadCanonical = html.includes(oldCanonical);
  if (hadCanonical) {
    html = replaceOnce(html, oldCanonical, newCanonical, file);
  } else {
    if (html.includes('<link rel="canonical"')) throw new Error(`Unexpected canonical link in ${file}`);
    html = replaceOnce(html, oldOg, `${newCanonical}\n${oldOg}`, file);
  }
  html = replaceOnce(html, oldOg, `<meta property="og:url" content="${attribute}">`, file);

  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (scripts.length !== 1) throw new Error(`Unexpected JSON-LD script count in ${file}`);
  const script = scripts[0];
  const graph = JSON.parse(script[1])["@graph"];
  const page = graph.find(node => node["@type"] === "WebPage" || node["@type"] === "CollectionPage");
  if (!page || page["@id"] !== live || page.url !== live) {
    throw new Error(`Unexpected structured page URL in ${file}`);
  }
  const article = page["@type"] === "WebPage";
  if (article !== hadCanonical || (article && page.potentialAction?.target !== live)) {
    throw new Error(`Unexpected canonical or structured page target in ${file}`);
  }
  const json = replaceCount(script[1], JSON.stringify(live), JSON.stringify(canonical), article ? 3 : 2, file);
  html = replaceOnce(html, script[0], script[0].replace(script[1], json), file);
  return replaceCount(html, encodeURIComponent(live), encodeURIComponent(canonical), article ? 2 : 0, file);
}

function normalizeTitleMetadata(html, file) {
  const match = html.match(/<title>([\s\S]*?)<\/title>/);
  if (!match) throw new Error(`Missing title in ${file}`);
  const title = match[1];
  if (!title.includes("–")) return html;
  const suffix = " | Governor of California";
  if (!title.endsWith(suffix) || /[&"\\]/.test(title)) {
    throw new Error(`Title metadata needs review before verification: ${file}`);
  }
  const normalized = title.replace(/–/g, "-");
  const base = title.slice(0, -suffix.length);
  const normalizedBase = normalized.slice(0, -suffix.length);
  for (const [before, after] of [
    [`<title>${title}</title>`, `<title>${normalized}</title>`],
    [`<meta property="og:title" content="${title}">`, `<meta property="og:title" content="${normalized}">`],
    [`<meta name="twitter:title" content="${title}">`, `<meta name="twitter:title" content="${normalized}">`],
    [`"name":${JSON.stringify(title)}`, `"name":${JSON.stringify(normalized)}`],
  ]) {
    html = replaceOnce(html, before, after, file);
  }
  if (html.includes('<h1 class="page-title">')) {
    html = replaceOnce(html, `"name":${JSON.stringify(base)}`, `"name":${JSON.stringify(normalizedBase)}`, file);
  }
  return html;
}

function normalizeImageMetadata(html, file) {
  const match = html.match(/<meta property="og:image" content="([^"]*)">/);
  if (!match) throw new Error(`Missing Open Graph image in ${file}`);
  const original = new URL(match[1]);
  const prefix = "/archive/gov40/";
  if (original.origin !== "https://www.archive.gov.ca.gov" || !original.pathname.startsWith(prefix) ||
      original.hash || (original.search && original.search !== "?resize=2880,1800")) {
    throw new Error(`Unexpected archived image URL in ${file}: ${match[1]}`);
  }
  const relative = original.pathname.slice(prefix.length);
  const image = new URL(relative, canonicalBaseUrl).href
    .replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  html = replaceOnce(html, match[0], `<meta property="og:image" content="${image}">`, file);
  html = replaceOnce(html, `<meta name="twitter:image" content="${match[1]}">`,
    `<meta name="twitter:image" content="${image}">`, file);
  if (original.search) {
    const imageRoot = path.resolve(__dirname, "../_site");
    const imageFile = path.resolve(imageRoot, decodeURIComponent(relative));
    if (!imageFile.startsWith(imageRoot + path.sep)) throw new Error(`Invalid image path in ${file}`);
    if (!imageDimensions.has(imageFile)) imageDimensions.set(imageFile, imageDimensionsFromData(fs.readFileSync(imageFile)));
    const { width, height } = imageDimensions.get(imageFile) ?? {};
    if (!width || !height) throw new Error(`Missing image dimensions in ${file}`);
    html = replaceOnce(html, '<meta property="og:image:width" content="2880">',
      `<meta property="og:image:width" content="${width}">`, file);
    html = replaceOnce(html, '<meta property="og:image:height" content="1800">',
      `<meta property="og:image:height" content="${height}">`, file);
  }
  return html;
}

function removeArchiveComments(html, file) {
  for (const pattern of [
    /^<!-- The SEO Framework by Sybre Waaijer -->\r?\n/gm,
    /^<!-- \/ The SEO Framework by Sybre Waaijer \| [\d.]+ms meta \| [\d.]+ms boot -->\r?\n/gm,
  ]) {
    const matches = [...html.matchAll(pattern)];
    if (matches.length !== 1) throw new Error(`Unexpected SEO Framework comments in ${file}`);
    html = replaceOnce(html, matches[0][0], "", file);
  }
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

function replaceNavigationTags(html, replaceTag) {
  return html.replace(
    /<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<a(?:rea)?\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi,
    tag => /^<a(?:rea)?\b/i.test(tag) ? replaceTag(tag) : tag,
  );
}

function normalizeNavigationLinks(html, file) {
  const relative = file.split(path.sep).join("/");
  const page = new URL(`/2019/${relative}`, "https://archive.invalid");
  return replaceNavigationTags(html, tag =>
    tag.replace(/(\s+href\s*=\s*)(["'])(.*?)\2/is, (attribute, prefix, quote, href) => {
      if (!href || /^[/?#]/.test(href) || /^[a-z][a-z\d+.-]*:/i.test(href)) return attribute;
      if (/&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]+);/i.test(href.replace(/&amp;/gi, ""))) {
        throw new Error(`Navigation href needs entity review in ${file}: ${href}`);
      }
      const target = new URL(href, page);
      if (target.origin !== page.origin) throw new Error(`Unexpected navigation target in ${file}: ${href}`);
      return `${prefix}${quote}${target.href.slice(target.origin.length)}${quote}`;
    }),
  );
}

function normalizeTopicCounts(html, file) {
  const template = path.resolve(__dirname, "../pages/2019", file.replace(/\.html$/, ".liquid"));
  if (!fs.existsSync(template)) return html;
  return replaceNavigationTags(html, tag => {
    if (!/^<a\b/i.test(tag) || !/\sclass="[^"]*\btag-cloud-link\b[^"]*"/i.test(tag)) return tag;
    const href = tag.match(/\shref="\/tag\/([^/"]+)\/"/i);
    const label = tag.match(/(\saria-label="[^"]* \()\d+( items?\)")/i);
    const count = href && topicCounts[href[1]];
    if (!href || !label || !Object.hasOwn(topicCounts, href[1]) || !Number.isSafeInteger(count) || count <= 0) {
      throw new Error(`Unexpected topic link or count in ${file}: ${tag}`);
    }
    return tag.replace(label[0], `${label[1]}${count}${label[2]}`);
  });
}

function normalizeConvertedAssets(expected, actual, file) {
  const page = new URL(`/2019/${file.split(path.sep).join("/")}`, "https://archive.invalid");
  const tags = /<!--[\s\S]*?-->|<script\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<link\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
  const actualTags = [...actual.matchAll(tags)].map(match => match[0]);
  let index = 0;
  return expected.replace(tags, tag => {
    const actualTag = actualTags[index++];
    const script = /^<script\b/i.test(tag);
    const stylesheet = /^<link\b/i.test(tag) && /\srel\s*=\s*(["'])stylesheet\1/i.test(tag);
    if (!script && !stylesheet) return tag;
    const openingEnd = tag.indexOf(">");
    const opening = tag.slice(0, openingEnd + 1);
    const attribute = script ? "src" : "href";
    const converted = opening.replace(new RegExp(`(\\s${attribute}\\s*=\\s*)(["'])((?:\\.\\./)+.*?)\\2`, "i"),
      (match, prefix, quote, href) => {
        const target = new URL(href, page);
        return `${prefix}${quote}${target.href.slice(target.origin.length)}${quote}`;
      }) + tag.slice(openingEnd + 1);
    return converted === actualTag ? converted : tag;
  });
}

function normalizeFooterWhitespace(html) {
  const footerScripts = new Set([
    "et-core-common-js", "google-cse-js", "google-translate-caweb-js-after",
    "caweb-core-script-js", "caweb-external-custom-2-scripts-js", "cagov-design-system-js",
  ]);
  const segments = /<!--[\s\S]*?-->|<(pre|textarea|style|title|xmp|iframe|noembed|noframes|noscript)\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/\1\s*>|<script\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/script\s*>(?:[ \t]*\r?\n[ \t\r\n]*(?=<script\b|<div id="(?:goog-gt-tt|addtoany)"))?/gi;
  return html.replace(segments, segment => {
    const opening = segment.match(/^<script\b(?:"[^"]*"|'[^']*'|[^'">])*>/i);
    const id = opening?.[0].match(/\sid=(["'])(.*?)\1/i)?.[2];
    if (id === "divi-custom-script-js-extra") {
      return segment.replace(
        /(^var et_pb_custom = [^\r\n]*;)\n(?:[ \t]*\n)+(?=var et_pb_box_shadow_elements = \[\];)/gm,
        "$1\n",
      );
    }
    if (!footerScripts.has(id)) return segment;
    return segment.replace(/<\/script\s*>[ \t]*\r?\n[ \t\r\n]*$/i, "</script>\n");
  });
}

function normalizeRelativeAssets(html, file) {
  const page = new URL(`/2019/${file.split(path.sep).join("/")}`, "https://archive.invalid");
  return html.replace(
    /<!--[\s\S]*?-->|<script\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<link\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi,
    tag => {
      const script = /^<script\b/i.test(tag);
      const stylesheet = /^<link\b/i.test(tag) && /\srel\s*=\s*(["'])stylesheet\1/i.test(tag);
      if (!script && !stylesheet) return tag;
      const end = tag.match(/^<(?:script|link)\b(?:"[^"]*"|'[^']*'|[^'">])*>/i)[0].length;
      const attribute = script ? "src" : "href";
      const opening = tag.slice(0, end).replace(
        new RegExp(`(\\s${attribute}\\s*=\\s*)(["'])((?:\\.\\.?/)+.*?)\\2`, "i"),
        (match, prefix, quote, href) => {
          const target = new URL(href, page);
          return `${prefix}${quote}${target.href.slice(target.origin.length)}${quote}`;
        },
      );
      return opening + tag.slice(end);
    },
  );
}

const headerComparisons = new Map();

async function matchesFormattedOutput(expected, actual, file) {
  const header = /<header\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/header\s*>/i;
  const before = expected.match(header);
  const after = actual.match(header);
  if (before && after && before[0] !== after[0]) {
    const key = `${before[0]}\0${after[0]}`;
    if (!headerComparisons.has(key)) headerComparisons.set(key, equivalentHtml(before[0], after[0]));
    if (!await headerComparisons.get(key)) return false;
    expected = expected.replace(before[0], after[0]);
    if (expected === actual) return true;
  }
  return equivalentHtml(normalizeRelativeAssets(expected, file), normalizeRelativeAssets(actual, file));
}

function expectedArchive(file) {
  const original = fs.readFileSync(path.join(source, file), "utf8");
  return Buffer.from(normalizeTopicCounts(normalizeNavigationLinks(removeArchiveComments(
    normalizeImageMetadata(normalizeTitleMetadata(normalizeArchiveUrls(original, file), file), file), file,
  ), file), file), "utf8");
}

async function main() {
  const requireFromPrototype = createRequire(path.resolve(__dirname, "../prototype-2019/package.json"));
  ({ imageDimensionsFromData } = await import(pathToFileURL(requireFromPrototype.resolve("image-dimensions")).href));
  const originals = htmlFiles(source).sort();
  const generated = htmlFiles(output).sort();
  if (!originals.length) throw new Error("No 2019 source HTML found.");
  const all = [...new Set([...originals, ...generated])].sort();
  const sourceSet = new Set(originals);
  const outputSet = new Set(generated);
  const differences = [];
  for (const file of all) {
    if (!sourceSet.has(file) || !outputSet.has(file)) {
      differences.push(file);
      continue;
    }
    const actual = fs.readFileSync(path.join(output, file));
    const expected = expectedArchive(file);
    const template = path.resolve(__dirname, "../pages/2019", file.replace(/\.html$/, ".liquid"));
    if (!fs.existsSync(template)) {
      if (!expected.equals(actual)) differences.push(file);
      continue;
    }
    const actualText = actual.toString("utf8");
    if (!Buffer.from(actualText, "utf8").equals(actual)) {
      differences.push(file);
      continue;
    }
    const normalized = normalizeConvertedAssets(expected.toString("utf8"), actualText, file);
    const expectedHtml = normalizeFooterWhitespace(normalized);
    const actualHtml = normalizeFooterWhitespace(actualText);
    if (expectedHtml !== actualHtml) {
      try {
        if (!await matchesFormattedOutput(expectedHtml, actualHtml, file)) differences.push(file);
      } catch (error) {
        throw new Error(`Cannot compare ${file}: ${error.message}`, { cause: error });
      }
    }
  }
  if (differences.length) {
    console.error(`${differences.length} missing, extra, or differing pages:`);
    differences.slice(0, 20).forEach(file => console.error(`  ${file}`));
    process.exitCode = 1;
  } else {
    console.log(`All ${originals.length} generated 2019 pages match the archive with the intended changes.`);
  }
}

main().catch(error => {
  console.error(`Verification failed: ${error.message}`);
  process.exitCode = 1;
});
