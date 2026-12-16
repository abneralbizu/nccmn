#!/usr/bin/env python3
"""
Build the NCCMN website into ./site

Usage:  python3 build.py
Needs:  Python 3.9+ and Jinja2  (pip install jinja2)

How the project is laid out
  templates/base.html          shared layout (header, footer, language switch)
  templates/partials/          small pieces reused by several pages
  templates/es/*.html          Spanish pages  (one file per page)
  templates/en/*.html          English pages  (one file per page)
  content/data.py              lists used by several pages (affiliates, videos, documents, articles)
  content/articles/*.html      article bodies (kept in their original language)
  static/                      CSS, fonts, images, PDFs - copied as-is
  site/                        the finished website. Upload this folder; never edit it by hand.
"""
import datetime
import json
import math
import shutil
import sys
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined

ROOT = Path(__file__).parent
OUT = ROOT / "site"
sys.path.insert(0, str(ROOT / "content"))
import data  # noqa: E402

SITE_URL = "https://nccmn.org"

# key: (spanish path, english path)
ROUTES = {
    "home":        ("/", "/en/"),
    "about":       ("/nosotros/", "/en/about/"),
    "churches":    ("/servicios/iglesias/", "/en/services/churches/"),
    "ministers":   ("/servicios/ministros/", "/en/services/ministers/"),
    "exemption":   ("/exencion-contributiva/", "/en/tax-exemption/"),
    "retirement":  ("/plan-de-retiro/", "/en/retirement-plan/"),
    "join":        ("/unase/", "/en/join/"),
    "affiliates":  ("/organizaciones-afiliadas/", "/en/affiliates/"),
    "resources":   ("/recursos/", "/en/resources/"),
    "training":    ("/formacion/", "/en/training/"),
    "reflections": ("/reflexiones/", "/en/reflections/"),
    "give":        ("/donar/", "/en/give/"),
    "prayer":      ("/oracion/", "/en/prayer/"),
    "contact":     ("/contacto/", "/en/contact/"),
    "privacy":     ("/privacidad/", "/en/privacy/"),
    "thanks":      ("/gracias/", "/en/thanks/"),
}
NOINDEX = {"thanks"}


def url(key, lang):
    es, en = ROUTES[key]
    return es if lang == "es" else en


def article_url(slug, lang):
    return url("reflections", lang) + slug + "/"


# ---------------------------------------------------------------- network map
def network_map():
    """Place the affiliated-church dots, the curved lines to the main office and the state labels
    on the same map projection as the state outlines (content/geo.py, content/map_shapes.json)."""
    from geo import project
    shapes = json.loads((ROOT / "content" / "map_shapes.json").read_text(encoding="utf-8"))
    hx, hy = project(*data.HQ["lonlat"])
    nodes = []
    for p in data.MAP_PLACES:
        x, y = project(*p["lonlat"])
        # curved line from HQ to the place
        mx, my = (hx + x) / 2, (hy + y) / 2
        dx, dy = x - hx, y - hy
        dist = math.hypot(dx, dy) or 1
        bend = min(60, dist * 0.18)
        cx, cy = mx - dy / dist * bend, my + dx / dist * bend
        nodes.append({**p, "label_en": p.get("label_en", p["label"]), "x": x, "y": y,
                      "r": 4 + 2.2 * math.sqrt(p["count"]),
                      "path": f"M{hx},{hy} Q{cx:.1f},{cy:.1f} {x},{y}",
                      "len": round(dist * 1.15)})
    states = [{"code": code, "x": project(lon, lat)[0], "y": project(lon, lat)[1]}
              for code, lon, lat in data.MAP_STATES]
    return {"hq": {"x": hx, "y": hy, **data.HQ}, "nodes": nodes, "states": states,
            "land": shapes["land"], "state_shapes": shapes["states"]}


