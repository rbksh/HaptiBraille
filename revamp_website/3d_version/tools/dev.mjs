// Live preview: serves the film and reloads the page whenever a file in the folder changes.
// node tools/dev.mjs  →  http://127.0.0.1:5178/index.html?play
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 5178;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".mp4": "video/mp4" };
const clients = new Set();
const RELOAD = `<script>new EventSource("/__reload").onmessage = () => location.reload();</script>`;

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  if (url === "/__reload") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(": hi\n\n"); clients.add(res); req.on("close", () => clients.delete(res)); return;
  }
  const file = path.join(ROOT, url === "/" ? "index.html" : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  const type = TYPES[path.extname(file)] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  if (type === "text/html") res.end(fs.readFileSync(file, "utf8").replace("</body>", RELOAD + "</body>"));
  else fs.createReadStream(file).pipe(res);
}).listen(PORT, "127.0.0.1", () => console.log(`live preview: http://127.0.0.1:${PORT}/index.html?play`));

let timer = null;
fs.watch(ROOT, { recursive: true }, (ev, name) => {
  if (!name || /node_modules|_frames|[\\/]out[\\/]/.test(name)) return;
  clearTimeout(timer);
  timer = setTimeout(() => { for (const c of clients) c.write("data: reload\n\n"); }, 150);
});
