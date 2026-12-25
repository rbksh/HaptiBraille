// Orb prototype test: t = 0, 4, 8, 16; t = 0 and t = 16 identical; 8 fresh loads with no context loss.
import { chromium } from "playwright";
import fs from "node:fs";
import { serve, CHROME_ARGS } from "./serve.mjs";

const out = process.argv[2];
const { server, url } = await serve();
const browser = await chromium.launch({ args: CHROME_ARGS });
const errors = [];
const shots = {};
for (let load = 0; load < 8; load++) {
  const page = await browser.newPage({ viewport: { width: 720, height: 720 } });
  page.on("console", (m) => { if (m.type() === "error") errors.push(`load ${load}: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`load ${load}: ${e.message}`));
  await page.goto(`${url}/tools/orb-proto.html`);
  await page.waitForFunction(() => window.__ready === true);
  const cdp = await page.context().newCDPSession(page);
  for (const t of load === 0 ? [0, 4, 8, 16] : [0, 16]) {
    await page.evaluate((t) => window.seek(t), t);
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
    if (load === 0) { fs.writeFileSync(`${out}/orb-t${t}.png`, Buffer.from(data, "base64")); shots[t] = data; }
    else if (t === 16 && data !== shots[0]) errors.push(`load ${load}: t=16 differs from first load's t=0`);
  }
  if (await page.evaluate(() => window.orbLost())) errors.push(`load ${load}: context lost`);
  await page.close();
}
await browser.close();
server.close();
console.log("t0 == t16:", shots[0] === shots[16]);
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "8 loads, no errors, no context loss");
