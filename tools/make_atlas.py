"""Build the shapes for the living map on the home page into content/atlas_shapes.json.

Run once (or after changing the projection in content/geo.py or the detail boxes below):

    pip install shapely
    python3 tools/make_atlas.py <folder with the source files>

The folder needs these public files (all public domain; nothing is fetched when the site runs):

  cb_500k_2019_state.json, cb_500k_2019_county.json
      U.S. Census Bureau cartographic boundaries, 1:500,000, as GeoJSON from
      github.com/uscensusbureau/citysdk  (v2/GeoJSON/500k/2019/state.json and county.json)
  states-10m.json, countries-50m.json
      from the npm packages us-atlas@3 and world-atlas@2  (npm pack us-atlas@3 world-atlas@2)
  ne_10m_lakes.geojson, ne_10m_urban_areas.geojson, ne_10m_roads.geojson,
  ne_10m_rivers_lake_centerlines.geojson
      Natural Earth 1:10m, from github.com/nvkelso/natural-earth-vector  (geojson/ folder)

What it writes: every shape already flattened onto the map (kilometres, see content/geo.py),
simplified, and stored as whole numbers. "q" is how many units make one kilometre.
"""
import json
import sys
from pathlib import Path

from shapely.geometry import shape, box, Polygon, MultiPolygon, LineString, MultiLineString, GeometryCollection
import warnings

from shapely.ops import unary_union, transform, linemerge
from shapely.validation import make_valid

warnings.filterwarnings("ignore", category=DeprecationWarning)
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "content"))
from geo import atlas_xy  # noqa: E402

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".")
SKIP_STATES = {"02", "15", "60", "66", "69", "72", "78"}   # Alaska, Hawaii and the territories
WORLD_BOX = (-141.0, 9.0, -48.0, 63.0)                      # neighbours shown around the country

# Places the map flies close to. Inside these boxes the coast and county lines are kept sharp.
DETAIL = {
    "northeast": {"box": (-76.3, 39.2, -71.2, 42.5), "tol": 0.05},    # Philadelphia to Hartford
    "florida":   {"box": (-86.2, 24.4, -79.45, 32.2), "tol": 0.11},    # the whole peninsula
}


def load(name):
    return json.loads((SRC / name).read_text(encoding="utf-8"))


def project(geom):
    return transform(lambda x, y, z=None: atlas_xy(x, y), geom)


def dense_box(b, step=0.25):
    """A lon/lat box as a polygon with many points, so its edges stay curved once flattened."""
    w, s, e, n = b
    pts = []
    x = w
    while x < e: pts.append((x, s)); x += step
    y = s
    while y < n: pts.append((e, y)); y += step
    x = e
    while x > w: pts.append((x, n)); x -= step
    y = n
    while y > s: pts.append((w, y)); y -= step
    return Polygon(pts)


def polys(geom):
    if geom.is_empty: return []
    if isinstance(geom, Polygon): return [geom]
    if isinstance(geom, (MultiPolygon, GeometryCollection)):
        return [p for g in geom.geoms for p in polys(g)]
    return []


def lines(geom):
    if geom.is_empty: return []
    if isinstance(geom, LineString): return [geom]
    if isinstance(geom, (MultiLineString, GeometryCollection)):
        return [l for g in geom.geoms for l in lines(g)]
    return []


def enc(coords, q):
    """A ring or line as whole numbers: the first point, then the step to each next point."""
    out, px, py = [], 0, 0
    for x, y in coords:
        ix, iy = round(x * q), round(y * q)
        if out and ix == px and iy == py:
            continue
        out += [ix - px, iy - py]
        px, py = ix, iy
    return out


def poly_layer(geom, q, min_area=0.0):
    rings = []
    for p in polys(geom):
        if p.area < min_area: continue
        r = enc(p.exterior.coords, q)
        if len(r) >= 8: rings.append(r)
        for h in p.interiors:
            if Polygon(h).area >= min_area:
                r = enc(h.coords, q)
                if len(r) >= 8: rings.append(r)
    return {"q": q, "rings": rings}


def line_layer(geom, q, min_len=0.0):
    out = []
    for l in lines(geom):
        if l.length < min_len: continue
        r = enc(l.coords, q)
        if len(r) >= 4: out.append(r)
    return {"q": q, "lines": out}


def topo_arcs(topo):
    sx, sy = topo["transform"]["scale"]; tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0; pts = []
        for dx, dy in arc:
            x += dx; y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    return arcs


def topo_rings(geom):
    if geom["type"] == "Polygon": return list(geom["arcs"])
    if geom["type"] == "MultiPolygon": return [r for poly in geom["arcs"] for r in poly]
    return []


def topo_polygons(arcs, geom):
    def ring(idxs):
        out = []
        for i in idxs:
            pts = arcs[i] if i >= 0 else arcs[~i][::-1]
            out.extend(pts if not out else pts[1:])
        return out
    groups = [geom["arcs"]] if geom["type"] == "Polygon" else geom["arcs"] if geom["type"] == "MultiPolygon" else []
    res = []
    for g in groups:
        rs = [ring(r) for r in g]
        if len(rs[0]) >= 4:
            res.append(Polygon(rs[0], [h for h in rs[1:] if len(h) >= 4]))
    return res


