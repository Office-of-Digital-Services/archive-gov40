# archive-gov40

This repository contains the archive of Governor Gavin Newsom's website. The website was archived in January 2027.

`_site/` contains the checked-in site. Deployment is configured outside this
repository. Original captures are maintained separately in `gov40-site-html-flat`;
the copy here may include subsequent archive updates.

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

See [AGENTS.md](AGENTS.md) for project-wide contributor guidance and
[agent-scripts/](agent-scripts/) for development scripts. Manual archive
changes are recorded in [ARCHIVE-CHANGES.md](ARCHIVE-CHANGES.md).

The historical `wp-content/uploads/2018/11/slider-1024x683.jpg` image was
restored from an [Internet Archive capture](https://web.archive.org/web/20190108200112id_/https://www.gov.ca.gov/wp-content/uploads/2018/11/slider-1024x683.jpg)
of the original site.

The CAWeb `CaGov` font files were restored from the corresponding paths on
<https://www.gov.ca.gov/>.

Merging to the `dev` or `main` branch automatically deploys changes. The
production site is live at its canonical domain; the homepage is temporary.

## New PDFs

Flag newly added PDFs for manual refinement using Adobe Acrobat's
**Optimize Scanned Image** feature.

## DEV

- The `dev` branch automatically deploys to: <https://sacdtpubarchive40dev.z22.web.core.windows.net/>
- **Site:** [www.dev-gov40.archive.gov.ca.gov](https://www.dev-gov40.archive.gov.ca.gov)
- **Repo:** [Office-of-Digital-Services/archive-gov40](https://github.com/Office-of-Digital-Services/archive-gov40/tree/dev) - `dev` branch
- **Azure DevOps Build Pipeline:** [archive-gov40-dev-ci](https://calenterprise.visualstudio.com/CDT.GO.ARCHIVE.GOV.CA.GOV/_build?definitionId=1317)
- **Azure DevOps Release Pipeline:** [dev-archive40-devsa-cd](https://calenterprise.visualstudio.com/CDT.GO.ARCHIVE.GOV.CA.GOV/_release?_a=releases&view=mine&definitionId=6)
- **StorageAccount:** `sacdtpubarchivecagov40dev`

## Production

- **Canonical domain:** [www.gov40.archive.gov.ca.gov](https://www.gov40.archive.gov.ca.gov/)
- **Status:** Live but not yet publicly announced or in use; the homepage is
  temporary. Before the public release, cached references do not need to be
  preserved when removing files.
- **Production branch:** `main`
- **Repo:** [Office-of-Digital-Services/archive-gov40](https://github.com/Office-of-Digital-Services/archive-gov40/)
- **Azure DevOps Build Pipeline:** [archive-gov40-ci](https://calenterprise.visualstudio.com/CDT.GO.ARCHIVE.GOV.CA.GOV/_build?definitionId=1320)
- **Azure DevOps Release Pipeline:** [prod-archive40-prodsa-cd](https://calenterprise.visualstudio.com/CDT.GO.ARCHIVE.GOV.CA.GOV/_release?_a=releases&view=mine&definitionId=9)
- **Storage Account:** `sacdtpubarchivecagov40`
