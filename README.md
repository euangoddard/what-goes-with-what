# What goes with what

A Qwik v2 app that suggests flavours to add, from what's already in the cupboard:
<https://what-goes-with-what.euans.space>.

Pairings come from two books by Niki Segnit: _The Flavour Thesaurus_ (2010; 99 flavours in 16 families)
and _The Flavour Thesaurus: More Flavours_ (2023; 92 flavours in 19 families). 26 flavours are in both,
so there are 165 flavours in 33 families, with 1,976 pairings. Only the flavour names, their families and
which ones pair are kept. The books' prose is not, and neither the PDFs nor their extracted text belong in
this repository.

The look is inspired by [Minicharts](https://april-zhu.com/minicharts) by April Zhu (MIT): a desk,
paper sheets with a fine ink edge, serif names, handwritten notes and one red pen.

## What's on the page

- **The cupboard**: what you have, drawn on a shelf. Add by name (aliases such as "eggplant" work) or browse.
- **The plate**: every flavour round a plate whose rim is painted in the families, each flavour taking
  an equal slice. The first book's families come first, then the second's. A family's name is written on
  its arc only where it fits at a readable size; the band names it when hovered. Strings join each cupboard flavour to what it goes with; a dot's area is how many cupboard
  flavours it goes with, and the red pen rings those that go with all of them. Touch anything to light up its
  strings and read about it in the note line.
- **What to add**: the same suggestions as tags, those that go with everything first.
- **`/pantry`**: every flavour, drawn, by family.

The drawings (`src/lib/foods.ts`) and the plate are original, made for this app.

## Run it

```sh
npm install
npm run dev          # http://localhost:5173
```

Before committing, run `npm run build.types && npm run lint`, or `npm run build` to do both and build too.

The fonts (Young Serif, Gaegu and DM Sans) are self-hosted from the Fontsource packages, imported in `src/root.tsx`:
Latin and Latin Extended subsets only.

## How it works

- `src/data/pairings.json`: flavours, families and pairings, made by `scripts/extract_pairings.py`.
  Don't edit it by hand: change the script and rebuild it.
- `src/lib/pairings.ts`: builds a map from each flavour to the flavours it pairs with, looks up names and
  aliases, and ranks suggestions (most cupboard matches first, ties in book order).
- `src/lib/families.ts`: the wash colour of each of the 33 families.
- `src/lib/foods.ts`: a small drawing of each flavour, as an SVG string in a 40×40 box, drawn by
  `src/components/food.tsx`.
- `src/lib/links.ts`: the URL for a cupboard, and helpers for the wording of the note line.
- `src/lib/classes.ts`: joins class names into a string, for SVG elements (see below).
- `src/components/plate.tsx`: the plate.
- `src/routes/index.tsx`: the chosen flavours live in the URL (`/?have=lamb,mint`), so `routeLoader$`
  works out the suggestions on the server and every page can be shared and works without JavaScript.
  The search box sends `?add=…`, which `onGet` turns into a flavour (aliases such as "eggplant" work).
- `src/routes/pantry/index.tsx`: every drawing, by family.

### Qwik and SVG

Two things go wrong in Qwik v2 inside an `<svg>`, so the plate avoids them:

- Don't use `<Link>` there. An SVG anchor's `href` is an `SVGAnimatedString`, which `<Link>` passes to
  `new URL()`, so clicking goes to `/[object SVGAnimatedString]/`. Use a plain `<a href>` that navigates
  through `useNavigate`, as the plate's slots do.
- Give SVG elements a class as a string (`classes(...)`), not an array: arrays weren't updated after a
  client-side navigation.

## Deploy

It runs as a Cloudflare Worker, with Qwik's Cloudflare adapter (`adapters/cloudflare-workers/vite.config.ts` and
`src/entry.cloudflare-pages.tsx`; the adapter's files keep the "pages" name, but it deploys to Workers). It needs a
server, not a static host, because the cupboard is in the query string: the suggestions, the `?add=` redirect and
each cupboard's share title are all worked out per request.

```sh
npm run build        # writes dist/: the Worker (_worker.js) and the static files
npm run serve        # runs dist/ in the Workers runtime, on http://localhost:8787
npm run deploy       # wrangler deploy: needs `npx wrangler login` first
```

`wrangler.jsonc` configures the Worker, named `what-goes-with-what`, served at
<https://what-goes-with-what.euans.space> (a custom domain on the `euans.space` zone). Its static-files binding must be called
`ASSETS`, because Qwik's middleware hands missing files to `env.ASSETS`. After changing `wrangler.jsonc`, run
`npm run cf-typegen` to regenerate `worker-configuration.d.ts`. `public/_headers` gives the hashed `/build/` and
`/assets/` files a year-long cache.

## Rebuild the data

This needs `pdftotext` (from poppler: `brew install poppler`), the US edition of the first book and the
UK edition of the second.

```sh
pdftotext -layout "The Flavour Thesaurus - Niki Segnit.pdf" /tmp/book.txt
pdftotext -layout "More flavours.pdf" /tmp/more.txt
python3 -I scripts/extract_pairings.py /tmp/book.txt /tmp/more.txt src/data/pairings.json
```

The script stops if a book's sections don't run in the order it expects, or if their families don't match:
the first book's against the list of flavours that opens each family, the second's against the pages in
its contents (its family headings are pictures, not text). It keeps an "X & Y" line only when X is the
current section's flavour or the next one, which throws out wrapped prose. It merges a few aliases (fennel
and tarragon into Aniseed, for example) and fixes one typo in the first book.

A flavour in both books keeps its first-book id and family and gains the second book's pairings. Most
share a name; `SAME` in the script lists the three that don't (aubergine, chilli and fennel). The second
book's general "Cheese" is a flavour of its own, beside the first book's five cheeses. The second book's
other flavours keep its families, which follow the first book's round the plate; "Floral Fruity" and
"Creamy Fruity" are in both books and are one family each.

## Rebuild the icons

The favicon, app icons and share image (`public/favicon.*`, `icon-*.png`, `apple-touch-icon.png`, `og.png`) are
drawn by `scripts/make_icons.ts` from the family colours, the food drawings and the pairings. Rebuild them
after changing any of those. It needs rsvg-convert (`brew install librsvg`) and Node 22.18 or later; the text
uses the page's Fontsource fonts from `node_modules`.

```sh
node scripts/make_icons.ts
```

The `icon-maskable-*.png` icons are for Android, which crops them to its own shape: the plate sits inside the
middle circle that it always keeps, on the desk colour.

## Retake the screenshots

`public/manifest.json` lists screenshots of the app (`public/screenshots/`), which Chrome shows in its install
dialog. `scripts/make_screenshots.ts` takes them with headless Chrome from a running copy of the app. Retake
them after a change to how the page looks. It needs Google Chrome (or set `CHROME` to a Chromium binary) and
Node 22.18 or later.

```sh
npm run build && npm run serve   # in another terminal
node scripts/make_screenshots.ts  # or pass another address, such as http://localhost:5173
```

If you change their sizes or add one, update `screenshots` in the manifest to match.
