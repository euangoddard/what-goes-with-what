/**
 * Draws the favicon, the app icons and the share (Open Graph) image into public/.
 *
 * The favicon is the plate's rim: the families, each as wide as its share of the
 * flavours, round a red-ringed dot. The share image is the plate with lamb and
 * mint in the cupboard, beside the title.
 *
 *   node scripts/make_icons.ts
 *
 * Needs Node 22.18 or later (it runs TypeScript directly) and rsvg-convert
 * (`brew install librsvg`). The text uses the same Fontsource fonts as the page.
 */
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { inflateSync } from "node:zlib";
import data from "../src/data/pairings.json" with { type: "json" };
import { wash } from "../src/lib/families.ts";
import { drawFood } from "../src/lib/foods.ts";

const OUT = resolve(import.meta.dirname, "../public");
const DESK = "#e3dac8";
const PAPER = "#fbf6ec";
const INK = "#2a2b2f";
const SOFT = "#6f6150";
const RED = "#b23a38";

const n1 = (v: number) => Math.round(v * 10) / 10;
const rad = (a: number) => (a * Math.PI) / 180;
const at = (cx: number, cy: number, r: number, a: number) =>
  `${n1(cx + r * Math.cos(rad(a)))} ${n1(cy + r * Math.sin(rad(a)))}`;
const ring = (
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a0: number,
  a1: number,
) => {
  const big = a1 - a0 > 180 ? 1 : 0;
  return (
    `M${at(cx, cy, r1, a0)}A${r1} ${r1} 0 ${big} 1 ${at(cx, cy, r1, a1)}` +
    `L${at(cx, cy, r0, a1)}A${r0} ${r0} 0 ${big} 0 ${at(cx, cy, r0, a0)}Z`
  );
};

const STEP = 360 / data.flavours.length;
const families = (() => {
  let i = 0;
  return data.families.map((name) => {
    const n = data.flavours.filter((f) => f.family === name).length;
    const a0 = -90 + i * STEP;
    i += n;
    return { name, a0, a1: a0 + n * STEP };
  });
})();

/** The rim, painted in the families. */
const rim = (cx: number, cy: number, r0: number, r1: number, w: number) =>
  families
    .map(
      (f) =>
        `<path d="${ring(cx, cy, r0, r1, f.a0, f.a1)}" fill="${wash(f.name)}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`,
    )
    .join("");

/** The icon: a plate, its family rim, and a red-ringed dot in the middle. */
const icon = (background: string | null, pad = 0) => {
  const s = 64 + pad * 2;
  const c = s / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}">
