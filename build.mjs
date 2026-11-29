// build.mjs — generira posebnu stranicu (pravi .html fajl) za SVAKI link na webu:
//   • svaku sekciju iz izbornika        →  /blog.html, /video.html, /adventski-kalendar.html ...
//   • svaku kategoriju (filter gumb)    →  /blog/tradicija.html, /galerija/zimske.html ...
//   • svaku objavu iz popisa `posts`    →  /p/naslov-objave.html  (i stari /p/13.html)
//   • te 404.html (rezerva) i sitemap.xml
// Sve se čita iz index.html, pa se za novu objavu / sekciju / kategoriju ništa ne mora
// dodavati ovdje. Pokretanje:  node build.mjs   (u mapi gdje je index.html)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.dirname(fileURLToPath(import.meta.url));
const SITE = 'https://christmaswish.github.io';
const MANIFEST = path.join(ROOT, '.build-manifest.json');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

// ── pomoćne funkcije (iste kao u index.html) ─────────────────────────────────
const slugify = s => String(s).toLowerCase()
  .replace(/đ/g, 'dj')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' i ')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const plainText = h => {
  const t = String(h).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > 200 ? t.slice(0, 197).replace(/\s+\S*$/, '') + '…' : t;
};
const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attrs = tag => { const o = {}; for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) o[m[1]] = decode(m[2]); return o; };

// ── 1. objave ────────────────────────────────────────────────────────────────
const pm = indexHtml.match(/const posts = (\[[\s\S]*?\n\]);/);
if (!pm) throw new Error('Ne nalazim popis objava (const posts = [...]) u index.html');
const posts = vm.runInNewContext('(' + pm[1] + ')');
const used = new Set(); const postSlug = {};
for (const p of posts) {
  let s = p.slug || slugify(p.title) || ('objava-' + p.id);
  if (used.has(s)) s += '-' + p.id;
  used.add(s); postSlug[p.id] = s;
}

// ── 2. sekcije (izbornik) i kategorije (filter gumbi) ────────────────────────
const sections = {};  // ime → { slug, label }
for (const m of indexHtml.matchAll(/<a\b[^>]*>/g)) {
  const a = attrs(m[0]);
  if (a.id && a.id.startsWith('nav-') && a['data-path'] !== undefined) {
    sections[a.id.slice(4)] = { slug: a['data-path'], label: a['data-hr'] || a.id.slice(4) };
  }
}
const viewStarts = [...indexHtml.matchAll(/<div id="view-([\w-]+)" class="view/g)].map(m => ({ name: m[1], at: m.index }));
const views = {};
viewStarts.forEach((v, i) => {
  let block = indexHtml.slice(v.at, i + 1 < viewStarts.length ? viewStarts[i + 1].at : undefined);
  const sc = block.indexOf('<script'); if (sc > -1) block = block.slice(0, sc);
  const d = block.match(/<p\b[^>]*\bdata-hr="([^"]*)"/);
  const filters = [];
  for (const b of block.matchAll(/<button\b[^>]*>/g)) {
    const a = attrs(b[0]);
    if (a['data-filter'] && a['data-filter'] !== 'sve') filters.push({ key: a['data-filter'], label: a['data-hr'] || a['data-filter'] });
  }
  views[v.name] = { desc: d ? decode(d[1]) : '', filters };
});

// ── 3. zadani (naslovnica) meta podaci ───────────────────────────────────────
const grab = re => { const m = indexHtml.match(re); return m ? decode(m[1]) : ''; };
const HOME = {
  title: grab(/<title>([^<]*)<\/title>/),
  desc: grab(/<meta name="description" content="([^"]*)"/),
  image: grab(/<meta property="og:image" content="([^"]*)"/),
};

