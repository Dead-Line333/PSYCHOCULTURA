// A datamoshed pixel cloudscape: pale sky, acid-green ground, iridescent
// blobs, a rainbow smear, RGB split and glitch bands. Drawn in two passes at
// a low resolution; the browser stretches it into hard pixels.

const hex = (value) => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const clamp01 = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);

function sample(colors, t) {
  const x = clamp01(t) * (colors.length - 1);
  const index = Math.floor(x);
  return mix(colors[index], colors[Math.min(colors.length - 1, index + 1)], x - index);
}

const C = {
  cream: hex('#F8EDC4'),
  pale: hex('#FDF7DC'),
  yellow: hex('#F7D75A'),
  amber: hex('#FFB000'),
  acid: hex('#9BE000'),
  green: hex('#3E9E00'),
  lime: hex('#C9FF2E'),
  cyan: hex('#22E6FF'),
  ice: hex('#C4FAFF'),
  blue: hex('#2B5BFF'),
  violet: hex('#6E00C8'),
  purple: hex('#A51ACB'),
  magenta: hex('#DF007A'),
  hot: hex('#FF2E9A'),
  red: hex('#FF0044'),
  orange: hex('#FF6A00'),
  dark: hex('#2A0022'),
  deep: hex('#12000F'),
};

const RAINBOW = [C.hot, C.orange, C.yellow, C.lime, C.cyan, C.blue, C.violet, C.magenta];

const TINTS = [
  [C.magenta, C.hot, C.cyan],
  [C.violet, C.acid, C.yellow],
  [C.deep, C.magenta, C.lime],
  [C.blue, C.purple, C.ice],
  [C.orange, C.hot, C.acid],
  [C.green, C.cyan, C.magenta],
];

const rand = (n) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const rand2 = (a, b, c) => rand(a * 71.7 + b * 31.3 + c * 17.1);

