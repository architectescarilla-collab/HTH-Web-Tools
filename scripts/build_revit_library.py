"""
Build the data for the Revit Material Library from the HTH Material Audit.

Reads (never changes):
  <audit>/master_plan.tsv       old material name -> HTH standard name, per family
  <audit>/analysis.json         shading / appearance colour per family material
  <audit>/families_json/*.json  appearance assets (texture real-world size)
  <audit>/texture_library.json  centralised texture maps -> materials, map type
  <textures>/                   the centralised maps themselves (HTH\\_BIM\\Textures)

Writes (all committed to the repo and served by the website itself):
  public/revit-material-library/materials.json
  public/revit-material-library/assets/thumbs/<slug>.webp    sphere thumbnail per material
  public/revit-material-library/assets/previews/<file>.jpg   small web copy of each map (1024 px)

Only the original maps (<textures>) go to Cloudflare R2, for downloading
(scripts/sync-r2.ps1). Re-run whenever materials or maps change.

Usage:
  python -I scripts/build_revit_library.py --audit "<Material Audit>/_data" \\
      --textures "<HTH>/_BIM/Textures"
"""

from __future__ import annotations

import argparse
import collections
import csv
import glob
import json
import math
import os
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None  # large scans are expected

CLS_LABELS = {
    "FAB": "Fabric", "PNT": "Paint", "MTL": "Metal", "TIM": "Timber", "STN": "Stone",
    "RAT": "Rattan", "TIL": "Tile", "PLS": "Plastic", "LAM": "Laminate", "LEA": "Leather",
    "ACR": "Acrylic", "GLS": "Glass", "GRP": "GRP", "PWC": "Powder Coat", "GEN": "General",
    "TBC": "Unclassified",
}
SLOT_TO_MAP = {"generic_diffuse": "colour", "generic_bump_map": "bump", "generic_cutout": "cutout"}
INCH_MM = 25.4
THUMB_PX = 320
PREVIEW_MAX = 1024  # enough for the on-screen 3D / plane view; keeps the site small
DEFAULT_SIZE_MM = 600.0


def slugify(name: str) -> str:
    s = re.sub(r"^HTH\s*-\s*", "", name)
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def parse_name(name: str) -> dict:
    parts = [p.strip() for p in name.split(" - ")]
    _, cls, brand, colour, finish = (parts + [""] * 5)[:5]
    return {"cls": cls, "brand": brand, "colour": colour, "finish": finish}


def most_common(values):
    values = [tuple(v) if isinstance(v, list) else v for v in values if v is not None]
    if not values:
        return None
    v = collections.Counter(values).most_common(1)[0][0]
    return list(v) if isinstance(v, tuple) else v


# ---------- sphere thumbnail (same maths as src/texture-maker/render/sphere.ts) ----------

L = np.array([-0.45, 0.55, 0.7]); L /= np.linalg.norm(L)
H = L + np.array([0, 0, 1.0]); H /= np.linalg.norm(H)


