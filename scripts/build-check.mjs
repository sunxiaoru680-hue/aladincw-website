import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { synchronizeHomeNews } from "./home-news.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const htmlFiles = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const abs = join(dir, name);
    const stat = statSync(abs);
    if (stat.isDirectory()) walk(abs);
    if (stat.isFile() && name.endsWith(".html")) htmlFiles.push(abs);
  }
}

function fail(message) {
  throw new Error(message);
}

walk(root);

const home = readFileSync(join(root, "index.html"), "utf8");
const news = readFileSync(join(root, "news.html"), "utf8");
if (synchronizeHomeNews(home, news) !== home) {
  fail("Homepage news is stale. Run npm run build to synchronize it.");
}

const chineseFiles = htmlFiles.filter((f) => !f.includes("/en/") && !f.endsWith("/404.html"));
if (chineseFiles.length < 46) fail(`Expected at least 46 public Chinese pages, found ${chineseFiles.length}.`);

const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
const vercelConfig = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
const baseUrl = "https://aladincw.cn";
const requiredUrls = chineseFiles.map((file) => {
  const rel = file.slice(root.length + 1).replace(/\\/g, "/");
  if (rel === "index.html") return `${baseUrl}/`;
  if (rel === "en/index.html") return `${baseUrl}/en/`;
  return `${baseUrl}/${rel}`;
});

function expectedCanonicalUrl(file) {
  const rel = file.slice(root.length + 1).replace(/\\/g, "/");
  if (rel === "index.html") return `${baseUrl}/`;
  if (rel === "en/index.html") return `${baseUrl}/en/`;
  return `${baseUrl}/${rel}`;
}

for (const url of requiredUrls) {
  if (!sitemap.includes(`<loc>${url}</loc>`)) fail(`Missing sitemap URL: ${url}`);
}

for (const file of chineseFiles) {
  const html = readFileSync(file, "utf8");
  const rel = file.slice(root.length + 1);
  for (const tag of ["<title>", 'name="description"', 'name="keywords"', "<h1"]) {
    if (!html.includes(tag)) fail(`${rel} missing ${tag}`);
  }
  if (html.includes("lang-switch") || /hreflang="en"/i.test(html) || /href="(?:\.\.\/)?en\//i.test(html)) fail(`${rel} exposes obsolete English navigation.`);
  if (!html.includes('property="og:image"') || !html.includes('property="og:title"')) fail(`${rel} missing share metadata.`);
  for (const [, body] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(body); } catch { fail(`${rel} contains invalid JSON-LD`); } }
  if (!html.includes("wechat-qr.png")) fail(`${rel} missing WeChat QR code`);
  const canonicalMatches = [...html.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)">/g)];
  if (canonicalMatches.length !== 1) fail(`${rel} must have exactly one canonical tag.`);
  const canonicalUrl = canonicalMatches[0][1];
  const expectedCanonical = expectedCanonicalUrl(file);
  if (canonicalUrl !== expectedCanonical) {
    fail(`${rel} canonical must be ${expectedCanonical}, found ${canonicalUrl}`);
  }
  const refs = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(https?:|tel:|mailto:|#)/.test(ref)) continue;
    const clean = ref.split("#")[0];
    if (!clean) continue;
    const target = normalize(join(dirname(file), clean));
    if (!target.startsWith(root) || !existsSync(target)) fail(`${rel} has missing reference: ${ref}`);
  }
}

for (const required of ["robots.txt", "assets/img/wechat-qr.png", "assets/img/hero-finance-office.png"]) {
  if (!existsSync(join(root, required))) fail(`Missing required file: ${required}`);
}

const mapped = new Map([["index.html","/"],["about.html","/about.html"],["services.html","/services.html"],["cases.html","/cases.html"],["news.html","/news.html"],["contact.html","/contact.html"]]);
for (const [file, target] of mapped) {
  const old = readFileSync(join(root,"en",file),"utf8");
  if (!old.includes('name="robots" content="noindex,follow"') || !old.includes(`url=${target}"`) || !old.includes(`href="${baseUrl}${target}"`)) fail(`Old English fallback en/${file} is invalid.`);
  if (sitemap.includes(`<loc>${baseUrl}/en/`)) fail("English paths must not be in the sitemap.");
  if (!vercelConfig.redirects.some((r) => r.source === `/en/${file}` && r.destination === target && r.permanent)) fail(`Missing permanent redirect for en/${file}`);
}
if (!readFileSync(join(root,"404.html"),"utf8").includes('name="robots" content="noindex,follow"') || sitemap.includes("/404.html</loc>")) fail("404 page must not be indexed.");
if (!existsSync(join(root, "index.html"))) fail("Root index.html is required for Vercel static hosting.");
if (vercelConfig.buildCommand !== null) fail("vercel.json buildCommand must be null for this static HTML site.");
if (vercelConfig.outputDirectory !== ".") fail('vercel.json outputDirectory must be "." for root static hosting.');

console.log(`Build check passed: ${chineseFiles.length} public Chinese pages, ${requiredUrls.length} sitemap URLs, ${mapped.size} legacy redirect fallbacks, custom 404 page.`);
