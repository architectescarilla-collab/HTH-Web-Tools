# HTH Web Tools

Internal browser tools for the Harry the Hirer design team. It's a static site built with
[Vite](https://vitejs.dev) and TypeScript, and deployed on Vercel.

| Tool | Path | Status |
|---|---|---|
| Texture Maker | `/texture-maker/` | Phase 2: 18 patterns in 4 categories with a searchable picker, solid colour, tile size, rows and columns, joints |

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
  patterns/                     One file per pattern, grouped by category
    types.ts                    Pattern contract (see below)
    geometry.ts                 Shape helpers and latticeFill for repeating motifs
    index.ts                    Pattern list
  render/texture.ts             Draws one seamless repeat to a canvas
  render/preview.ts             Tiles the repeat across the screen
  ui/panel.ts                   Side panel controls
  ui/picker.ts                  Choose Pattern pop-over (category, search)
  ui/icons.ts                   Pattern icons, drawn by the real pattern engine
```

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