// ── 4. predložak stranice ────────────────────────────────────────────────────
function render({ title, desc, image, type, urlPath, view }) {
  let h = indexHtml;
  const url = SITE + urlPath;
  const setTag = (re, value) => { h = h.replace(re, (m, a, b) => a + esc(value) + b); };
  h = h.replace('<meta charset="UTF-8" />', m => m + '\n  <script>window.HOME_META=' + JSON.stringify(HOME).replace(/</g, '\\u003c') + ';</script>');
  h = h.replace(/<title>[^<]*<\/title>/, () => '<title>' + esc(title) + '</title>');
  setTag(/(<meta name="description" content=")[^"]*(")/, desc);
  setTag(/(<link rel="canonical" href=")[^"]*(")/, url);
  setTag(/(<meta property="og:type" content=")[^"]*(")/, type);
  setTag(/(<meta property="og:title" content=")[^"]*(")/, title);
  setTag(/(<meta property="og:description" content=")[^"]*(")/, desc);
  setTag(/(<meta property="og:image" content=")[^"]*(")/, image);
  setTag(/(<meta property="og:url" content=")[^"]*(")/, url);
  setTag(/(<meta name="twitter:title" content=")[^"]*(")/, title);
  setTag(/(<meta name="twitter:description" content=")[^"]*(")/, desc);
  setTag(/(<meta name="twitter:image" content=")[^"]*(")/, image);
  if (view && view !== 'home') {
    // odmah prikaži pravu sekciju (bez treptaja naslovnice)
    h = h.replace('<div id="view-home" class="view active">', '<div id="view-home" class="view">');
    h = h.replace(`<div id="view-${view}" class="view">`, `<div id="view-${view}" class="view active">`);
    h = h.replace(/<nav>[\s\S]*?<\/nav>/, nav => nav
      .replace(/(<a\b[^>]*id="nav-home"[^>]*?) class="active"/, '$1')
      .replace(new RegExp(`(<a\\b[^>]*id="nav-${view}"[^>]*?)(>)`), '$1 class="active"$2'));
  }
  return h;
}

// ── 5. generiranje ───────────────────────────────────────────────────────────
const out = new Map();   // putanja (relativno) → sadržaj
const urls = ['/'];

for (const [name, s] of Object.entries(sections)) {
  if (name === 'home' || s.slug === '') continue;
  const desc = views[name]?.desc || HOME.desc;
  const p = `/${s.slug}.html`;
  out.set(p, render({ title: `${s.label} | Christmas Wish`, desc, image: HOME.image, type: 'website', urlPath: p, view: name }));
  urls.push(p);
  for (const f of views[name]?.filters || []) {
    const fp = `/${s.slug}/${f.key}.html`;
    const ft = f.label === s.label ? s.label : `${s.label}: ${f.label}`;
    out.set(fp, render({ title: `${ft} | Christmas Wish`, desc, image: HOME.image, type: 'website', urlPath: fp, view: name }));
    urls.push(fp);
  }
}
for (const p of posts) {
  const slugPath = `/p/${postSlug[p.id]}.html`;
  const page = {
    title: `${p.title} | Christmas Wish`, desc: plainText(p.excerpt),
    image: p.image ? `${SITE}/${p.image}` : HOME.image, type: 'article', view: 'post',
  };
  out.set(slugPath, render({ ...page, urlPath: slugPath }));
  // stari numerički linkovi (već podijeljeni na Facebooku...) i dalje rade; canonical vodi na novi link
  out.set(`/p/${p.id}.html`, render({ ...page, urlPath: slugPath }));
  urls.push(slugPath);
}
out.set('/404.html', indexHtml);   // rezerva: bilo koja nepoznata adresa otvara web, a ne praznu grešku

const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(u => `  <url><loc>${SITE}${u}</loc></url>`).join('\n') + '\n</urlset>\n';
out.set('/sitemap.xml', sitemap);

// ── 6. upis (+ brisanje stranica koje više ne trebaju) ───────────────────────
let old = [];
try { old = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch {}
for (const f of old) if (!out.has(f)) { try { fs.unlinkSync(path.join(ROOT, f)); } catch {} }
for (const [f, content] of out) {
  const abs = path.join(ROOT, f);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}
fs.writeFileSync(MANIFEST, JSON.stringify([...out.keys()].sort(), null, 1) + '\n');

console.log(`Gotovo: ${out.size} stranica`);
console.log(`  sekcija i kategorija: ${urls.length - 1 - posts.length}`);
console.log(`  objava: ${posts.length} (svaka i kao /p/<id>.html)`);
for (const u of urls) console.log('  ' + SITE + u);
