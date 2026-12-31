# Manual archive changes

This log records manual changes to archived content and assets. Add an entry
when making changes that future maintainers need to understand.

## 2026-12-31

- Audited future imports in `gov40-site-html-flat` against the downstream
  preservation work. Added replayable retirement of approved empty Divi CSS
  and the attributed CAWeb metadata stylesheet, restored-asset hash checks,
  three verified downstream WebP mappings, pending visual-review metadata,
  PDF Acrobat follow-up, relative browser URL resolution and decoded Unicode
  output paths. New stylesheet response hashes prevent deleting changed
  functioning content at previously retired URLs. The temporary homepage is
  protected, and raw captures remain separate. Sitemap generation remains
  owned here; the `!` alias remains intentional. This audit changes import
  rules, not the deployed site or existing HTML/binary assets. See the flat
  project's `guides/import-preservation.md` for rules, limitations and handoff.
  - All 94 focused source tests and two archive sitemap-path tests passed.
    Seven in-memory regenerated candidates were idempotent; cache-disabled
    local browser checks verified the five requested resources, Thickbox,
    pagination and search. These candidates are not byte-identical to current
    downstream pages. The read-only audit reports 6,504 missing distinct paths
    and five exceptions; its 6,650 proposed changes were not applied.

- Normalized browser-facing internal URLs in 6,649 HTML files and 21 shared
  stylesheets to root-relative paths. This covers navigation, favicon links,
  responsive/lazy sources, inline CSS and JavaScript configuration, CSS imports,
  fonts and images, and recognized `/archive/gov40` legacy prefixes. Thickbox
  consumes its corrected inline `loadingAnimation` configuration; its existing
  JavaScript consumer did not need modification.
  - The flat-capture project now runs this syntax-aware normalization last on
    every page and JS/CSS import, after image and asset rewrites. It checks local
    targets and records missing targets and parse/runtime exceptions rather
    than silently retaining live-site dependencies. Original captures and
    downloaded originals remain untouched. No binaries were changed or empty
    assets restored.
  - Verified all corrected files against the committed originals: canonical,
    social and JSON-LD metadata, BOM presence and CRLF counts were preserved;
    shared stylesheets match the requested transformation. Refreshed output
    provenance hashes. A final pass over 8,366 files proposed no further changes.
    All 55 focused normalization and dependent import tests passed.
  - In a fresh local browser with CDP caching disabled, `/2019/01/` requested
    the Thickbox loading GIF, favicon, CaGov WOFF and TTF, and campaign logo SVG
    from the local origin with HTTP 200. Both font formats were explicitly
    loaded from their stylesheet definitions. Thickbox opened and closed with
    Escape. Also checked `/about/`, `/2019/01/page/2/`,
    `/priorities-and-progress/`, and `/serp/?q=test` (10 results): no requests
    to the original or canonical archive host, failed local requests, or local
    HTTP errors were observed in these checks.
  - The flat project's `gov-ca-gov-data/gov-ca-gov-local-browser-urls.json`
    records 101,243 missing referring URLs across 6,514 distinct paths,
    including uncaptured pages/assets, Divi module fonts, cache stylesheets,
    directory configuration and unavailable WordPress endpoints. Three
    exceptions remain: a malformed historical proclamation link and two
    Magnific Popup `//about:blank` references. These were preserved for review;
    the archive is not complete.
  - External Google search, translation and fonts, AddToAny sharing, and CDT
    alerts remain functional dependencies. Search still links to live
    Gov.ca.gov results and loads Google advertising/traffic-quality services;
    this is not a tracking-free or offline-only archive.
  - Future imports must bring corrected HTML and shared CSS/JS together at
    their existing paths, retain absolute canonical/social metadata and
    existing empty-asset cleanup, and rerun the flat project's audit after
    additional transformations. Do not overwrite normalized output with raw
    captures or restore absolute browser URLs. These changes are not deployed.

- Restored `/serp/` Google Custom Search initialization, replacing the captured
  empty widget and removing captured Google search runtime assets so the
  retained loader loads its current dependencies. Search forms now use
  `/serp`; client-side code populates their query fields and the heading from
  `q`. The existing engine still returns live Gov.ca.gov links. Original
  captures remain unchanged, and the flat-capture transformer preserves this
  restoration on regeneration.
  - Verified in local preview: results for `test`, keyboard submission of
    `climate`, and keyboard navigation to result page 2. Google search still
    loads advertising and traffic-quality services; no requests to the removed
    Google Analytics, Google Tag Manager, or Siteimprove trackers were observed.
    Existing archive-host font CORS errors occur in the local preview.
- Changed all shared `search-form` actions and the search results form action
  to the exact root-relative `/serp` path. Only those action attributes were
  replaced; existing page edits, search scripts, and unrelated forms were
  preserved. The flat-capture rules apply the same path to new pages.
  - Verified all 6,635 search forms across 6,634 affected pages use `/serp`;
    compared archive diffs to confirm only the action attributes changed.
    In local preview, keyboard submission from `/about/` reached the search
    results page and displayed 10 results for `test`.

## 2026-12-30

- Restored the CAWeb `CaGov` icon fonts in
  `_site/wp-content/themes/CAWeb/build/fonts/` from the corresponding paths
  on `www.gov.ca.gov`. The archived CAWeb stylesheet referenced these files,
  but they were missing.
- Removed 24 empty Divi-generated CSS files and their references. Empty
  stylesheets cannot contribute styling, and removing the references avoids
  unnecessary requests. The About page's unversioned late stylesheet had
  briefly been restored from an identical empty archived copy; its loader was
  removed as part of this cleanup.
  - Affected pages: About, its First Partner pages 1-4, cabinet and
    organizational chart; Join the Administration; Accessibility; Clemency
    and Pardons; Priorities and Progress, its progress and priorities pages,
    and both pages of the economy, public safety, and health care sections;
    page 2 of Recent News and Press Releases.
  - Only references to the deleted files were removed. Other Divi styles and
    loaders were retained, including any that reference a different URL.
- Removed the comment-only `_site/wp-content/themes/CAWeb/style.css` and its
  stylesheet links from 6,077 pages. It had no CSS rules; removing its links
  avoids unnecessary requests. Its original theme and license metadata was:

  ```text
  Theme Name:   CAWeb
  Theme URI:    https://caweb.cdt.ca.gov
  Description:  California Department of Technology WordPress Theme
  Author:       CAWebPublishing
  Author URI:   "https://github.com/CAWebPublishing/CAWeb/"
  Template:     Divi
  Version:      1.13.5
  Requires PHP: 8.2
  License:      GNU General Public License v2 or later
  License URI:  http://www.gnu.org/licenses/gpl-2.0.html
  Tags:         california, caweb, cdt
  Text Domain:  cawebpublishing
  ```
- Retained the duplicate March 19, 2020 stay-at-home order page at
  `/2020/03/19/governor-gavin-newsom-issues-stay-at-home-order!/` to preserve
  existing links. Its canonical URL is
  `/2020/03/19/governor-gavin-newsom-issues-stay-at-home-order/`; only the
  canonical URL is included in the sitemap.
