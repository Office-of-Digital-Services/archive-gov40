# Agent scripts

Place repository development scripts for agents here, outside the site's
`_site/` directory. Python and Node.js are options for local development
tooling; choose the language that fits the task. Neither is a site runtime
requirement.

When adding a script, document its purpose, prerequisites, invocation, and any
files it changes. Prefer focused, repeatable operations and validate changes to
the archive before deploying them.

## Rewrite legacy image URLs

Requires Python 3.9 or later. This script changes legacy Gov40 archive URLs in
HTML `<img>` source, responsive source, and lazy-loading source attributes to
root-relative URLs. Other elements and attributes are not changed. Queries,
fragments, and existing HTML formatting are preserved.

```sh
# Preview without changing files.
python3 agent-scripts/rewrite_legacy_images.py

# Update _site HTML and save a new report outside the published site.
python3 agent-scripts/rewrite_legacy_images.py --write --report agent-scripts/image-rewrite-report.json

# Run the focused tests.
python3 -m unittest discover -s agent-scripts -p 'test_rewrite_legacy_images.py'
```

The report lists locally missing image URLs and their referring pages; those
URLs are still rewritten and may return 404 until the files are added. The
report can include incomplete candidates from malformed existing `srcset`
values; inspect the referenced markup before sourcing those images. The
script does not download assets. It will not overwrite an existing report.
Review the changes and report before deploying.

## Rewrite legacy site URLs

Requires Python 3. This script replaces legacy Gov40 archive and governor
website URL prefixes with the canonical archive domain in text resources
under `_site/` (HTML, CSS, JavaScript, SVG, XML, and text files). It also
handles URL-encoded and JSON-escaped URLs. Paths, queries, fragments, and
file formatting are preserved. It does not create missing files or services.

```sh
# Preview without changing files.
python3 agent-scripts/rewrite_legacy_urls.py

# Update the site files.
python3 agent-scripts/rewrite_legacy_urls.py --write

# Run the focused tests.
python3 -m unittest discover -s agent-scripts -p 'test_rewrite_legacy_urls.py'
```

## Check sitemap paths

Requires Python 3. Check that sitemap URLs resolve to local files after URL
decoding, including the original percent-encoded article URL:

```sh
python3 -m unittest discover -s agent-scripts -p 'test_sitemap_paths.py'
```

## Rewrite relative hrefs

Requires Python 3. This script resolves relative HTML `href` paths against each
page and converts them to root-relative paths, preserving query strings,
fragments, and surrounding markup. It leaves external URLs, root-relative
URLs, and fragment-only or query-only references unchanged.

```sh
# Preview without changing files.
python3 agent-scripts/rewrite_relative_hrefs.py

# Update the archived HTML.
python3 agent-scripts/rewrite_relative_hrefs.py --write

# Run the focused tests.
python3 -m unittest discover -s agent-scripts -p 'test_rewrite_relative_hrefs.py'
```