# ---------------------------------------------------------------- living map (home page)
def atlas():
    """Everything the living map needs, as one file: the shapes (content/atlas_shapes.json, made by
    tools/make_atlas.py) plus the churches, offices, lines and views worked out from content/data.py.
    All positions are in the map's own kilometres (content/geo.py), so the browser does no map maths."""
    from geo import atlas_xy, atlas_turn
    shapes = json.loads((ROOT / "content" / "atlas_shapes.json").read_text(encoding="utf-8"))
    r1 = lambda v: round(v, 1)

    hq_lon, hq_lat = data.HQ["lonlat"]
    hx, hy = atlas_xy(hq_lon, hq_lat)
    ny_lon, ny_lat = data.NY_OFFICE["lonlat"]
    offices = [{"x": r1(hx), "y": r1(hy), "label": "Winter Springs", "hq": 1},
               {"x": r1(atlas_xy(ny_lon, ny_lat)[0]), "y": r1(atlas_xy(ny_lon, ny_lat)[1]),
                "es": "Oficina de Nueva York", "en": "New York office", "hq": 0}]

    # churches: one dot each. Churches that share a ZIP code or town are fanned out a little
    # (under a kilometre) so every one of them shows.
    churches, taken = [], {(ny_lon, ny_lat): 1}
    for gi, g in enumerate(data.AFFILIATES):
        for name, addr in g["items"]:
            spot = data.locate(addr)
            if not spot:
                continue
            lon, lat, town = spot
            x, y = atlas_xy(lon, lat)
            n = taken.get((lon, lat), 0)
            taken[(lon, lat)] = n + 1
            if n:
                a = 2.4 * n
                x += 0.85 * math.cos(a); y += 0.85 * math.sin(a)
            import re
            churches.append({"x": round(x, 2), "y": round(y, 2), "name": name, "town": town, "lon": lon, "lat": lat,
                             "g": gi, "addr": addr, "zip": 1 if re.search(r"\d{5}\s*$", addr) and re.search(r"(\d{5})\s*$", addr).group(1) in data.GEO_POINTS else 0})

    # a line from the main office to each church, gently curved
    links = []
    for c in churches:
        dx, dy = c["x"] - hx, c["y"] - hy
        dist = math.hypot(dx, dy) or 1
        bend = min(170, dist * 0.16)
        cx, cy = (hx + c["x"]) / 2 - dy / dist * bend, (hy + c["y"]) / 2 + dx / dist * bend
        links.append([r1(hx), r1(hy), r1(cx), r1(cy), c["x"], c["y"]])

    # church-to-church lines: the shortest web that joins them all, plus each one's two nearest
    pts = [(c["x"], c["y"]) for c in churches]
    d = lambda i, j: math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])
    edges, inside = set(), {0}
    while len(inside) < len(pts):
        i, j = min(((i, j) for i in inside for j in range(len(pts)) if j not in inside), key=lambda e: d(*e))
        edges.add((min(i, j), max(i, j))); inside.add(j)
    for i in range(len(pts)):
        for j in sorted((j for j in range(len(pts)) if j != i), key=lambda j: d(i, j))[:2]:
            edges.add((min(i, j), max(i, j)))
    mesh = [[i, j] for i, j in sorted(edges)]

    # city names for the far views, town names for the close ones
    places = [{"x": r1(atlas_xy(*p["lonlat"])[0]), "y": r1(atlas_xy(*p["lonlat"])[1]),
               "es": p["label"], "en": p.get("label_en", p["label"]), "n": p["count"]} for p in data.MAP_PLACES]
    towns = {}
    for c in churches:
        towns.setdefault(c["town"], []).append(c)
    town_labels = [{"x": r1(sum(c["x"] for c in cs) / len(cs)), "y": r1(sum(c["y"] for c in cs) / len(cs)),
                    "label": t, "n": len(cs)} for t, cs in towns.items()]

    # views: frame a set of points (or the whole country), north up at the middle of the frame
    everything = [(c["lon"], c["lat"]) for c in churches] + [(hq_lon, hq_lat), (ny_lon, ny_lat)]
    views = {}
    for key, v in data.ATLAS_VIEWS.items():
        if v["fit"]:
            w, s_, e, n = v["fit"]
            sel = [(lo, la) for lo, la in everything if w <= lo <= e and s_ <= la <= n]
            turn = atlas_turn(sum(lo for lo, _ in sel) / len(sel))
            rot = [(x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn))
                   for x, y in (atlas_xy(lo, la) for lo, la in sel)]
            x0, x1 = min(p[0] for p in rot), max(p[0] for p in rot)
            y0, y1 = min(p[1] for p in rot), max(p[1] for p in rot)
            mx, my = (x0 + x1) / 2, (y0 + y1) / 2
            cx, cy = mx * math.cos(-turn) - my * math.sin(-turn), mx * math.sin(-turn) + my * math.cos(-turn)
            fw, fh = max(x1 - x0, 20) * 1.28, max(y1 - y0, 20) * 1.28
        else:
            turn, cx, cy, fw, fh = 0.0, 150.0, 40.0, 5000.0, 3050.0     # the whole country, with room for names in the east
        views[key] = {"x": r1(cx), "y": r1(cy), "w": r1(fw), "h": r1(fh), "turn": round(turn, 4),
                      "veil": v["veil"], "hub": v["hub"], "mesh": v["mesh"], "pulse": v["pulse"],
                      "glow": v.get("glow", 0), "labels": v["labels"], "caption": v["caption"]}

    for c in churches:
        del c["lon"], c["lat"]
    return {"shapes": shapes, "offices": offices, "churches": churches, "links": links, "mesh": mesh,
            "places": places, "towns": town_labels, "views": views,
            "groups": [g["group"] for g in data.AFFILIATES]}



