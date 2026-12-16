# NCCMN website

The new nccmn.org: a bilingual (Spanish first, English second) static website for the
Red Nacional de Iglesias y Ministerios Cristianos / National Christian Churches & Ministries Network.

It replaces the old WordPress site, which had been hacked (see `SECURITY.md`).
There is no database, no PHP, no plugins and no admin login on the server, so there is nothing for
an attacker to log into or exploit. The site is plain HTML files.

---

## Folder guide

| Folder / file | What it is |
|---|---|
| `site/` | **The finished website.** This is the only folder that gets published. Don't edit it by hand; it is rebuilt every time. |
| `templates/es/` | Spanish pages, one file per page (`about.html` = Nosotros, `churches.html` = Servicios para iglesias…). |
| `templates/en/` | The same pages in English. |
| `templates/base.html` | Header, menu, footer and language switch shared by every page. |
| `static/js/atlas.js` | The living map behind every page. |
| `content/atlas_shapes.json` | The map's shapes (coast, states, lakes). Made by `tools/make_atlas.py`; rarely changes. |
| `content/data.py` | Lists used in several places: contact info, leaders, affiliated churches, documents, videos, articles. |
| `content/articles/` | The text of each reflection/blog post. |
| `static/` | CSS, fonts, logo, PDFs. Copied into `site/` as-is. |
| `static/documents/` | Downloadable PDFs. Keep the same file names so old links keep working. |
| `deploy/_headers` | Security headers sent with every page. |
| `deploy/_redirects` | Sends old WordPress addresses to the matching new page. |
| `netlify.toml` | Hosting settings for Netlify. |

## How the home page is organized

Top to bottom:

1. **The opening.** What NCCMN does in one sentence, the two main buttons, and three facts (501(c)(3) coverage,
   the number of affiliated organizations and states, English and Spanish). The numbers are counted from
   `AFFILIATES` in `content/data.py`, so they stay right when the list changes.
2. **The bar with the five words** of the name: National, Christian, Churches, Ministries, Network (in Spanish:
   Red, Nacional, Iglesias, Ministerios, Cristianos). It stays at the top while you read and shows which part you
   are in. `WORDS` in `content/data.py` sets the order in each language.
3. **One part per word.** Behind the whole page sits one living map of the country. As each word scrolls into
   view the map flies to what that word is about, and the text sits on a sheet of paper beside it:

