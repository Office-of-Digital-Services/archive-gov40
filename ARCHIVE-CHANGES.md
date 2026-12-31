# Manual archive changes

This log records manual changes to archived content and assets. Add an entry
when making changes that future maintainers need to understand.

## 2026-12-31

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
