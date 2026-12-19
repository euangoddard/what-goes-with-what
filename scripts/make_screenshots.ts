/**
 * Takes the screenshots the web app manifest lists, which Chrome shows in its install
 * dialog: three at phone size and one at desktop size, of the app running at BASE.
 *
 *   npm run build && npm run serve      # in one terminal
 *   node scripts/make_screenshots.ts [BASE]
 *
 * BASE defaults to http://localhost:8787 (`npm run serve`). Needs Node 22.18 or later
 * and Google Chrome; set CHROME to use another Chrome or Chromium binary.
 *
 * It drives headless Chrome over the DevTools protocol, because `--screenshot` with a
 * small `--window-size` lays the page out wider than a phone and crops it.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const OUT = resolve(import.meta.dirname, "../public/screenshots");
const BASE = process.argv[2] ?? "http://localhost:8787";
const CHROME =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// Keep these in step with "screenshots" in public/manifest.json. `scrollTo` names an
// element to bring to the middle of the screen before the picture is taken.
const SHOTS: {
  file: string;
  path: string;
  w: number;
  h: number;
  mobile: boolean;
  scrollTo?: string;
}[] = [
  {
    file: "phone-cupboard.png",
    path: "/?have=lamb,mint",
    w: 390,
    h: 844,
    mobile: true,
  },
  {
    file: "phone-plate.png",
    path: "/?have=lamb,mint",
    w: 390,
    h: 844,
    mobile: true,
    scrollTo: ".plate",
  },
  { file: "phone-pantry.png", path: "/pantry", w: 390, h: 844, mobile: true },
  {
    file: "desktop-cupboard.png",
    path: "/?have=lamb,mint",
    w: 1280,
    h: 800,
    mobile: false,
  },
];
const SCALE = { mobile: 2, desktop: 1 };

const profile = mkdtempSync(join(tmpdir(), "screenshots-"));
const chrome = spawn(
  CHROME,
  [
    "--headless",
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: "ignore" },
);
try {
  // Chrome writes the port it picked, and the browser's DevTools path, to this file.
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; !existsSync(portFile); i++) {
    if (i > 100) throw new Error("Chrome didn't start");
    await sleep(100);
  }
  await sleep(100);
  const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = fail;
  });

  let lastId = 0;
  const waiting = new Map<
    number,
    { ok: (v: any) => void; fail: (e: Error) => void }
  >();
  const events: ((m: any) => void)[] = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(String(data));
    const w = waiting.get(m.id);
    if (w) m.error ? w.fail(new Error(m.error.message)) : w.ok(m.result);
    else events.forEach((e) => e(m));
  };
  const send = (
    method: string,
    params = {},
    sessionId?: string,
  ): Promise<any> =>
    new Promise((ok, fail) => {
      const id = ++lastId;
      waiting.set(id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const once = (method: string, sessionId: string) =>
    new Promise<void>((ok) => {
      const e = (m: any) => {
        if (m.method === method && m.sessionId === sessionId) {
          events.splice(events.indexOf(e), 1);
          ok();
        }
      };
      events.push(e);
    });

  for (const { file, path, w, h, mobile, scrollTo } of SHOTS) {
    const { targetId } = await send("Target.createTarget", {
      url: "about:blank",
    });
    const { sessionId } = await send("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    const scale = mobile ? SCALE.mobile : SCALE.desktop;
    await send("Page.enable", {}, sessionId);
    await send(
      "Emulation.setDeviceMetricsOverride",
      { width: w, height: h, deviceScaleFactor: scale, mobile },
      sessionId,
    );
    if (mobile)
      await send(
        "Emulation.setTouchEmulationEnabled",
        { enabled: true },
        sessionId,
      );
    // A query string of its own gets past any copy of the page an edge cache is holding,
    // such as the one `npm run serve` keeps in .wrangler/ from earlier builds.
    const url = new URL(path, BASE);
    url.searchParams.set("screenshot", `${Date.now()}`);
    const loaded = once("Page.loadEventFired", sessionId);
    await send("Page.navigate", { url: url.href }, sessionId);
    await loaded;
    await send(
      "Runtime.evaluate",
      { expression: "document.fonts.ready", awaitPromise: true },
      sessionId,
    );
    if (scrollTo) {
      const { result } = await send(
        "Runtime.evaluate",
        {
          expression: `(() => {
            const e = document.querySelector(${JSON.stringify(scrollTo)});
            e?.scrollIntoView({ block: "center", behavior: "instant" });
            return !!e;
          })()`,
          returnByValue: true,
        },
        sessionId,
      );
      if (!result.value) throw new Error(`No ${scrollTo} on ${path}`);
      // Let the page paint at its new scroll position.
      await send(
        "Runtime.evaluate",
        {
          expression:
            "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))",
          awaitPromise: true,
        },
        sessionId,
      );
    }
    const { data } = await send(
      "Page.captureScreenshot",
      { format: "png" },
      sessionId,
    );
    writeFileSync(join(OUT, file), Buffer.from(data, "base64"));
    await send("Target.closeTarget", { targetId });
    console.log(`Wrote ${file} (${w * scale} × ${h * scale}) from ${path}`);
  }
  ws.close();
} finally {
  chrome.kill();
}