${background ? `<rect width="${s}" height="${s}" fill="${background}"/>` : ""}
<circle cx="${c}" cy="${c}" r="30.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.4"/>
${rim(c, c, 17, 29.3, 1)}
<circle cx="${c}" cy="${c}" r="5" fill="${wash("Citrusy")}" stroke="${INK}" stroke-width="1.6"/>
<circle cx="${c}" cy="${c}" r="9.5" fill="none" stroke="${RED}" stroke-width="2.4"/>
</svg>
`;
};

/** The plate as the app draws it, in its 760 box, with these flavours in the cupboard. */
const plate = (have: string[]) => {
  const C = 380;
  const [RIM, BAND_OUT, BAND_IN, DOT_R, FOOD_R] = [372, 358, 330, 194, 164];
  const angleOf = (i: number) => -90 + (i + 0.5) * STEP;
  const index = new Map(data.flavours.map((f, i) => [f.id, i]));
  const matches = new Map<string, string[]>();
  for (const [a, b] of data.pairings)
    for (const [x, y] of [
      [a, b],
      [b, a],
    ])
      if (have.includes(x) && !have.includes(y))
        matches.set(y, [...(matches.get(y) ?? []), x]);
  const pt = (r: number, a: number) => at(C, C, r, a).split(" ").map(Number);

  const strings = [...matches].flatMap(([id, hs]) =>
    hs.map((h) => {
      const [ax, ay] = pt(FOOD_R - 14, angleOf(index.get(h)!));
      const [bx, by] = pt(DOT_R - 4, angleOf(index.get(id)!));
      const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
      const ctl = `${n1(mx + (C - mx) * 0.55)} ${n1(my + (C - my) * 0.55)}`;
      return `<path d="M${ax} ${ay}Q${ctl} ${bx} ${by}" fill="none" stroke="${SOFT}" stroke-width="1" opacity=".5"/>`;
    }),
  );
  const marks = data.flavours.map((f, i) => {
    const a = angleOf(i);
    const [dx, dy] = pt(DOT_R, a);
    const [fx, fy] = pt(FOOD_R, a);
    const m = matches.get(f.id)?.length ?? 0;
    if (have.includes(f.id))
      return `<g transform="translate(${n1(fx - 34)} ${n1(fy - 34)}) scale(1.7)">${drawFood(f.id)}</g>`;
    if (!m)
      return `<circle cx="${dx}" cy="${dy}" r="1.8" fill="#8a8174" opacity=".55"/>`;
    const r = n1(3.4 * Math.sqrt(m));
    return (
      `<circle cx="${dx}" cy="${dy}" r="${r}" fill="${wash(f.family)}" stroke="${INK}" stroke-width="1.1"/>` +
      (m === have.length
        ? `<circle cx="${dx}" cy="${dy}" r="${r + 4}" fill="none" stroke="${RED}" stroke-width="1.5"/>`
        : "")
    );
  });

  return `<ellipse cx="${C}" cy="${C + RIM - 4}" rx="${RIM * 0.82}" ry="14" fill="#676976" opacity=".14"/>
<circle cx="${C}" cy="${C}" r="${RIM}" fill="url(#plate-light)" stroke="${INK}" stroke-width="1.4"/>
${rim(C, C, BAND_IN, BAND_OUT, 1.2)}
<circle cx="${C}" cy="${C}" r="${BAND_IN - 6}" fill="none" stroke="#8a8174" stroke-width=".8" opacity=".6"/>
<circle cx="${C}" cy="${C}" r="${RIM - 5}" fill="none" stroke="#8a8174" stroke-width=".6" opacity=".5"/>
${strings.join("\n")}
${marks.join("\n")}`;
};

/** The share image, 1200 × 630: a paper sheet on the desk, the title, and the plate. */
const share =
  () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
<defs>
  <radialGradient id="plate-light" cx="40%" cy="35%" r="70%">
    <stop offset="0" stop-color="#fffdf8"/><stop offset="1" stop-color="#f6efe2"/>
  </radialGradient>
</defs>
<rect width="1200" height="630" fill="${DESK}"/>
<rect x="36" y="36" width="1128" height="558" rx="4" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/>
<g font-family="Young Serif" font-size="84" fill="${INK}" letter-spacing="-1">
  <text x="92" y="214">What goes</text>
  <text x="92" y="306">with what</text>
</g>
<g font-family="Gaegu" font-weight="700" font-size="38" fill="${RED}">
  <text x="96" y="388">Tell it what's in the cupboard.</text>
  <text x="96" y="432">It'll tell you what to add.</text>
</g>
<text x="96" y="526" font-family="DM Sans" font-size="21" fill="${SOFT}">${data.flavours.length} flavours · ${data.families.length} families · ${data.pairings.length.toLocaleString("en-GB")} pairings</text>
<g transform="translate(626 51) scale(.69)">${plate(["lamb", "mint"])}</g>
</svg>
`;

