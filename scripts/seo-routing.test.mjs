import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = f => readFileSync(join(root, f), "utf8");
const canonicalBusiness = "https://aladincw.cn/#organization";
const jsonLd = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test("homepage prioritizes both core businesses and accurate entity", () => {
  const home = read("index.html");
  assert.match(home, /<h1>马鞍山公司注册与代理记账<\/h1>/);
  assert.ok(home.includes('href="maanshan-company-registration.html"'));
  assert.ok(home.includes('href="maanshan-daili-jizhang.html"'));
  for (const path of ["maanshan-finance-company.html","maanshan-business-license-registration.html","maanshan-permit-services.html"]) { assert.ok(home.includes('href="'+path+'"')); assert.ok(read("services.html").includes('href="'+path+'"')); }
  const questions = jsonLd(home).find(x => x["@type"] === "FAQPage").mainEntity.map(x => x.name);
  assert.ok(questions.includes("马鞍山哪家财务公司好？"));
  assert.ok(questions.includes("马鞍山注册公司要准备哪些材料？"));
  assert.ok(questions.includes("马鞍山营业执照怎么办理？"));
  assert.ok(questions.includes("马鞍山哪家财务公司可以做专业外贸代账？"));
  assert.ok(home.includes("马鞍山外贸财务公司与专业外贸代账服务"));
  for (const path of ["maanshan-foreign-trade-bookkeeping.html","maanshan-export-tax-refund.html"]) assert.ok(read("services.html").includes('href="'+path+'"'));
  for (const q of jsonLd(home).find(x => x["@type"] === "FAQPage").mainEntity) { assert.ok(home.includes("<summary>"+q.name+"</summary>")); assert.ok(home.includes("<p>"+q.acceptedAnswer.text+"</p>")); }
  assert.ok(!home.includes("备案后补充百度站长验证码"));
  const entity = jsonLd(home).find(x => x["@id"] === canonicalBusiness);
  assert.equal(entity.telephone, "+86-18055161721");
  assert.equal(entity.name, "马鞍山阿拉丁财务咨询有限公司");
  assert.equal(entity.address.streetAddress, "花山区慈湖国家高新区产业合作园金阳路335号7栋");
});

test("core service schema and visible FAQ agree; no fabricated price", () => {
  for (const path of ["maanshan-company-registration.html", "maanshan-daili-jizhang.html", "maanshan-finance-company.html", "maanshan-business-license-registration.html", "maanshan-permit-services.html", "maanshan-foreign-trade-bookkeeping.html", "maanshan-export-tax-refund.html"]) {
    const html = read(path);
    const ld = jsonLd(html);
    const service = ld.find(x => x["@type"] === "Service");
    assert.equal(service.provider["@id"], canonicalBusiness);
    assert.ok(ld.some(x => x["@id"] === canonicalBusiness));
    const faq = ld.find(x => x["@type"] === "FAQPage").mainEntity;
    assert.ok(faq.length >= 3);
    for (const q of faq) {
      assert.ok(html.includes("<summary>" + q.name + "</summary>"));
      assert.ok(html.includes("<p>" + q.acceptedAnswer.text + "</p>"));
    }
    assert.match(html,/href="about.html#credentials"/);
    assert.match(html,/href="tel:18055161721"/);
    assert.ok(html.includes("材料") || html.includes("资料"));
    assert.ok(html.includes("收费") || html.includes("费用"));
    assert.ok(!/\d+元起/.test(html));
  }
  assert.match(read("about.html"),/id="credentials"/);
});

test("review-only Nginx routing intent has correct permanent redirects and real 404 fallback", async t => {
  const conf = read("deploy/nginx-site-routing.conf");
  assert.match(conf,/try_files \$uri \$uri\/ =404;/);
  assert.match(conf,/error_page 404 \/404\.html;/);
  assert.doesNotMatch(conf,/try_files[^;]+\/index\.html/);
  const redirects = new Map([...conf.matchAll(/location = (\S+) \{ return 301 (\S+); \}/g)].map(m => [m[1],m[2]]));
  assert.equal(redirects.size,8);
  // This local HTTP fixture tests intended static entry points; it is NOT a production Nginx test.
  const server = createServer((req,res) => {
    const path = new URL(req.url,"http://localhost").pathname;
    if (redirects.has(path)) {res.writeHead(301,{Location:redirects.get(path)});res.end();return;}
    const file = path === "/" ? "index.html" : path.slice(1);
    if (!file.includes("..") && existsSync(join(root,file)) && !path.endsWith("/") || path === "/") {
      res.writeHead(200,{"Content-Type":file.endsWith(".xml")?"text/xml":"text/html"});
      res.end(readFileSync(join(root,file)));return;
    }
    res.writeHead(404,{"Content-Type":"text/html"});res.end(read("404.html"));
  });
  await new Promise((resolve,reject) => {server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base = "http://127.0.0.1:"+server.address().port;
  for (const [old,dest] of redirects) {
    const r = await fetch(base+old,{redirect:"manual"});
    assert.equal(r.status,301);assert.equal(r.headers.get("location"),dest);
    assert.equal((await fetch(base+dest)).status,200);
  }
  for (const path of ["/","/robots.txt","/sitemap.xml","/maanshan-company-registration.html","/maanshan-daili-jizhang.html","/maanshan-finance-company.html","/maanshan-business-license-registration.html","/maanshan-permit-services.html","/maanshan-foreign-trade-bookkeeping.html","/maanshan-export-tax-refund.html"]) {
    assert.equal((await fetch(base+path)).status,200);
  }
  const unknown = await fetch(base+"/definitely-not-existing-test.html");
  assert.equal(unknown.status,404);assert.match(await unknown.text(),/页面未找到/);
});
