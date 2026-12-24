# archive-gov40

This repository contains the archive of Governor Gavin Newsom's website. The website was archived in January 2027.

`_site/` contains the checked-in site. Deployment is configured outside this
repository.

When archive files or URLs change, previously saved external links may stop
working; this risk is accepted.

## Local preview

With Python 3 installed, run this from the repository root:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory _site
```

Open <http://127.0.0.1:8000/>. This serves static files only; it does not
reproduce server-side functionality or external services. Some site assets
use absolute URLs and may not be served from the local preview. Stop it with
Ctrl+C.

See [AGENTS.md](AGENTS.md) for agent guidance and
[agent-scripts/](agent-scripts/) for development scripts.

## 2019 templating prototype

The optional Eleventy prototype builds the 552 page templates in
[`pages/2019/`](pages/2019/) and copies complete HTML pages from
[`pages/notemplate/`](pages/notemplate/) into the ignored `.preview-2019/`
directory.
The build does not read the archived 2019 HTML, change the checked-in site,
or affect the deployment pipeline. Other years and site assets have not been
migrated, so `_site/` is still required for the current site and preview.

With Node.js 18 or later (prefer a supported LTS release) and Python 3 installed:

```sh
npm ci
cd prototype-2019
npm ci
npm run build
npm run verify
npm test
npm run preview
```

Open <http://127.0.0.1:8001/2019/01/> and stop the preview with Ctrl+C. The
preview serves generated 2019 HTML and copied pages, and falls back to `_site/`
for other pages and assets. Missing generated 2019 pages return 404 rather
than falling back.
External services are not reproduced locally; do not submit real form data.

For a page without a suitable template, place its complete `.html` file under
`pages/notemplate/` in its desired URL structure. For example,
`pages/notemplate/2019/01/example/index.html` is copied unchanged to
`/2019/01/example/index.html`. Other file types in this folder are not
copied. Remove the corresponding Liquid source when replacing a template;
the build fails if both sources target the same output page.

### Formatting Liquid

Run `npm ci` in the repository root to install the local formatting tools.
In a trusted VS Code workspace, install the recommended Prettier and Shopify
Liquid extensions. Liquid files then use Prettier on save; they do not need
to be renamed. From the repository root, an individual file can also be
formatted with `npx prettier --write path/to/file.liquid`.

The checked-in `_site/`, copied `pages/notemplate/`, and generated preview
are excluded from Prettier. Existing templates have not all been reformatted.
HTML inside Liquid `raw` blocks remains literal and is not generally reformatted.
Formatting can change whitespace at Liquid boundaries, even inside scripts;
inspect the diff and run the prototype build and verifier after formatting.
The metadata JSON-LD uses a Liquid `prettier-ignore` comment to preserve its
dynamic script content.
Some HTML tags span multiple includes, so their surrounding raw blocks may be
needed for Prettier to parse a page. Even self-contained content can fail
verification if formatting changes its text whitespace.

Each page source follows its URL's folder structure and contains its own
`<main>` content, page-specific metadata values, and other page-specific markup.
The [shared metadata template](prototype-2019/_includes/metadata.liquid)
renders the canonical, Open Graph, Twitter, and JSON-LD sections for articles
and archive listings.
The canonical base URL is configured once in
[`prototype-2019/_data/site.json`](prototype-2019/_data/site.json); keep its
trailing slash. The page's permalink supplies the remaining path. Canonical
links, Open Graph URLs, page-specific JSON-LD URLs, and oEmbed target parameters
use that combined URL. Preview image URLs also use the base URL.
Archive-listing pages also receive a canonical link. Untemplated pages are
copied unchanged.

Optional `prevpage` and `nextpage` fields add pagination link tags. Set each
to an absolute path without a query string; the canonical base supplies the
domain and any base path. Eleven historical next-page targets are absent from
the checked-in archive and therefore cannot be served from this checkout.

The oEmbed service endpoint itself still points to the original WordPress
site; it may not recognize the new archive URLs and has not been verified.
Other historical site-wide URLs are unchanged.

The `title` field supplies the visible article heading and the title metadata.
Title metadata uses normal spaces, replaces en dashes (`–`) with hyphens, and
adds ` | Governor of California`. Article breadcrumbs use the same normalized
title without the suffix; archive-page breadcrumbs remain separate. Some
titles use the YAML escape `\u00a0` to preserve nonbreaking spaces in headings.
For articles, the quoted `published_time` and `modified_time` fields supply
both the article metadata and the corresponding JSON-LD dates. Archive
listings do not have these fields.
For pages with descriptions, `description` supplies the Open Graph and Twitter
values. `short_description`, when present, supplies the standard and JSON-LD
descriptions. Otherwise the shorter value is derived from `description`, using
up to 160 Unicode code points, ending at a word boundary when possible, and
adding `…` only when truncated. An explicit short description is not truncated.
When editing a page with an explicit `short_description`, update or remove
that override if the description changes.

Each page's `image_path` supplies both social preview image URLs. It is an
absolute path without a query string, appended to the configured canonical
base (including any base path). Where present, `image_alt` supplies both alt
tags, and `image_width` and `image_height` are positive integer pixel
dimensions. Some historical pages lack alt or dimension tags; adding a field
to one of those pages adds the corresponding tags. Resize query parameters
were removed, and dimensions for those images now match the stored files.
The image used by six pages at `wp-content/uploads/2018/11/slider-1024x683.jpg`
was restored from an [Internet Archive capture](https://web.archive.org/web/20190108200112id_/https://www.gov.ca.gov/wp-content/uploads/2018/11/slider-1024x683.jpg)
of the original site.

Article JSON-LD uses `schema_breadcrumbs` for intermediate breadcrumb items,
plus `schema_author_id` and optional `schema_author_name` for its author.
Archive listings use `schema_breadcrumb_title` for their final breadcrumb.

The editable [header](prototype-2019/_includes/header.liquid) and
[footer](prototype-2019/_includes/footer.liquid) are shared. Navigation links
in the 2019 templates use root-relative paths, so the site must be served at
the domain root; a path in the canonical base does not prefix these links.
Existing `root` fields and render arguments are retained but no longer used by
the header and footer. Local script and stylesheet links in the 2019 includes and
page sources also use root-relative paths; untemplated pages are unchanged. The
[2019 includes](prototype-2019/_includes/2019/) contain repeated historical
head, sidebar, and script fragments, including variants that apply only to
some pages. Fragments that were used exactly twice were returned to their page
sources for review. Check remaining fragment usage before changing one.
Fragment names describe their content and, where needed, historical variants.
A fragment that only renders another include is replaced by a direct render at
its callers, retaining any fixed parameters.

The [Dashicons and Thickbox styles](prototype-2019/_includes/2019/head-dashicons-thickbox.liquid),
[table-of-contents styles](prototype-2019/_includes/2019/head-toc-styles.liquid),
and [Thickbox and table-of-contents scripts](prototype-2019/_includes/2019/footer-thickbox-toc.liquid)
are shared across 2019 pages. The Thickbox loading-animation URL remains
historical.

The [shared footer scripts](prototype-2019/_includes/2019/footer-common-scripts.liquid)
are used by three footer variants. The `category_archives` parameter retains an
additional historical script where it was present; each variant keeps its own
opening scripts. The [shared Divi scripts](prototype-2019/_includes/2019/footer-divi-scripts.liquid)
use `fitvids` and `charts` to preserve the scripts present on each page. The
[translation widget](prototype-2019/_includes/2019/footer-translation-widget.liquid)
is also shared with a fourth footer variant. Its
[shared opening](prototype-2019/_includes/2019/footer-translation-opening.liquid)
accepts `voting_title` for pages whose voting iframe has a title.
Verification permits changes to
blank lines at selected footer script boundaries and between two specific Divi
variable declarations.

The [shared head opening](prototype-2019/_includes/2019/head-opening.liquid)
initializes URL and title variables and renders the opening head and title.
Its `omit_html_height` parameter preserves pages without the inline height style;
the historical icon URLs remain unchanged.
The [Open Sans and robots fragment](prototype-2019/_includes/2019/head-open-sans-robots.liquid)
uses `noindex` for pages whose historical robots tag included it.
The [shared head prelude](prototype-2019/_includes/2019/head-jquery-prefetch-and-feed.liquid)
contains the jQuery setup, DNS prefetch links, and feed link used by all 2019 pages.
The [navigation styles](prototype-2019/_includes/2019/head-navigation-styles.liquid)
also contain the shared viewport and Feedzy styles used by all 2019 pages.
The [shared head assets](prototype-2019/_includes/2019/head-shared-assets.liquid)
preserve an optional historical article CSS block, and the
[archive head](prototype-2019/_includes/2019/head-archive-common.liquid)
preserves each variant's stylesheet version and optional closing markup. The
[closing head fragment](prototype-2019/_includes/2019/head-close-common.liquid)
uses `critical_style_variant` for the empty critical style tag and
`omit_translation_assets` to omit the Google Translate assets independently.
Its `stylesheet_version` parameter preserves the historical stylesheet version.

Topic-cloud accessibility counts in 2019 templates come from
[`topic-counts.json`](prototype-2019/_data/topic-counts.json). They use the
highest values found in the existing archive; update this file when final
counts are available. The [shared sidebar opening](prototype-2019/_includes/2019/sidebar-opening.liquid)
contains the search form and topic cloud. Its optional `water_font_size`
parameter preserves historical Water tag sizes; date selections and other
sidebar variations remain separate. The
[archive dropdown](prototype-2019/_includes/2019/archive-month-dropdown.liquid)
keeps the historical month URLs and accepts an optional `selected_month` in
`YYYY/MM` format. Its
[continuation](prototype-2019/_includes/2019/sidebar-after-dropdown.liquid)
retains the additional script used on archive listings. Untemplated pages are
not changed.

The sources use standard Liquid `include`, `render`, and `raw` tags. HTML
between `raw` and `endraw` is literal, including `{{` and `{%` in scripts.
A literal Liquid `endraw` tag itself must be escaped or split when editing a
raw block.
[The extraction script](agent-scripts/migrate_2019_templates.py) records how
the initial sources were made; it refuses to overwrite existing sources.

Verification compares every 2019 output page with the archive after applying
the intended topic-count, navigation-link, canonical URL, pagination, title,
and preview-image metadata changes and removing HTML comments. Exact matches
are checked first; otherwise, a conservative formatting-aware comparison
checks markup and significant text. Apart from the specific footer exceptions,
it checks whitespace inside scripts, styles, and preformatted elements.
The comparison cannot determine whitespace rules from external CSS, so it
does not replace reviewing rendered pages. Other intentional edits may also
be reported.
Copied pages outside 2019 are not included in that comparison. If a source
page is removed, the build reports its stale generated page for review rather
than deleting it.

Merging to the `dev` or `main` branch automatically deploys changes.

## DEV

- The `dev` branch automatically deploys to: <https://sacdtpubarchive40dev.z22.web.core.windows.net/>
- **Site:** [www.dev-gov40.archive.gov.ca.gov](https://www.dev-gov40.archive.gov.ca.gov)
- **Repo:** [Office-of-Digital-Services/archive-gov40](https://github.com/Office-of-Digital-Services/archive-gov40/tree/dev) - `dev` branch
- **Pipeline:** [Office-of-Digital-Services.archive-gov40](https://calenterprise.visualstudio.com/CDT.GO.ARCHIVE.GOV.CA.GOV/_build?definitionId=1317)
- **StorageAccount:** `sacdtpubarchivecagov40dev`

## Production

- **Site:** [gov40.archive.gov.ca.gov](https://www.gov40.archive.gov.ca.gov/)
- **Repo:** [Office-of-Digital-Services/archive-gov40](https://github.com/Office-of-Digital-Services/archive-gov40/)
- **Storage Account:** `sacdtpubarchivecagov40`