export function paintTrip(ctx, w, h, time = 0) {
  const t = time;
  const scene = new Uint8ClampedArray(w * h * 4);

  const clouds = [
    { x: 0.13, y: 0.3, r: 0.4, s: 0.1, p: 0.4, tint: 0 },
    { x: 0.72, y: 0.18, r: 0.36, s: 0.13, p: 1.9, tint: 1 },
    { x: 0.54, y: 0.55, r: 0.44, s: 0.08, p: 3.3, tint: 2 },
    { x: 0.94, y: 0.66, r: 0.32, s: 0.12, p: 4.7, tint: 3 },
    { x: 0.17, y: 0.86, r: 0.38, s: 0.09, p: 5.3, tint: 4 },
    { x: 0.8, y: 0.92, r: 0.3, s: 0.11, p: 2.6, tint: 5 },
  ];
  for (const c of clouds) {
    c.cx = (c.x + Math.sin(t * c.s + c.p) * 0.045) * w;
    c.cy = (c.y + Math.cos(t * c.s * 1.3 + c.p) * 0.04) * h;
    c.rr = c.r * Math.min(w, h) * (1 + Math.sin(t * 0.22 + c.p) * 0.07);
  }

  const threshold = 0.28;

  // Pass one: the scene itself, at pixel resolution.
  for (let y = 0; y < h; y += 1) {
    const v = y / h;
    for (let x = 0; x < w; x += 1) {
      const u = x / w;
      const dither = ((x & 1) ^ (y & 1)) ? 6 : -6;

      const wx = u + 0.035 * Math.sin(v * 9 + t * 0.55) + 0.02 * Math.sin((u + v) * 13 - t * 0.4);
      const wy = v + 0.03 * Math.sin(u * 11 - t * 0.35);

      // Pale cream sky that warms downward.
      let col = mix(C.pale, C.cream, clamp01(wy * 0.7));
      col = mix(col, C.yellow, 0.25 * clamp01(wy * 1.4 - 0.2));

      // A broad diagonal rainbow, and the vertical smear on the left edge.
      const rb = Math.sin((wx * 1.2 + wy * 0.9) * 3.1 - t * 0.55) * 0.5 + 0.5;
      const rbCol = sample(RAINBOW, rb);
      const streak = Math.sin(wy * 7 + wx * 2 + t * 0.4) * 0.5 + 0.5;
      col = mix(col, rbCol, 0.07 + streak * 0.1);
      const left = clamp01((0.26 - wx) * 3);
      if (left > 0) {
        col = mix(col, sample(RAINBOW, (wy * 2.2 - t * 0.35) % 1), left * 0.46);
      }

      // Acid-green ground, with a wavy edge.
      const edge = 0.63 + 0.1 * Math.sin(wx * 5 + t * 0.25) + 0.04 * Math.sin(wx * 13 - t * 0.4);
      const green = clamp01((wy - edge) * 4.5);
      if (green > 0) {
        col = mix(col, green > 0.55 ? C.acid : C.green, green * 0.82);
        col = mix(col, C.lime, 0.12 * (0.5 + 0.5 * Math.sin(x * 0.9 + t * 1.2)));
      }

      // Iridescent cloud blobs.
      let dens = 0;
      let dominant = 0;
      let best = 0;
      for (let i = 0; i < clouds.length; i += 1) {
        const c = clouds[i];
        const dx = (x - c.cx) / c.rr;
        const dy = (y - c.cy) / c.rr;
        const q = Math.exp(-(dx * dx + dy * dy) * 1.5);
        const lump = 0.75 + 0.35 * Math.sin(x * 0.32 + y * 0.19 + t * 1.1 + i * 2.3) * Math.sin(y * 0.14 - t * 0.8 + i);
        dens += q * lump;
        if (q > best) {
          best = q;
          dominant = i;
        }
      }

      if (dens > threshold) {
        const tint = TINTS[dominant];
        const n = 0.5 + 0.5 * Math.sin(x * 0.5 + y * 0.28 + t * 1.3);
        let cloud = mix(tint[0], tint[1], clamp01((dens - threshold) * 2.2 + n * 0.25));
        if (n > 0.8) cloud = mix(cloud, tint[2], 0.62);
        else if (n < 0.18) cloud = mix(cloud, C.deep, 0.42);
        const rim = Math.abs(dens - threshold);
        if (rim < 0.05) {
          cloud = mix(cloud, sample(RAINBOW, 0.5 + 0.5 * Math.sin((x + y) * 0.2 + t * 0.8)), 0.72);
        }
        col = cloud;
      }

      // Ordered dither, then posterise: the texture of a limited palette.
      let r = Math.max(0, Math.min(255, col[0] + dither));
      let g = Math.max(0, Math.min(255, col[1] + dither));
      let b = Math.max(0, Math.min(255, col[2] + dither));
      r = Math.round(r / 16) * 16;
      g = Math.round(g / 16) * 16;
      b = Math.round(b / 16) * 16;

      // CRT scanline.
      if (y % 3 === 0) {
        r *= 0.86;
        g *= 0.86;
        b *= 0.86;
      }

      // Occasional bright pixel dust.
      if (rand2(x, y, Math.floor(t * 2)) > 0.996) {
        r = C.ice[0];
        g = C.ice[1];
        b = C.ice[2];
      }

      const i = (y * w + x) * 4;
      scene[i] = r;
      scene[i + 1] = g;
      scene[i + 2] = b;
      scene[i + 3] = 255;
    }
  }

  // Pass two: tear it apart with RGB split, glitch bands and debris.
  const image = ctx.createImageData(w, h);
  const data = image.data;
  const tick = Math.floor(t * 3);

  for (let y = 0; y < h; y += 1) {
    const band = Math.floor(y / 7);
    const hb = rand2(band, tick, 3);
    const shift = hb > 0.78 ? Math.round((rand2(band, tick, 4) - 0.5) * 12) : 0;
    const invert = hb > 0.95;
    const split = 1.2 + Math.sin(y * 0.22 + t * 2.2) * 0.9 + (hb > 0.78 ? 1.2 : 0);
    const rOff = Math.round(shift + split);
    const bOff = Math.round(shift - split);

    for (let x = 0; x < w; x += 1) {
      let sxg = x + shift;
      let sxr = x + rOff;
      let sxb = x + bOff;
      let sy = y;
      if (x < w * 0.18) sy = y + Math.round(Math.sin(x * 0.5 + t * 1.2) * 2);

      sxg = sxg < 0 ? 0 : sxg >= w ? w - 1 : sxg;
      sxr = sxr < 0 ? 0 : sxr >= w ? w - 1 : sxr;
      sxb = sxb < 0 ? 0 : sxb >= w ? w - 1 : sxb;
      sy = sy < 0 ? 0 : sy >= h ? h - 1 : sy;

      const ig = (sy * w + sxg) * 4;
      const ir = (sy * w + sxr) * 4;
      const ib = (sy * w + sxb) * 4;

      let r = scene[ir];
      let g = scene[ig + 1];
      let b = scene[ib + 2];

      if (invert) {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
      }

      // Corrupted 9x9 blocks.
      if (rand2(Math.floor(x / 9), Math.floor(y / 9), tick) > 0.985) {
        r = rand2(x, y, tick) * 255;
        g = rand2(y, x, tick + 1) * 255;
        b = rand2(x + y, tick, 7) * 255;
      }

      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }

  // Pixel debris: little torn-off bits of colour.
  const debrisTick = Math.floor(t * 2);
  for (let s = 0; s < 28; s += 1) {
    const dx = Math.floor(rand2(s, debrisTick, 11) * w);
    const dy = Math.floor(rand2(s, debrisTick, 12) * h);
    const colour = RAINBOW[Math.floor(rand2(s, debrisTick, 13) * RAINBOW.length)];
    const tall = rand2(s, debrisTick, 14) > 0.55;
    const size = 1 + Math.floor(rand2(s, debrisTick, 15) * 2);
    for (let oy = 0; oy < (tall ? 5 : size); oy += 1) {
      for (let ox = 0; ox < size; ox += 1) {
        const px = dx + ox;
        const py = dy + oy;
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const i = (py * w + px) * 4;
        data[i] = colour[0];
        data[i + 1] = colour[1];
        data[i + 2] = colour[2];
        data[i + 3] = 255;
      }
    }
  }

  ctx.putImageData(image, 0, 0);
}
