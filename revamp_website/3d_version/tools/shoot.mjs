// node shoot.mjs <outDir> <layout: square|vertical> <t1> <t2> ...   (or "beats" for every beat and +0.3 s)
import { chromium } from "playwright";
import fs from "node:fs";
import { serve, CHROME_ARGS } from "./serve.mjs";

const [out, lay, ...rest] = process.argv.slice(2);
let times = rest[0] === "beats" ? Array.from({ length: 32 }, (_, i) => [i * 0.5, i * 0.5 + 0.3]).flat() : rest.map(Number);
fs.mkdirSync(out, { recursive: true });
const { server, url } = await serve();
const browser = await chromium.launch({ args: CHROME_ARGS });
const W = lay === "vertical" ? 1080 : 1440, H = lay === "vertical" ? 1920 : 1440;
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${url}/index.html`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
if (lay === "vertical") await page.evaluate(() => window.setLayout("vertical"));
const cdp = await page.context().newCDPSession(page);
for (const t of times) {
  await page.evaluate((t) => window.seek(t), t);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(`${out}/t${t.toFixed(3)}.png`, Buffer.from(data, "base64"));
}
if (await page.evaluate(() => window.__glLost())) errors.push("WebGL context lost");
fs.writeFileSync(`${out}/events.json`, JSON.stringify(await page.evaluate(() => window.__events), null, 1));
await browser.close(); server.close();
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : `ok, ${times.length} frames`);
