# Agent scripts

Place repository development scripts for agents here, outside the site's
`_site/` directory. Python and Node.js are options for local development
tooling; choose the language that fits the task. Neither is a site runtime
requirement.

When adding a script, document its purpose, prerequisites, invocation, and any
files it changes. Prefer focused, repeatable operations and validate changes to
the archive before deploying them.

The 2019 template prototype's preview and verification scripts are documented
in the [repository README](../README.md#2019-templating-prototype).

## Extract 2019 template sources

`migrate_2019_templates.py` records the one-time extraction of 2019 page
sources and shared historical fragments. With Python 3, run it from the
repository root:

```sh
python3 agent-scripts/migrate_2019_templates.py
```

It reads `_site/2019/` without changing it and creates `pages/2019/` and
`prototype-2019/_includes/2019/`. It refuses to run if either destination
already exists, so it cannot overwrite edited templates.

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