/** Unpacks a WOFF 1 font, which is zlib-compressed TrueType tables, back into a .ttf. */
const woffToTtf = (woff: Buffer) => {
  const flavor = woff.readUInt32BE(4);
  const count = woff.readUInt16BE(12);
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 44 + i * 20;
    const [offset, compLength, origLength] = [4, 8, 12].map((o) =>
      woff.readUInt32BE(at + o),
    );
    const raw = woff.subarray(offset, offset + compLength);
    return {
      tag: woff.readUInt32BE(at),
      checksum: woff.readUInt32BE(at + 16),
      body: compLength < origLength ? inflateSync(raw) : raw,
    };
  });
  const pow = 2 ** Math.floor(Math.log2(count));
  const head = Buffer.alloc(12 + count * 16);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(count, 4);
  head.writeUInt16BE(pow * 16, 6); // searchRange
  head.writeUInt16BE(Math.log2(pow), 8); // entrySelector
  head.writeUInt16BE(count * 16 - pow * 16, 10); // rangeShift
  const bodies: Buffer[] = [];
  let offset = head.length;
  tables.forEach((t, i) => {
    head.writeUInt32BE(t.tag, 12 + i * 16);
    head.writeUInt32BE(t.checksum, 16 + i * 16);
    head.writeUInt32BE(offset, 20 + i * 16);
    head.writeUInt32BE(t.body.length, 24 + i * 16);
    const padded = Buffer.alloc(Math.ceil(t.body.length / 4) * 4);
    t.body.copy(padded);
    bodies.push(padded);
    offset += padded.length;
  });
  return Buffer.concat([head, ...bodies]);
};

// rsvg-convert finds the fonts through a fontconfig file that points at a folder of the
// Fontsource fonts the text needs, Latin subsets only, unpacked to .ttf for FreeType.
const tmp = mkdtempSync(join(tmpdir(), "icons-"));
const fontsDir = join(tmp, "fonts");
mkdirSync(fontsDir);
for (const font of [
  "young-serif/files/young-serif-latin-400-normal.woff",
  "gaegu/files/gaegu-latin-700-normal.woff",
  "dm-sans/files/dm-sans-latin-400-normal.woff",
]) {
  const woff = readFileSync(
    resolve(import.meta.dirname, "../node_modules/@fontsource", font),
  );
  writeFileSync(
    join(fontsDir, font.split("/").pop()!.replace(".woff", ".ttf")),
    woffToTtf(woff),
  );
}
const fontconfig = join(tmp, "fonts.conf");
writeFileSync(
  fontconfig,
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${fontsDir}</dir><cachedir>${tmp}</cachedir></fontconfig>`,
);
const render = (svg: string, out: string, width: number, height = width) => {
  const src = join(tmp, "in.svg");
  writeFileSync(src, svg);
  execFileSync(
    "rsvg-convert",
    ["-w", `${width}`, "-h", `${height}`, "-o", out, src],
    {
      env: {
        ...process.env,
        FONTCONFIG_FILE: fontconfig,
        PANGOCAIRO_BACKEND: "fc",
      },
    },
  );
};

/** An .ico holding one PNG, which every browser that asks for /favicon.ico can read. */
const ico = (png: Buffer, size: number) => {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2); // an icon
  head.writeUInt16LE(1, 4); // one image
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt16LE(1, 10); // colour planes
  head.writeUInt16LE(32, 12); // bits per pixel
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18); // where the image starts
  return Buffer.concat([head, png]);
};

writeFileSync(join(OUT, "favicon.svg"), icon(null));
render(icon(null), join(tmp, "favicon-32.png"), 32);
writeFileSync(
  join(OUT, "favicon.ico"),
  ico(readFileSync(join(tmp, "favicon-32.png")), 32),
);
render(icon(PAPER, 10), join(OUT, "apple-touch-icon.png"), 180);
render(icon(PAPER, 10), join(OUT, "icon-192.png"), 192);
render(icon(PAPER, 10), join(OUT, "icon-512.png"), 512);
// Android crops a maskable icon to its own shape, keeping only the middle circle of 80%
// of the width for sure: the desk fills the bleed, and the plate sits well inside that circle.
render(icon(DESK, 18), join(OUT, "icon-maskable-192.png"), 192);
render(icon(DESK, 18), join(OUT, "icon-maskable-512.png"), 512);
render(share(), join(OUT, "og.png"), 1200, 630);
writeFileSync(join(tmp, "og.svg"), share());
console.log(
  `Wrote the icons and og.png to ${OUT}; the share image's SVG is in ${tmp}`,
);
