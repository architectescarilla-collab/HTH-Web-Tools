/**
 * 3D sphere preview, drawn per pixel on a 2D canvas (no 3D library).
 *
 * The texture wraps around the sphere at real size: the sphere has a real
 * diameter in mm, and a whole number of repeats goes round the equator so
 * there is no seam at the back. Lit with soft diffuse light and a small
 * highlight; the edge is anti-aliased.
 */

export interface SphereTexture {
  /** Pixels of one repeat. */
  data: ImageData;
  /** Size of one repeat in mm. */
  repW: number;
  repH: number;
}

export interface SphereView {
  /** Rotation in radians: yaw turns about the vertical axis, pitch tilts. */
  yaw: number;
  pitch: number;
}

/** Real diameter of the preview sphere, mm: big enough to show several repeats. */
export function sphereDiameterMm(repW: number, repH: number): number {
  return Math.max(1000, 1.25 * Math.max(repW, repH));
}

/** Texture resolution worth rendering for a sphere `radiusPx` device pixels across. */
export function sphereTexturePxPerMm(radiusPx: number, repW: number, repH: number): number {
  return ((2 * radiusPx) / sphereDiameterMm(repW, repH)) * 1.25;
}

// Light from the upper left, slightly in front.
const L = normalise([-0.45, 0.55, 0.7]);
// Half-vector between the light and the viewer, for the highlight.
const H = normalise([L[0], L[1], L[2] + 1]);

function normalise(v: number[]): [number, number, number] {
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
}

/**
 * Draw the sphere into `out` (a transparent ImageData `size` × `size`),
 * centred, with radius `size / 2 - 1` pixels.
 */
export function renderSphere(out: ImageData, tex: SphereTexture, view: SphereView): void {
  const size = out.width;
  const R = size / 2 - 1;
  const cx = size / 2;
  const cy = size / 2;
  const o = out.data;
  o.fill(0);

  const t = tex.data.data;
  const tw = tex.data.width;
  const th = tex.data.height;

  const D = sphereDiameterMm(tex.repW, tex.repH);
  // Whole number of repeats around the equator, so the texture meets itself at the back.
  const around = Math.max(1, Math.round((Math.PI * D) / tex.repW));
  // Pole to pole is half the circumference; it needn't be a whole number of repeats.
  const down = (Math.PI * D) / 2 / tex.repH;

  const cyaw = Math.cos(view.yaw);
  const syaw = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch);
  const sp = Math.sin(view.pitch);
  const TWO_PI = Math.PI * 2;

  for (let py = 0; py < size; py++) {
    const dy = (py + 0.5 - cy) / R;
    for (let px = 0; px < size; px++) {
      const dx = (px + 0.5 - cx) / R;
      let r2 = dx * dx + dy * dy;
      const distPx = Math.sqrt(r2) * R;
      const alpha = R - distPx + 0.5; // 1 inside, fading over the last pixel
      if (alpha <= 0) continue;
      if (r2 > 1) r2 = 1;

      // Surface normal facing the viewer (y up).
      const nx = dx;
      const ny = -dy;
      const nz = Math.sqrt(1 - r2);

      // Undo the view rotation to find the point on the unrotated sphere:
      // tilt back by pitch (about x), then turn back by yaw (about y).
      const y1 = ny * cp - nz * sp;
      const z1 = ny * sp + nz * cp;
      const x2 = nx * cyaw + z1 * syaw;
      const z2 = -nx * syaw + z1 * cyaw;

      // Longitude / latitude → texture position (in repeats), wrapped into one repeat.
      const u = (Math.atan2(x2, z2) / TWO_PI + 0.5) * around;
      const v = (Math.acos(y1 < -1 ? -1 : y1 > 1 ? 1 : y1) / Math.PI) * down;
      let fx = (u - Math.floor(u)) * tw - 0.5;
      let fy = (v - Math.floor(v)) * th - 0.5;
      if (fx < 0) fx += tw;
      if (fy < 0) fy += th;

      // Bilinear sample, wrapping at the repeat edges.
      const x0 = fx | 0;
      const y0 = fy | 0;
      const ax = fx - x0;
      const ay = fy - y0;
      const xa = x0 % tw;
      const xb = (x0 + 1) % tw;
      const ya = (y0 % th) * tw;
      const yb = ((y0 + 1) % th) * tw;
      const i00 = (ya + xa) * 4;
      const i10 = (ya + xb) * 4;
      const i01 = (yb + xa) * 4;
      const i11 = (yb + xb) * 4;
      const w00 = (1 - ax) * (1 - ay);
      const w10 = ax * (1 - ay);
      const w01 = (1 - ax) * ay;
      const w11 = ax * ay;

      // Light (in view space, so it stays put while the sphere turns).
      const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const shade = 0.42 + 0.68 * diff;
      const nh = Math.max(0, nx * H[0] + ny * H[1] + nz * H[2]);
      const spec = 46 * Math.pow(nh, 48);

      const j = (py * size + px) * 4;
      o[j] = (t[i00] * w00 + t[i10] * w10 + t[i01] * w01 + t[i11] * w11) * shade + spec;
      o[j + 1] = (t[i00 + 1] * w00 + t[i10 + 1] * w10 + t[i01 + 1] * w01 + t[i11 + 1] * w11) * shade + spec;
      o[j + 2] = (t[i00 + 2] * w00 + t[i10 + 2] * w10 + t[i01 + 2] * w01 + t[i11 + 2] * w11) * shade + spec;
      o[j + 3] = alpha >= 1 ? 255 : alpha * 255;
    }
  }
}
