# HTH Web Tools

Internal browser tools for the Harry the Hirer design team. It's a static site built with
[Vite](https://vitejs.dev) and TypeScript, and deployed on Vercel.

| Tool | Path | Status |
|---|---|---|
| Texture Maker | `/texture-maker/` | v1 complete: 3D sphere / plane preview, None + 18 patterns, solid colour or uploaded image, tile size, rows and columns, joints, adjustments and tint, PNG/JPG export, settings files |
| Revit Material Library | `/revit-material-library/` | 254 bases / 370 HTH materials with texture maps, colour variants, filters, 3D sphere / plane view, map downloads, Open in Texture Maker |
| Furniture Package Tracker | `/package-tracker/` | 436 package types vs the H1 inventory: dashboard, tick-off cards, renamed files, CSV. Ticks are saved per browser, not shared |
| Material Tracker | none yet | Placeholder card: under development |

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check and build into dist/
```

## Deploy (Vercel)

1. In Vercel, choose **Add New → Project** and import this GitHub repo.
2. Vercel detects Vite on its own: the build command is `npm run build` and the output folder is `dist`.
3. Every push to `main` deploys to production, and every other branch gets a preview URL.
4. To keep the site internal, turn on **Settings → Deployment Protection → Vercel Authentication**.

## Layout

```
index.html                      Tools home page
texture-maker/index.html        Texture Maker page
public/                         Logo and favicon
src/shared/brand.css            HTH colours, font and buttons
src/texture-maker/
  main.ts                       Entry: connects the panel and the preview
  state.ts                      Settings, limits, autosave
  export.ts                     Image export, file naming, settings files
  material-image.ts             Uploaded image: decoding, and storage in this browser (IndexedDB)
  patterns/                     One file per pattern, grouped by category
    types.ts                    Pattern contract (see below)
    geometry.ts                 Shape helpers and latticeFill for repeating motifs
    index.ts                    Pattern list
  render/texture.ts             Draws one seamless repeat to a canvas
  render/preview.ts             Preview area: 3D sphere (default) or flat plane
  render/sphere.ts              Per-pixel lit sphere, texture wrapped at real size
  render/color.ts               Brightness, contrast, hue, saturation, invert and tint
  render/frame.ts               Each tile's direction and size (so the image follows the plank), seeded randomness
  ui/panel.ts                   Side panel controls
  ui/picker.ts                  Choose Pattern pop-over (category, search)
  ui/icons.ts                   Pattern icons, drawn by the real pattern engine
  ui/material.ts                Solid / Upload switch, drop zone, image layout, Shuffle
  ui/adjustments.ts             Adjustments pop-over
  ui/save.ts                    Save pop-over (download, Revit size, settings)
  ui/popover.ts                 Shared pop-over open/close behaviour
```

### Uploaded images

Uploaded images never leave the browser. The file is kept in IndexedDB so it comes back after a
reload, and anything over 4096 px is scaled down in memory. There are two layouts:

- **Real size**: the image is a material sample of a set width in mm. Each tile shows a random
  part of it, turned to run along the tile's length and flipped 180° at random.
- **Fit each tile**: every tile shows the whole image, scaled to cover the tile.

**Shuffle** changes the random seed. Every wrapped copy of a tile uses the same offsets, so the
texture stays seamless.

### Adjustments and tint

These apply to the tile faces only; joints keep their colour. The order is brightness →
contrast → hue → saturation → invert → tint (multiply), clamped after each step like CSS
filters, and results match the browser's own filters to within 3 colour levels. For a solid
colour only the one colour is adjusted. For an image, the tile faces are drawn on their own
layer and adjusted pixel by pixel: about 36 ms for a preview frame and about 0.4 s for 4096 px.

### Saving

- **Download** renders one seamless repeat as a PNG or JPG, 1024 to 8192 px wide or a custom
  width. Neither side goes over 8192 px. The file name carries the real size, e.g.
  `HTH_herringbone_400x100mm_repeat-1244.5x1159.6mm.png`.
- **Revit:** enter the repeat size (shown in the Save pop-over, with a Copy button) as the
  image's Width and Height in the Revit material, so one repeat is drawn at real size.
- **Settings files** (`*.hth-texture.json`) store every setting, plus any uploaded image as an
  embedded data URL, so the file can be opened on another computer with **Open…**.

### Adding a pattern

Create `src/texture-maker/patterns/<category>/<name>.ts` and export a `PatternDef`, then add it
to `PATTERNS` in `patterns/index.ts`.

`generate({ w, h, rows, cols })` receives the **module** size, which is the tile face plus one
joint. It returns the repeat's `width` and `height` in mm, plus the tile polygons. Tiles may run
past the repeat edge: the renderer wraps them around so the texture tiles seamlessly. Set
`rowStep` or `colStep` when the pattern only repeats every 2 (or more) rows or columns.

Other optional fields:

- `fit(w, h)`: for patterns that only repeat when the sizes keep a whole-number ratio, such as
  basketweave or hopscotch. It returns the nearest module sizes that work, and the app tells the
  user when their numbers change.
- `sizeLabels`: renames the Width and Height fields, e.g. `['Large', 'Small']`.
- `shade` on a tile: adds a light or shadow tint, used for the faces of Cubic.

For motifs that repeat on a slanted lattice, such as herringbone and hopscotch, use
`latticeFill(motif, t1, t2, width, height)` from `geometry.ts`.

To add another tool, create `<tool>/index.html` and add it to `vite.config.ts`.

## Revit Material Library

### Where the files live

| What | Where | Committed to GitHub? |
|---|---|---|
| Master texture maps (what Revit uses) | `HTH\_BIM\Textures` (the synced folder) | No |
| Material list (`materials.json`) | `public/revit-material-library/` | **Yes** |
| Sphere thumbnails (~10 KB each) and 1024 px previews | `public/revit-material-library/assets/` | **Yes**: served by the website |
| Original maps for **downloading** | Cloudflare R2 bucket `hth-material-library`, under `maps/` | No |

Only materials that have texture maps are listed: the library is for downloading maps.
Plain-colour materials are left out; add `--include-plain` to the build script to list them too.

### Bases and colour variants

Materials that share a main map are shown as **one card** with their colours inside. If the shared
map is a neutral **base** (its file name says *Base* or *Mask*, or the material only has a bump
map), each colour tints the base with its **shading colour**, which is where HTH records the
intended colour. Very dark colours are lifted slightly so the texture still reads. Shared
*coloured* photos (timbers, printed panels, fabric photos) are never tinted. Tinted bases also
offer **Try any colour**.

R2 is only used when someone clicks **Download**. Browsing, thumbnails and the 3D / plane views all
load from the website itself, so R2 stays far inside its free allowance (about 1 GB stored, and one
read per download).

### Updating the library

1. Add or replace maps in `HTH\_BIM\Textures`, and update the Material Audit data if materials changed.
2. Build the list, thumbnails and previews. Only new or changed files are re-made. Add `--force`
   to redo all thumbnails, or `--force-previews` to also redo the previews (slow).
   ```powershell
   python -I scripts/build_revit_library.py --audit "..\Material Audit\_data" --textures "..\..\..\_BIM\Textures"
   ```
3. Upload the originals to R2, which only sends changed files:
   ```powershell
   powershell -File scripts/sync-r2.ps1
   ```
4. Commit `public/revit-material-library/` and push. Vercel redeploys, and file links get a new
   version tag so nobody sees stale cached files.

### Cloudflare R2: one-time setup (needs your Cloudflare login)

1. In the Cloudflare dashboard, go to **Storage & databases → R2 Object Storage → Create bucket**
   and name it `hth-material-library`.
2. In the bucket's **Settings → Public access**, enable the **r2.dev** public URL (or connect a
   custom domain). Copy the URL.
3. Under **R2 → Manage API tokens**, create a token with *Object Read & Write* on this bucket. Then run
   `rclone config` and add an `s3` remote named `r2` (provider *Cloudflare*, with your token's
   access key, secret and account endpoint). The keys stay in rclone's config on your PC and never
   go in this repo.
4. In Vercel, go to **Settings → Environment Variables** and set `VITE_LIBRARY_DOWNLOADS` to the
   bucket's public URL (no trailing slash). Then redeploy.

No CORS rule is needed: the site never reads pixels from R2, it only links to the files.

Locally, `npm run dev` serves downloads straight from `HTH\_BIM\Textures`, so R2 isn't needed to
work on the site.

## Furniture Package Tracker

The task list, renamed files and starting ticks live in `src/package-tracker/data.json`, which is
generated from the "Furniture package type tracker" Claude artifact. To refresh it after the artifact
changes, save the artifact's page as `../furniture-tracker/index.html`, then run:

```bash
npm run sync:packages                    # or: npm run sync:packages -- path/to/index.html
```

Ticks made on the website stay in that browser (`src/package-tracker/ticks.ts`) and are kept on top of
the synced ones. They aren't sent back to the artifact or shown to other people.