# ---------------------------------------------------------------- build
def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(ROOT / "static", OUT)

    env = Environment(loader=FileSystemLoader(ROOT / "templates"),
                      autoescape=True, undefined=StrictUndefined,
                      trim_blocks=True, lstrip_blocks=True)
    year = datetime.date.today().year
    articles = data.load_articles(ROOT / "content" / "articles")
    atlas_data = atlas()
    # the living map's data, as a script so it also loads when the preview is opened from disk
    (OUT / "data").mkdir(exist_ok=True)
    (OUT / "data" / "atlas-data.js").write_text(
        "window.NCCMN_ATLAS=" + json.dumps(atlas_data, separators=(",", ":"), ensure_ascii=False) + ";\n",
        encoding="utf-8")

    def asset(path):
        """The address of a stylesheet or script, stamped with a short code made from its contents
        (/css/site.css?v=3f2a91c07b). When the file changes the code changes, so a browser can never
        show a new page with an old stylesheet it had saved from an earlier visit."""
        import hashlib
        return path + "?v=" + hashlib.sha1((OUT / path.lstrip("/")).read_bytes()).hexdigest()[:10]

    # the number of each church's dot on the living map (churches with no address have none)
    church_dot = {c["name"]: i for i, c in enumerate(atlas_data["churches"])}
    common = dict(data=data, url=url, article_url=article_url, year=year,
                  site_url=SITE_URL, articles=articles, netmap=network_map(), church_dot=church_dot,
                  asset=asset)

    sitemap = []

    def render(template, out_path, lang, key, alt_path, **extra):
        tpl = env.get_template(template)
        html = tpl.render(lang=lang, page=key, path=out_path, alt_path=alt_path,
                          noindex=key in NOINDEX, **common, **extra)
        dest = OUT / out_path.lstrip("/") / "index.html"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(html, encoding="utf-8")
        if key not in NOINDEX:
            sitemap.append(out_path)

    for key, (es, en) in ROUTES.items():
        render(f"es/{key}.html", es, "es", key, en)
        render(f"en/{key}.html", en, "en", key, es)

    for a in articles:
        for lang in ("es", "en"):
            other = "en" if lang == "es" else "es"
            render("partials/article.html", article_url(a["slug"], lang), lang,
                   "reflections", article_url(a["slug"], other), article=a)

    # 404 page (Netlify serves /404.html automatically)
    (OUT / "404.html").write_text(
        env.get_template("partials/404.html").render(
            lang="es", page="404", path="/404.html", alt_path="/en/",
            noindex=True, **common), encoding="utf-8")

    # robots + sitemap
    (OUT / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}/sitemap.xml\n", encoding="utf-8")
    today = datetime.date.today().isoformat()
    items = "\n".join(f"  <url><loc>{SITE_URL}{p}</loc><lastmod>{today}</lastmod></url>"
                      for p in sitemap)
    (OUT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{items}\n</urlset>\n", encoding="utf-8")

    # hosting config files live at the site root
    for f in ("_headers", "_redirects"):
        shutil.copy(ROOT / "deploy" / f, OUT / f)

    # check every internal link points at a real file
    broken = check_links()
    pages = len(list(OUT.rglob("*.html")))
    print(f"Built {pages} pages into {OUT}")
    if data.DRAFT:
        print("Note: DRAFT = True in content/data.py. The 'To confirm' notes and 'Photo needed' boxes are in the "
              "pages but hidden; add ?draft=1 to an address to see them. Set DRAFT = False to leave them out.")
    if broken:
        print("Broken internal links:")
        for b in broken:
            print("  ", b)
        sys.exit(1)


LINK_ATTRS = r'(href|src|srcset|action)="([^"]*)"'


def link_targets(attr, value):
    """The URLs inside one attribute (srcset can hold several, separated by commas)."""
    if attr == "srcset":
        return [part.strip().split()[0] for part in value.split(",") if part.strip()]
    return [value]


def make_relative(dest_dir: Path):
    """Copy ./site to dest_dir with every root link (/x/) rewritten as a relative link,
    so the site can be previewed from a sub-folder (GitHub Pages) or opened straight from disk."""
    import os
    import re
    if dest_dir.exists():
        shutil.rmtree(dest_dir)
    shutil.copytree(OUT, dest_dir)
    for page in dest_dir.rglob("*.html"):
        rel = os.path.relpath(dest_dir, page.parent).replace(os.sep, "/")
        prefix = "" if rel == "." else rel + "/"

        def to_relative(url):
            if not url.startswith("/") or url.startswith("//"):
                return url
            path, _, frag = url.lstrip("/").partition("#")
            if path == "" or path.endswith("/"):
                path += "index.html"
            return prefix + path + ("#" + frag if frag else "")

        def fix(m):
            attr, value = m.group(1), m.group(2)
            if attr == "srcset":
                parts = []
                for part in value.split(","):
                    bits = part.strip().split()
                    if bits:
                        bits[0] = to_relative(bits[0])
                        parts.append(" ".join(bits))
                return f'{attr}="{", ".join(parts)}"'
            return f'{attr}="{to_relative(value)}"'

        html = re.sub(LINK_ATTRS, fix, page.read_text(encoding="utf-8"))
        # a preview copy must never compete with nccmn.org in search results
        if '<meta name="robots"' not in html:
            html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1)
        page.write_text(html, encoding="utf-8")

    # every relative link in the preview must reach a real file, and none may stay root-absolute
    problems = []
    for page in dest_dir.rglob("*.html"):
        for attr, value in re.findall(LINK_ATTRS, page.read_text(encoding="utf-8")):
            for url in link_targets(attr, value):
                if url.startswith(("http:", "https:", "mailto:", "tel:", "data:", "#", "//")) or url == "":
                    continue
                if url.startswith("/"):
                    problems.append(f"{page.relative_to(dest_dir)}: still root-absolute -> {url}")
                    continue
                target = (page.parent / url.split("#")[0].split("?")[0]).resolve()
                if not target.exists():
                    problems.append(f"{page.relative_to(dest_dir)}: missing -> {url}")
    if problems:
        print("Preview link problems:")
        for p_ in sorted(set(problems))[:50]:
            print("  ", p_)
        sys.exit(1)


def check_links():
    import re
    broken = []
    for page in OUT.rglob("*.html"):
        html = page.read_text(encoding="utf-8")
        for attr, value in re.findall(LINK_ATTRS, html):
            for href in link_targets(attr, value):
                if not href.startswith("/") or href.startswith("//"):
                    continue
                href = href.split("#")[0].split("?")[0]
                target = OUT / href.lstrip("/")
                if href.endswith("/"):
                    target = target / "index.html"
                if not target.exists():
                    broken.append(f"{page.relative_to(OUT)} -> {href}")
    return sorted(set(broken))


if __name__ == "__main__":
    main()
    if "--preview" in sys.argv:
        make_relative(ROOT / "preview")
        print("Relative-link preview written to", ROOT / "preview")