| Word | What the map shows | What the sheet says | Where the content comes from |
|---|---|---|---|
| National / Nacional | The whole country, a line from the main office to each church | The list of places | `MAP_PLACES`, `HQ` |
| Christian / Cristianos | Every member church shown as a soft light, no lines | Why the Network exists, prayer, reflections | text in `templates/<lang>/home.html`; `ARTICLES` |
| Churches / Iglesias | New York City and nearby, one dot per church | The services, listed like a ledger; 501(c)(3) coverage | text in `templates/<lang>/home.html` |
| Ministries / Ministerios | Florida around the main office, lights travelling out to each church | Services for ministers; four featured collections of talks | `FEATURED_TALKS`, `VIDEO_COLLECTIONS` |
| Network / Red | The eastern half of the country, churches joined to the office and to each other | The member churches in three tabs | `AFFILIATES` (the tab names are each group's `short`) |

4. **How to join.** Two ways to start side by side (request an intro call, or download the application), then
   the four steps. "Request an intro call" opens the contact form with that topic already chosen.

`PAGE_WORD` in `content/data.py` says which word each inner page belongs to.

### The inner pages

Every other page uses the same idea: the page's title sits on a sheet with the living map beside it, and the
rest of the page is one wide sheet laid over the map. The map shows the view of the word the page belongs to
(`PAGE_WORD`): the services pages show the churches around New York, Training and Resources show Florida
around the main office, Reflections and Prayer show every church as a light, and so on. Two pages have their own view
(`PAGE_VIEW`): Contact shows the two offices, and Affiliated organizations shows every church, with each name
in the list lighting its dot on the map. The shared pieces are `page_head` in `templates/partials/macros.html`
and the "inner pages" part of `static/css/site.css`; a new page that calls `m.page_head(...)` gets all of it.

### The living map

* **Nothing is loaded from another website.** The map is drawn in the visitor's browser from one file of ours,
  `/data/atlas-data.js`, which `build.py` writes. There are no map tiles, no Google, no tracking, and the
  security headers did not have to be loosened.
* **Where a church appears.** The map does not know street addresses. Each church in `AFFILIATES` is placed at
  the middle of its ZIP code, or of its town when the address has no ZIP code, using the table `GEO_POINTS` in
  `content/data.py`. A church with no address is in the lists but not on the map. To place a new church, add
  its ZIP code (or `"Town, ST"`) to `GEO_POINTS`; the dot, its line and its name appear on the next build.
* **What each word shows.** `ATLAS_VIEWS` in `content/data.py`: the area to frame, whether the lines, the
  travelling lights and the church lights are on, and how much the map fades.
* **The shapes** (coast, states, lakes, towns, main roads) are in `content/atlas_shapes.json`. You only need to
  remake that file if you change the map's projection or the close-up areas: see `tools/make_atlas.py`.
  Sources, all public domain: U.S. Census Bureau cartographic boundaries (1:500,000) and Natural Earth (1:10m).
  ZIP-code points come from the public table in the npm package `zipcodes`.
* **On the map itself** there is a short caption (the `caption` of each view in `ATLAS_VIEWS`), a legend whose
  items switch the churches and the lines on and off, and a card for one church at a time. A visitor opens the
  card by clicking or tapping a dot, by pressing "Browse the churches" and stepping through with Previous and
  Next (this works with the keyboard alone), or by pressing a church's name in a list on the page.
* **Without JavaScript, or when printing,** the page shows the still map instead. Visitors who ask their
  device for less motion get the same views without the flying and without the moving lights.
* The code is `static/js/atlas.js` (about 350 lines, no libraries).

**Draft notes.** The small "To confirm" notes and "Photo needed" boxes are hidden from visitors. To see them,
add `?draft=1` to any address, for example `https://nccmn.org/en/?draft=1`; the links on the page keep it as you
move around. They are controlled by `DRAFT` in `content/data.py`: while it is `True` the notes are in the pages
(hidden); set it to `False` once everything is confirmed and they are left out completely. To add a real photo,
save it in `static/img/` and give it to the box in `home.html`, for example
`{{ m.photo('...', src='/img/congregation.jpg', alt='Members of ... after Sunday service', width=1200, height=900) }}`.

## Looking at the site on your computer

Open `preview/index.html` in Chrome or Safari. The `preview` folder is a copy of the site with links
that work straight from disk (`python3 build.py --preview` regenerates it). The forms and PDF downloads only work
once the site is on Netlify (the PDFs are left out of `preview` to keep it small).

## Making a change

The build stamps the stylesheet and the scripts with a short code made from their contents
(`/css/site.css?v=3f2a91c07b`). You never set it by hand. It is there so that, after an update, nobody's browser
shows the new pages with an old stylesheet it had saved from an earlier visit.

1. Edit the file (for example, a phone number lives in `content/data.py` under `ORG`).
2. Rebuild: `pip install jinja2` (first time only), then `python3 build.py`
3. The build stops and lists the problem if any internal link is broken.
4. Publish (see below).

Common edits:

* **Contact details, donation link, emails** – `content/data.py`, `ORG` and `LEADERS`.
* **Add an affiliated church** – `content/data.py`, `AFFILIATES`.
* **Add a PDF** – put it in `static/documents/`, then add an entry to `ADMIN_DOCS` or `CRECE_DOCS`.
* **Add a video** – add a line to the right collection in `VIDEO_COLLECTIONS` (the YouTube id is the part after `watch?v=`).
* **Add a reflection** – save the body as `content/articles/<name>.html`, then add an entry to `ARTICLES`.
* **Change page text** – edit `templates/es/<page>.html` and the matching `templates/en/<page>.html`.

## GitHub and the preview address

The project lives in a GitHub repository. Every change pushed to the `main` branch runs
`.github/workflows/preview.yml`, which rebuilds the site and publishes a preview to GitHub Pages at
`https://<account>.github.io/<repository>/`. The preview is marked "noindex" so Google ignores it.

GitHub Pages is only the preview. It can't receive the contact and prayer forms or send the security
headers, so the public site at nccmn.org should be served by Netlify connected to this same repository
(Option B below).

One-time setup in the repository: *Settings → Pages → Build and deployment → Source: GitHub Actions*.

## Publishing (Netlify, free plan)

Netlify was chosen because it hosts static sites free, adds HTTPS automatically, applies the
security headers in `_headers`, and receives the contact and prayer forms without any server code.

**Option A – simplest (drag and drop)**
1. Create an account at netlify.com and turn on two-factor authentication (User settings → Security).
2. Go to *Sites → Add new site → Deploy manually* and drag the `site` folder onto the page.
3. To update later, rebuild and drag the new `site` folder onto the site's *Deploys* tab.

**Option B – automatic (recommended once someone maintains it)**
1. Put this whole folder in a private GitHub repository.
2. In Netlify, *Add new site → Import from Git*, pick the repository. `netlify.toml` already tells
   Netlify how to build. Every change pushed to GitHub publishes itself.

**Then, in both cases:**
1. *Domain management → Add a domain* → `nccmn.org` (and `www.nccmn.org`). Netlify shows the DNS
   records to set at the domain registrar. HTTPS is issued automatically after DNS updates.
2. *Forms* → enable form detection, then *Form notifications* → email to `info@nccmn.org`.
   Two forms will appear after the first deploy: `contact` and `prayer`.
3. Visit `https://nccmn.org/contacto/`, send a test message, confirm the email arrives.

Cloudflare Pages also works (it reads the same `_headers` and `_redirects` files), but its free plan
has no built-in form handling; you would need to connect the forms to a service such as Formspree.

## Before going live: please confirm

These came from the 2021 version of the old site and may be out of date:

* Phone (407-759-9003) and fax (321-445-9900) – `ORG` in `content/data.py` (the Winter Springs and New York addresses were confirmed in October 2026)
* Public email `info@nccmn.org` and `apply@nccmn.org` actually receive mail
* Leaders and their emails – `LEADERS`
* The online donation link (`https://go.payinvoice.com/nccmn/`, from the old “Blessings” page)
* The list of affiliated churches is still current
* New copy written for this rebuild: the “Nuestra razón de ser / Why we exist” section on the About page,
  the How-to-join steps, the privacy policy and the Give page. Everything else is the old site's wording,
  lightly edited.
* The old 501(c)(3) page quoted IRS fines of “$25,000 per claim / $75,000”. Those figures were removed
  because they could not be verified; the page now speaks of penalties in general terms.
* New copy on the home page (December 2026): the short line beside each word of the name, the sentence
  that opens each of the five parts, and the shortened service descriptions under Churches.
* NCCMN's statement of faith, if there is one, for the Christian part of the home page.
* One ZIP code in the affiliates list looks wrong: Templo Manahaím is listed at Kissimmee, FL 34749, but 34749
  is a Leesburg ZIP code. The map places it in Kissimmee until the address is confirmed.
* Seven M.I. churches and Mayordomia.Net have no address on file, so they are not on the map (25 of 33 are).
* Two photos for the home page: a member congregation, and a training session or credentials ceremony.
* “Have You Noticed?” (2014) is an opinion piece touching on the Ferguson shooting and politics. It was
  carried over because it was published on the old site; remove it from `ARTICLES` if it no longer fits.

## Files that need originals

The backup tool stopped downloading at 1 MB, so these PDFs arrived cut off and are **not** on the new
site. If you have the originals, put them in `static/documents/` (same names) and add them to the lists
in `content/data.py`. The full list is `MISSING_DOCS` in `content/data.py`; the most important are the
Cash Management Procedure, *Un momento para mayordomía*, and the reopening guide.
The Cine Foro presentations were not in the backup at all; the page invites churches to request them.
