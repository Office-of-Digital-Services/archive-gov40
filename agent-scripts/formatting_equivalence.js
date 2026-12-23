const { pathToFileURL } = require("node:url");
const prettier = require("prettier");

const parser = import(pathToFileURL(require.resolve("angular-html-parser")).href);
const options = {
  parser: "html",
  htmlWhitespaceSensitivity: "strict",
  embeddedLanguageFormatting: "off",
};
const preservedElements = new Set([
  "pre", "textarea", "script", "style", "xmp", "iframe", "noembed", "noframes", "noscript",
]);

function textSignature(nodes, preserved = false) {
  const result = [];
  for (const node of nodes) {
    if (node.constructor.name === "Text") {
      if (preserved) {
        result.push(node.value);
      } else if (/[^\t\n\f\r ]/.test(node.value)) {
        result.push(node.value.replace(/^[\t\n\f\r ]+/, " ").replace(/[\t\n\f\r ]+$/, " "));
      }
    } else if (node.children) {
      const attributes = node.attrs || [];
      const preserveWhitespace = preserved || preservedElements.has(node.name?.toLowerCase()) ||
        attributes.some(attribute =>
          (attribute.name.toLowerCase() === "style" &&
            /(?:^|;)\s*white-space\s*:\s*(?:pre(?:-wrap|-line)?|break-spaces)\b/i.test(attribute.value)) ||
          (attribute.name.toLowerCase() === "xml:space" && attribute.value === "preserve")
        );
      result.push(...textSignature(node.children, preserveWhitespace));
    }
  }
  return result;
}

async function equivalentHtml(expected, actual) {
  const [formattedExpected, formattedActual] = await Promise.all([
    prettier.format(expected, options),
    prettier.format(actual, options),
  ]);
  if (formattedExpected !== formattedActual) return false;
  const { parse } = await parser;
  const before = parse(expected, { canSelfClose: true });
  const after = parse(actual, { canSelfClose: true });
  if (before.errors.length || after.errors.length) {
    const error = before.errors[0] || after.errors[0];
    throw new Error(`Cannot compare formatted HTML: ${error.msg}`);
  }
  return JSON.stringify(textSignature(before.rootNodes)) === JSON.stringify(textSignature(after.rootNodes));
}

module.exports = { equivalentHtml };