def render_sphere(tex: np.ndarray, rep_mm: tuple[float, float], size: int, yaw=-0.5, pitch=-0.32) -> Image.Image:
    """tex: HxWx3 float array of one repeat. Returns an RGBA image size x size."""
    ss = 2  # supersample for a smooth edge and texture
    n = size * ss
    R = n / 2 - 1
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float64)
    dx = (xs + 0.5 - n / 2) / R
    dy = (ys + 0.5 - n / 2) / R
    r2 = dx * dx + dy * dy
    inside = r2 <= 1
    r2c = np.minimum(r2, 1)
    nx, ny, nz = dx, -dy, np.sqrt(1 - r2c)

    cp, sp, cy, sy = math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw)
    y1 = ny * cp - nz * sp
    z1 = ny * sp + nz * cp
    x2 = nx * cy + z1 * sy
    z2 = -nx * sy + z1 * cy

    rep_w, rep_h = rep_mm
    D = max(1000.0, 1.25 * max(rep_w, rep_h))
    around = max(1, round(math.pi * D / rep_w))
    down = (math.pi * D / 2) / rep_h
    u = (np.arctan2(x2, z2) / (2 * math.pi) + 0.5) * around
    v = (np.arccos(np.clip(y1, -1, 1)) / math.pi) * down
    th, tw = tex.shape[:2]
    tx = ((u % 1) * tw).astype(np.int64) % tw
    ty = ((v % 1) * th).astype(np.int64) % th
    col = tex[ty, tx]

    diff = np.maximum(0, nx * L[0] + ny * L[1] + nz * L[2])
    shade = 0.42 + 0.68 * diff
    nh = np.maximum(0, nx * H[0] + ny * H[1] + nz * H[2])
    spec = 46 * nh ** 48
    rgb = np.clip(col * shade[..., None] + spec[..., None], 0, 255)
    alpha = np.where(inside, 255, 0)
    out = np.dstack([rgb, alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA").resize((size, size), Image.LANCZOS)


def texture_for_sphere(path: Path | None, tint, px_per_mm: float, rep_mm) -> np.ndarray:
    """One repeat as an RGB float array at a resolution suited to the thumbnail."""
    if path is None:
        rgb = tint or (180, 180, 180)
        return np.full((4, 4, 3), rgb, dtype=np.float64)
    img = Image.open(path).convert("RGB")
    w = max(16, min(1024, int(rep_mm[0] * px_per_mm)))
    h = max(16, min(1024, int(rep_mm[1] * px_per_mm)))
    arr = np.asarray(img.resize((w, h), Image.LANCZOS), dtype=np.float64)
    return arr


# ---------- grouping helpers ----------

def visible_tint(tint) -> list:
    """Lift very dark colours a little so the weave or grain still shows (as on real black fabric).
    Same rule as visibleTint() in src/revit-material-library/detail.ts."""
    r, g, b = tint
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    lift = max(0.0, 40 - lum)
    return [min(255.0, c + lift) for c in tint]


def tint_texture(tex: np.ndarray, tint) -> np.ndarray:
    """Keep the texture's light and shade, but make its average the given colour."""
    lum = tex @ np.array([0.2126, 0.7152, 0.0722])
    mean = max(lum.mean(), 1.0)
    return np.clip((lum / mean)[..., None] * np.array(visible_tint(tint), dtype=np.float64), 0, 255)


def cover_variant(vs: list) -> dict:
    """The colour to show on the card: a mid-tone reads best as a thumbnail."""
    return min(vs, key=lambda v: abs(0.2126 * v["tint"][0] + 0.7152 * v["tint"][1] + 0.0722 * v["tint"][2] - 140))


_NOISE = {"hth", "shared", "generic", "base", "mask", "bump", "cutout", "diff", "diffuse"}


def colours_differ(vs: list) -> bool:
    """True when the materials' shading colours are noticeably different."""
    cols = np.array([v["tint"] for v in vs], dtype=np.float64)
    return float(np.abs(cols[:, None, :] - cols[None, :, :]).sum(axis=2).max()) > 40


def base_title(base_file: str, vs: list, tinted: bool) -> str:
    """A readable name for a shared base, e.g. HTH_FAB_Cameo_Base.jpg -> "Cameo"."""
    if tinted and len(vs) > 2:
        # Colour variants often share leading words: "Finley Weave Black / Blue" -> "Finley Weave".
        names = [v["colour"].split() for v in vs]
        common = []
        for words in zip(*names):
            if len({w.lower() for w in words}) != 1:
                break
            common.append(words[0])
        if common:
            return " ".join(common)
    parts = re.split(r"[_\-\s]+", Path(base_file).stem)
    category = vs[0]["category"].lower()
    words = [w for w in parts if w.lower() not in _NOISE and w.upper() not in CLS_LABELS]
    if len(words) > 1 and words[0].lower() == category:
        words = words[1:]  # "Fabric Margot Charcoal" -> "Margot Charcoal"
    title = " ".join(words).strip()
    if not title:
        brands = {v["brand"] for v in vs if v["brand"] not in ("Generic", "")}
        title = brands.pop() if len(brands) == 1 else vs[0]["category"]
    return title


def variant_label(v: dict) -> str:
    """How a single material reads on its own: its colour (and finish, if known)."""
    if v["colour"] and v["colour"] != "TBC":
        return v["colour"]
    return re.sub(r"^HTH - ", "", v["name"])


# ---------- main ----------

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--audit", required=True, help="Material Audit/_data folder")
    ap.add_argument("--textures", required=True, help="centralised texture folder (_BIM/Textures)")
    ap.add_argument("--out", default="public/revit-material-library/assets",
                    help="folder for thumbnails and previews (served by the website)")
    ap.add_argument("--force", action="store_true", help="re-make all thumbnails (fast)")
    ap.add_argument("--force-previews", action="store_true",
                    help="also re-make all previews from the originals (slow: reads every full-size map)")
    ap.add_argument("--json", default="public/revit-material-library/materials.json")
    ap.add_argument("--limit", type=int, default=0, help="only the first N materials (testing)")
    ap.add_argument("--include-plain", action="store_true",
                    help="also list materials with no texture maps (plain colours); off by default, "
                         "since the library is for downloading maps")
    args = ap.parse_args()

    audit = Path(args.audit)
    textures = Path(args.textures)
    out = Path(args.out)
    (out / "thumbs").mkdir(parents=True, exist_ok=True)
    (out / "previews").mkdir(parents=True, exist_ok=True)

    # 1. Standard names, their families and old names.
    plan = list(csv.reader(open(audit / "master_plan.tsv", encoding="utf-8"), delimiter="\t"))
    mats: dict[str, dict] = {}
    old_to_new: dict[tuple[str, str], str] = {}
    for fam, old, new, cls_label, desc, keywords, *_ in plan:
        m = mats.setdefault(new, {"families": set(), "desc": desc, "keywords": set(), "rgb": [], "asset": [], "gloss": []})
        m["families"].add(Path(fam).stem)
        m["keywords"].update(k.strip() for k in keywords.split(",") if k.strip() and k.strip() != "HTH")
        old_to_new[(fam, old)] = new

    # 2. Colours from the audit analysis.
    analysis = json.load(open(audit / "analysis.json", encoding="utf-8"))
    for rec in analysis["materials"]:
        new = old_to_new.get((rec["family"], rec["material"]))
        if not new:
            continue
        m = mats[new]
        m["rgb"].append(rec.get("shading_rgb"))
        m["asset"].append(rec.get("asset_color"))
        m["gloss"].append(rec.get("glossiness"))

    # 3. Real-world texture size per material and map slot, from the appearance assets.
    sizes: dict[tuple[str, str], list] = collections.defaultdict(list)
    for f in glob.glob(str(audit / "families_json" / "*.json")):
        d = json.load(open(f, encoding="utf-8"))
        fam = d.get("path", "")
        for mm in d.get("materials", []):
            new = old_to_new.get((fam, mm.get("name")))
            if not new:
                continue
            for key, val in (mm.get("asset") or {}).items():
                slot = key.split("@")[0]
                if slot in SLOT_TO_MAP and isinstance(val, dict) and val.get("texture_RealWorldScaleX"):
                    sx = val["texture_RealWorldScaleX"] * INCH_MM
                    sy = (val.get("texture_RealWorldScaleY") or val["texture_RealWorldScaleX"]) * INCH_MM
                    sizes[(new, SLOT_TO_MAP[slot])].append((round(sx, 1), round(sy, 1)))

    # 4. Centralised maps.
    lib = json.load(open(audit / "texture_library.json", encoding="utf-8"))
    maps_by_mat: dict[str, list] = collections.defaultdict(list)
    for t in lib:
        for new in t["materials"]:
            if new in mats:
                maps_by_mat[new].append(t)

    previews: dict[str, dict] = {}

    def preview_for(file: str) -> dict | None:
        """Web JPG copy of a map (cached); returns its info."""
        if file in previews:
            return previews[file]
        src = textures / file
        if not src.exists():
            print(f"  ! missing map {file}", file=sys.stderr)
            previews[file] = None
            return None
        img = Image.open(src)
        w, h = img.size
        dst = out / "previews" / (Path(file).stem + ".jpg")
        if args.force_previews or not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
            im = img.convert("RGB")
            im.thumbnail((PREVIEW_MAX, PREVIEW_MAX), Image.LANCZOS)
            im.save(dst, "JPEG", quality=82, optimize=True, progressive=True)
        previews[file] = {"preview": f"previews/{dst.name}", "width": w, "height": h, "bytes": src.stat().st_size}
        return previews[file]

    # 5. One record per material (a "variant"), with its maps and colour.
    variants = []
    names = sorted(mats)
    if args.limit:
        names = names[: args.limit]
    for name in names:
        m = mats[name]
        info = parse_name(name)
        rgb = most_common(m["rgb"]) or [180, 180, 180]
        asset = most_common(m["asset"])
        maps = []
        seen = set()
        for t in sorted(maps_by_mat.get(name, []), key=lambda t: ["colour", "bump", "cutout"].index(t["map"])):
            if t["file"] in seen:
                continue
            seen.add(t["file"])
            p = preview_for(t["file"])
            if not p:
                continue
            size = most_common(sizes.get((name, t["map"]), []))
            maps.append({"type": t["map"], "file": t["file"], "url": f"maps/{t['file']}", **p,
                         "sizeMm": size})
        if not maps and not args.include_plain:
            continue  # plain colour: nothing to download
        main = next((x for x in maps if x["type"] == "colour"), None) or (maps[0] if maps else None)
        variants.append({
            "id": slugify(name),
            "name": name,
            **info,
            "category": CLS_LABELS.get(info["cls"], info["cls"]),
            "description": m["desc"],
            "tags": sorted(m["keywords"], key=str.lower),
            # The shading colour is where HTH records each variant's intended colour;
            # the appearance colour is often Revit's default grey.
            "tint": rgb,
            "rgb": rgb,
            "appearanceRgb": asset,
            "glossiness": most_common(m["gloss"]),
            "families": sorted(m["families"], key=str.lower),
            "maps": maps,
            "_main": main["file"] if main else f"plain:{slugify(name)}",
            "_mainMap": main,
        })

    # 6. Group variants that share a base map: one card per base, colour variants inside.
    by_base: dict[str, list] = collections.defaultdict(list)
    for v in variants:
        by_base[v["_main"]].append(v)

    records = []
    for i, (base, vs) in enumerate(sorted(by_base.items()), 1):
        vs.sort(key=lambda v: v["colour"].lower())
        main = vs[0]["_mainMap"]
        rep = tuple(main["sizeMm"]) if main and main.get("sizeMm") else (DEFAULT_SIZE_MM, DEFAULT_SIZE_MM)
        D = max(1000.0, 1.25 * max(rep))
        px_per_mm = (2 * THUMB_PX) / D * 1.5
        if main:
            tex = texture_for_sphere(out / main["preview"], None, px_per_mm, rep)
        else:
            tex = texture_for_sphere(None, vs[0]["tint"], px_per_mm, rep)
        # Tint only real bases, whose colour lives in each material's shading colour:
        # - the only image is a bump map (no colour image at all), or
        # - several differently coloured materials share a map named as a base / mask.
        # Anything else (timber, marble, a printed panel, a fabric photo) is shown as it is.
        tinted = bool(main) and (
            main["type"] != "colour"
            or (len(vs) > 1 and colours_differ(vs) and re.search(r"(base|mask)", main["file"], re.I) is not None)
        )
        avg = [int(round(c)) for c in tex.reshape(-1, 3).mean(axis=0)]
        for v in vs:
            v["swatch"] = v["tint"] if tinted else avg
        cover = cover_variant(vs) if tinted else vs[0]
        thumb_tex = tint_texture(tex, cover["tint"]) if tinted and main else tex

        gid = slugify(Path(base).stem) if main else vs[0]["id"]
        thumb = out / "thumbs" / f"{gid}.webp"
        src_file = textures / main["file"] if main else None
        stale = not thumb.exists() or (src_file and src_file.exists() and thumb.stat().st_mtime < src_file.stat().st_mtime)
        if args.force or stale:
            render_sphere(thumb_tex, rep, THUMB_PX).save(thumb, "WEBP", quality=82, method=6)

        for v in vs:
            v.pop("_main")
            v.pop("_mainMap")
        brands = {v["brand"] for v in vs}
        records.append({
            "id": gid,
            "title": base_title(base, vs, tinted) if len(vs) > 1 else variant_label(vs[0]),
            "cls": most_common([v["cls"] for v in vs]),
            "category": most_common([v["category"] for v in vs]),
            "brand": brands.pop() if len(brands) == 1 else "Various",
            "tinted": tinted,
            "cover": cover["id"],
            "thumb": f"thumbs/{gid}.webp",
            "variants": vs,
        })
        if i % 50 == 0 or i == len(by_base):
            print(f"  {i}/{len(by_base)} bases")

    # Remove thumbnails and previews that no listed material uses any more.
    keep = {r["thumb"] for r in records} | {m["preview"] for r in records for v in r["variants"] for m in v["maps"]}
    removed = 0
    for sub in ("thumbs", "previews") if not args.limit else ():  # never prune on a test run
        for f in (out / sub).iterdir():
            if f"{sub}/{f.name}" not in keep:
                f.unlink()
                removed += 1
    if removed:
        print(f"Removed {removed} unused thumbnails/previews.")

    Path(args.json).parent.mkdir(parents=True, exist_ok=True)
    payload = {"generated": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
               "version": 2, "count": len(records), "variantCount": len(variants), "bases": records}
    Path(args.json).write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    shared = sum(1 for r in records if len(r["variants"]) > 1)
    print(f"Wrote {args.json}: {len(records)} bases ({shared} with several colours), "
          f"{len(variants)} materials, {len(previews)} previews.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
