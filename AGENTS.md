# Project guidance

The repository and development rules below apply to all contributors. Any
agent-specific instructions are identified as such.

## Repository

This repository is an archive of Governor Gavin Newsom's website. `_site/` is
the checked-in site, not a build output to regenerate or clean. It contains
downloaded HTML, assets, and WordPress-era files; it is not a running
WordPress installation.

- Preserve historical content, URLs, filenames, and existing relative links
  unless the task specifically requires changing them.
- When a requested change replaces or removes files or URLs, the possibility
  that previously saved external links will break is accepted.
- Make targeted changes. Many pages share copied markup or assets, so check
  the impact on other pages before changing shared files or doing bulk edits.
- Preserve existing file encoding and line endings when editing archive files.
- Do not add pages marked `noindex` to the sitemap.
- Record manual archive changes and their reasons in `ARCHIVE-CHANGES.md`.
- When importing new content, apply the same empty-asset cleanup recorded in
  `ARCHIVE-CHANGES.md`: remove empty CSS files and their exact references,
  including links and script-generated requests. Check shared usage first.
- Do not reintroduce the removed CAWeb `style.css` or references to it when
  the source file still contains only theme metadata. If an imported CSS or
  JavaScript file contains only comments or whitespace, check for meaningful
  metadata or directives, preserve any required attribution, and remove it and
  its references only when it has no needed behavior.
- Some archived links, assets, forms, scripts, and APIs point to external or
  original services. Do not assume they work locally or submit real data while
  testing.

## Development

- Put agent development scripts in `agent-scripts/`, outside `_site/`. Python
  and Node.js are options for local tooling; choose the language that fits the
  task. Neither is a site runtime requirement.
- For WebP conversion, use Node.js and Sharp with `quality: 50`, `effort: 6`,
  and `alphaQuality: 50`. Check that the result is smaller and visually
  acceptable. Remove image variants made unused by the change after checking
  for references across the archive, including responsive images, styles,
  scripts, and social-sharing metadata.
- Confirm the deployment configuration before assuming which files are
  published.
- Deployment is configured outside this repository. For site changes, preview
  as described in `README.md`, check the affected pages and assets, and run
  any relevant tests added with the change.
- Review `git diff --check` and the diff before finishing. Report any checks
  that could not be run or behavior that a static preview cannot verify.
- Merging to `dev` or `main` automatically deploys changes; see `README.md`.
  The canonical production domain is
  <https://www.gov40.archive.gov.ca.gov/>. The production homepage is
  temporary.
