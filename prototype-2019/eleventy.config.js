const fs = require("node:fs");
const path = require("node:path");
const topicCounts = require("./_data/topic-counts.json");

const source = path.resolve(__dirname, "../pages/2019");
const untemplated = path.resolve(__dirname, "../pages/notemplate");
const output = path.resolve(__dirname, "../.preview-2019");

function files(directory, extension, relative = "") {
  return fs.readdirSync(path.join(directory, relative), { withFileTypes: true })
    .flatMap(entry => {
      const next = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink: ${next}`);
      if (entry.isDirectory()) return files(directory, extension, next);
      return entry.isFile() && entry.name.endsWith(extension) ? [next] : [];
    });
}

function metadataText(value) {
  if (typeof value !== "string") throw new TypeError("Metadata must be a string.");
  return value;
}

function escapeHtmlText(value) {
  return metadataText(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

module.exports = function (eleventyConfig) {
  let copiedPages = new Set();
  const has2019Directory = fs.existsSync(source);
  if (!has2019Directory) eleventyConfig.ignores.add("../pages/notemplate/**");

  eleventyConfig.addFilter("truncate_description", value => {
    const characters = Array.from(metadataText(value));
    if (characters.length <= 160) return value;
    let prefix = characters.slice(0, 160).join("");
    if (!/\s/u.test(characters[160])) {
      const lastBoundary = prefix.search(/\s+\S*$/u);
      if (lastBoundary !== -1) prefix = prefix.slice(0, lastBoundary);
    }
    return `${prefix.trimEnd()}…`;
  });
  eleventyConfig.addFilter("metadata_attribute", value =>
    escapeHtmlText(value).replace(/"/g, "&quot;")
      .replace(/\t/g, "&#9;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;")
  );
  eleventyConfig.addFilter("metadata_json", value =>
    JSON.stringify(metadataText(value)).replace(/</g, "\\u003c")
  );
  eleventyConfig.addFilter("metadata_html", escapeHtmlText);
  eleventyConfig.addFilter("metadata_kind", value => {
    if (value !== "article" && value !== "archive") {
      throw new TypeError("Metadata kind must be article or archive.");
    }
    return value;
  });
  eleventyConfig.addFilter("metadata_breadcrumbs", value => {
    if (!Array.isArray(value)) throw new TypeError("Schema breadcrumbs must be an array.");
    return value;
  });
  eleventyConfig.addFilter("image_dimension", value => {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new TypeError("Image dimensions must be positive integers.");
    }
    return String(value);
  });
  eleventyConfig.addFilter("heading_html", value => escapeHtmlText(value).replace(/\u00a0/g, "&nbsp;"));
  eleventyConfig.addFilter("title_metadata", value =>
    metadataText(value).replace(/\s+/gu, " ").trim().replace(/–/gu, "-")
  );
  eleventyConfig.addFilter("topic_count", slug => {
    if (!Object.hasOwn(topicCounts, slug) || !Number.isSafeInteger(topicCounts[slug]) || topicCounts[slug] <= 0) {
      throw new TypeError(`Invalid topic count for ${slug}.`);
    }
    return topicCounts[slug];
  });
  eleventyConfig.addFilter("select_archive_month", (html, month) => {
    if (month == null) return html;
    if (typeof month !== "string" || !/^\d{4}\/(0[1-9]|1[0-2])$/.test(month)) {
      throw new TypeError("Archive month must use YYYY/MM.");
    }
    const option = `<option value="https://www.gov.ca.gov/${month}/">`;
    const position = html.indexOf(option);
    if (position === -1 || html.indexOf(option, position + option.length) !== -1) {
      throw new Error(`Archive month is missing or duplicated: ${month}`);
    }
    return html.replace(option, option.replace('">', '" selected="selected">'));
  });
  eleventyConfig.addFilter("canonical_path_url", (urlPath, base) => {
    if (typeof urlPath !== "string" || !urlPath.startsWith("/") || urlPath.startsWith("//") || /[?#]/.test(urlPath)) {
      throw new TypeError("URL path must be absolute, without a query or fragment.");
    }
    const root = new URL(metadataText(base));
    if (!["http:", "https:"].includes(root.protocol) || root.username || root.password ||
        root.search || root.hash || !root.pathname.endsWith("/")) {
      throw new TypeError("Canonical base URL must be an HTTP(S) URL ending in /, without credentials, query, or fragment.");
    }
    const result = new URL(urlPath.slice(1), root);
    if (result.origin !== root.origin || !result.pathname.startsWith(root.pathname)) {
      throw new Error("URL path must remain within the canonical base URL.");
    }
    return result.href;
  });

  eleventyConfig.on("eleventy.before", () => {
    const sources = fs.existsSync(source) ? files(source, ".liquid") : [];
    copiedPages = new Set(fs.existsSync(untemplated) ? files(untemplated, ".html") : []);
    if (!sources.length && !copiedPages.size) throw new Error("No page sources found.");
    const expected = new Set(sources.map(file =>
      path.join("2019", file.replace(/\.liquid$/, ".html"))
    ));
    for (const file of copiedPages) {
      if (expected.has(file)) {
        throw new Error(`Both a template and an untemplated page target: ${file}`);
      }
      expected.add(file);
    }
    if (!fs.existsSync(output)) return;
    const stale = files(output, ".html").find(file => !expected.has(file));
    if (stale) throw new Error(`Stale generated page needs review before removal: ${stale}`);
  });

  eleventyConfig.addTransform("check-untemplated-collisions", function (content) {
    if (this.page.outputPath) {
      const relative = path.relative(output, path.resolve(this.page.outputPath));
      if (copiedPages.has(relative)) {
        throw new Error(`Both a template and an untemplated page target: ${relative}`);
      }
    }
    return content;
  });

  // Wait for template collision checks before copying any untemplated pages.
  eleventyConfig.on("eleventy.after", () => {
    for (const file of copiedPages) {
      const destination = path.join(output, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(path.join(untemplated, file), destination);
    }
  });

  return {
    dir: {
      input: has2019Directory ? "../pages/2019" : "../pages/notemplate",
      includes: "../../prototype-2019/_includes",
      data: "../../prototype-2019/_data",
      output: "../.preview-2019",
    },
    templateFormats: ["liquid"],
  };
};