def main():
    out = {}
    view = project(dense_box(WORLD_BOX))

    # ---- the country: every state joined into one shape
    print("states…")
    states = [make_valid(shape(f["geometry"])) for f in load("cb_500k_2019_state.json")["features"]
              if f["properties"]["STATEFP"] not in SKIP_STATES]
    nation_ll = unary_union([s.simplify(0.0008) for s in states])
    nation = project(nation_ll)
    out["nation"] = poly_layer(nation.simplify(0.8), 2, min_area=10)

    # ---- lines between states (shared edges only, from the us-atlas topology)
    us = load("states-10m.json"); arcs = topo_arcs(us)
    use = {}
    for g in us["objects"]["states"]["geometries"]:
        if g["id"] in SKIP_STATES: continue
        for r in topo_rings(g):
            for i in r:
                use.setdefault(i if i >= 0 else ~i, set()).add(g["id"])
    borders = linemerge([LineString(arcs[i]) for i, ids in use.items() if len(ids) == 2 and len(arcs[i]) > 1])
    out["states"] = line_layer(project(borders).simplify(0.6), 2)

    # ---- neighbours (Canada, Mexico, the Caribbean), a little fattened so no gap shows at the border
    print("neighbours…")
    world = load("countries-50m.json"); warcs = topo_arcs(world)
    wbox = box(*WORLD_BOX)
    others = []
    for g in world["objects"]["countries"]["geometries"]:
        if str(g.get("id")) == "840": continue
        for p in topo_polygons(warcs, g):
            p = make_valid(p)
            if p.intersects(wbox):
                others.append(p.intersection(dense_box(WORLD_BOX)))
    neighbours = project(unary_union(others)).buffer(3.0)
    out["world"] = poly_layer(neighbours.simplify(2.0), 1, min_area=60)

    # ---- lakes
    print("lakes…")
    lakes = [make_valid(shape(f["geometry"])) for f in load("ne_10m_lakes.geojson")["features"]]
    lakes = project(unary_union([l for l in lakes if l.intersects(wbox)])).intersection(view)
    out["lakes"] = poly_layer(lakes.simplify(0.7), 4, min_area=45)

    # ---- built-up areas (a soft tint), kept on land
    print("towns…")
    urban_ll = unary_union([make_valid(shape(f["geometry"])) for f in load("ne_10m_urban_areas.geojson")["features"]
                            if f["properties"]["area_sqkm"] >= 20 and shape(f["geometry"]).intersects(nation_ll.envelope)])
    urban = project(urban_ll).buffer(0)
    out["urban"] = poly_layer(urban.intersection(nation.simplify(1.0)).simplify(0.6), 2, min_area=15)

    # ---- main highways and big rivers
    print("roads and rivers…")
    roads = [shape(f["geometry"]) for f in load("ne_10m_roads.geojson")["features"]
             if f["properties"].get("sov_a3") == "USA" and f["properties"].get("type") in ("Major Highway", "Beltway")]
    roads = project(linemerge(unary_union(roads))).intersection(nation.buffer(2))
    out["roads"] = line_layer(roads.simplify(0.35), 4, min_len=6)
    rivers = [shape(f["geometry"]) for f in load("ne_10m_rivers_lake_centerlines.geojson")["features"]
              if (f["properties"].get("scalerank") or 99) <= 6 and shape(f["geometry"]).intersects(nation_ll.envelope)]
    rivers = project(linemerge(unary_union(rivers))).intersection(nation.buffer(1))
    out["rivers"] = line_layer(rivers.simplify(0.4), 4, min_len=20)

    # ---- close-up patches: sharp coast, county lines, towns
    counties = [(f["properties"], make_valid(shape(f["geometry"]))) for f in load("cb_500k_2019_county.json")["features"]
                if f["properties"]["STATEFP"] not in SKIP_STATES]
    out["detail"] = {}
    for name, d in DETAIL.items():
        print("close-up:", name)
        b = box(*d["box"]); bd = dense_box(d["box"]); tol = d["tol"]
        inside = [g.intersection(bd) for _, g in counties if g.intersects(b)]
        land = project(unary_union(inside)).buffer(0)
        frame = project(bd)
        edges = project(unary_union([g.boundary for g in inside]))
        # county lines only: drop what runs along the coast or the box edge
        inner = edges.difference(land.boundary.buffer(0.05))
        town = urban.intersection(land)
        q = 20
        out["detail"][name] = {
            "frame": enc(frame.exterior.coords, 2), "frameq": 2,
            "land": poly_layer(land.simplify(tol), q, min_area=tol * tol * 6),
            "counties": line_layer(linemerge(inner).simplify(tol * 2) if not inner.is_empty else inner, q, min_len=1.5),
            "urban": poly_layer(town.simplify(max(tol, 0.25)), 8, min_area=3),
        }

    dest = ROOT / "content" / "atlas_shapes.json"
    dest.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")

    def count(o):
        if isinstance(o, dict):
            if "rings" in o: return sum(len(r) for r in o["rings"]) // 2
            if "lines" in o: return sum(len(r) for r in o["lines"]) // 2
            return {k: count(v) for k, v in o.items() if isinstance(v, dict)}
        return 0
    print(json.dumps(count(out), indent=1))
    print("wrote", dest, f"{dest.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
