# Agent guide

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
- Some archived links, assets, forms, scripts, and APIs point to external or
  original services. Do not assume they work locally or submit real data while
  testing.

## Development

- Put agent development scripts in `agent-scripts/`, outside `_site/`. Python
  and Node.js are options for local tooling; choose the language that fits the
  task. Neither is a site runtime requirement.
- Confirm the deployment configuration before assuming which files are
  published.
- The optional 2019 Eleventy prototype builds into `.preview-2019/`, not
  `_site/`, from the independent page templates in `pages/2019/`; see
  `README.md`. This repository does not configure it for deployment.
- Deployment is configured outside this repository. For site changes, preview
  as described in `README.md`, check the affected pages and assets, and run
  any relevant tests added with the change.
- Review `git diff --check` and the diff before finishing. Report any checks
  that could not be run or behavior that a static preview cannot verify.
- Merging to `dev` or `main` automatically deploys changes; see `README.md`.
