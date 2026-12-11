/* Service worker: fa funzionare l'app anche offline.
   - pagina, domande e testi: prima la rete (così gli aggiornamenti arrivano), poi la copia salvata
   - MP3: dalla copia salvata con "Salva per ascoltare offline", altrimenti dalla rete */
const VERSIONE = "2026-12-10";
const SHELL = "eco-shell-" + VERSIONE;
const AUDIO = "eco-audio-v1";
const FILE_BASE = ["./", "index.html", "app.js", "domande.json", "podcast.json", "manifest.webmanifest",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILE_BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("eco-shell-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function rangeDaCache(req, res) {
  const range = req.headers.get("range");
  if (!range) return res;
  const buf = await res.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  const tot = buf.byteLength;
  let start = m && m[1] !== "" ? parseInt(m[1], 10) : 0;
  let end = m && m[2] !== "" ? parseInt(m[2], 10) : tot - 1;
  if (m && m[1] === "" && m[2] !== "") { start = Math.max(0, tot - parseInt(m[2], 10)); end = tot - 1; }
  end = Math.min(end, tot - 1);
  if (start >= tot || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${tot}` } });
  }
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${tot}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes"
    }
  });
}

async function primaRete(req) {
  const c = await caches.open(SHELL);
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(req, { cache: "no-cache", signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch (err) {
    const salvato = await c.match(req, { ignoreSearch: true });
    if (salvato) return salvato;
    if (req.mode === "navigate") {
      const home = await c.match("index.html") || await c.match("./");
      if (home) return home;
    }
    throw err;
  }
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.endsWith(".mp3")) {
    e.respondWith((async () => {
      const c = await caches.open(AUDIO);
      const salvato = await c.match(url.pathname.split("/").slice(-2).join("/"), { ignoreSearch: true })
        || await c.match(req, { ignoreSearch: true, ignoreVary: true });
      if (salvato) return rangeDaCache(req, salvato);
      return fetch(req);
    })());
    return;
  }

  e.respondWith(primaRete(req));
});
