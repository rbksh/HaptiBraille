// node render.mjs <square|vertical> <framesDir> [workers=3]
// Renders 960 frames (16 s at 60 fps) by seek(t). A timing probe decides motion blur: if the budget
// allows, each frame is two subframes 1/240 s apart (averaged later in ffmpeg with tmix).
import { chromium } from "playwright";
import fs from "node:fs";
import { serve, CHROME_ARGS } from "./serve.mjs";

const [layout = "square", dir = "../_frames", workersArg = "3"] = process.argv.slice(2);
const WORKERS = Math.max(1, Math.min(3, Number(workersArg)));
const FPS = 60, FRAMES = 960, BUDGET_S = 15 * 60;
const [W, H] = layout === "vertical" ? [1080, 1920] : [1440, 1440];
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });

const { server, url } = await serve();
// Each worker is its own browser process, capped so three fit in memory together.
const ARGS = [...CHROME_ARGS, "--js-flags=--max-old-space-size=1024", "--renderer-process-limit=1"];
const log = [];

async function openWorker() {
  const browser = await chromium.launch({ args: ARGS });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on("console", (m) => { if (m.type() === "error" || /context ?lost/i.test(m.text())) log.push(m.text()); });
  page.on("pageerror", (e) => log.push(e.message));
  await page.goto(`${url}/index.html`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
  if (layout === "vertical") await page.evaluate(() => window.setLayout("vertical"));
  const cdp = await page.context().newCDPSession(page);
  return { browser, page, cdp };
}
async function shot(wk, t, file) {
  await wk.page.evaluate((t) => window.seek(t), t);
  await wk.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { data } = await wk.cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(file, Buffer.from(data, "base64"));
}

// timing probe
const probe = await openWorker();
const t0 = performance.now();
for (let i = 0; i < 6; i++) await shot(probe, (i * 2.7) % 16, `${dir}/probe.png`);
const perFrame = (performance.now() - t0) / 6 / 1000;
await probe.browser.close();
fs.rmSync(`${dir}/probe.png`);
const blurCost = perFrame * FRAMES * 2 / WORKERS;
const BLUR = blurCost < BUDGET_S;
console.log(`probe: ${perFrame.toFixed(3)} s/frame; motion blur ${BLUR ? "on" : "off"} (est ${(blurCost / 60).toFixed(1)} min with blur)`);

// jobs: [time, file]
const jobs = [];
for (let i = 0; i < FRAMES; i++) {
  const t = i / FPS;
  if (BLUR) { jobs.push([t, `${dir}/${String(2 * i).padStart(5, "0")}.png`]); jobs.push([t + 1 / 240, `${dir}/${String(2 * i + 1).padStart(5, "0")}.png`]); }
  else jobs.push([t, `${dir}/${String(i).padStart(5, "0")}.png`]);
}
const start = performance.now();
let next = 0, done = 0;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const wk = await openWorker();
  while (next < jobs.length) {
    const [t, f] = jobs[next++];
    await shot(wk, t, f);
    if (++done % 120 === 0) console.log(`${done}/${jobs.length} (${((performance.now() - start) / 1000).toFixed(0)} s)`);
  }
  if (await wk.page.evaluate(() => window.__glLost())) log.push("WebGL context lost");
  await wk.browser.close();
}));
server.close();
fs.writeFileSync(`${dir}/render.json`, JSON.stringify({ layout, blur: BLUR, frames: FRAMES, files: jobs.length, perFrame, errors: log }, null, 1));
console.log(`rendered ${jobs.length} images in ${((performance.now() - start) / 1000).toFixed(0)} s; errors: ${log.length ? log.join(" | ") : "none"}`);
