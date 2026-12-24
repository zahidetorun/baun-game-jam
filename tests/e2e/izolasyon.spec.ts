import { mkdir, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { signIn } from "./yardimci";

const HOSTILE = `<!doctype html><pre id="o"></pre><script>
const r={};const t=(k,f)=>{try{r[k]=String(f())}catch(e){r[k]="ENGEL"}};
t("cerez",()=>document.cookie);t("depo",()=>localStorage.length);t("ust",()=>parent.document.title);t("ustAdres",()=>parent.location.href);t("yonlendir",()=>{top.location="https://example.com";return "gitti"});
Promise.all([fetch("APP/panel",{credentials:"include"}).then(()=>"okundu","ENGEL").catch(()=>"ENGEL"),fetch("APP/api/saglik").then(()=>"okundu").catch(()=>"ENGEL")]).then(([a,b])=>{r.panel=a;r.api=b;r.koken=origin;document.getElementById("o").textContent=JSON.stringify(r)});
</script>`;

test("kötü niyetli HTML5 oyunu oturuma, sayfaya ve uygulamaya ulaşamaz", async ({ page, baseURL }) => {
  await signIn(page, "organizator2");
  await page.goto("/oyun/gece-bekcisi");
  await page.getByRole("button", { name: "Tarayıcıda oyna" }).click();
  const frame = page.locator("iframe[title='Gece Bekçisi']"),
    src = (await frame.getAttribute("src"))!,
    version = src.match(/[0-9a-f-]{36}/)![0];
  expect(new URL(src).host).not.toBe(new URL(baseURL!).host);
  expect(await frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
  const dir = `test-results-storage/play/${version}`;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/kotu.html`, HOSTILE.replaceAll("APP", baseURL!));
  await frame.evaluate(
    (el, url) => {
      (el as HTMLIFrameElement).src = url;
    },
    src.replace("index.html", "kotu.html"),
  );
  const out = page.frameLocator("iframe[title='Gece Bekçisi']").locator("#o");
  await expect(out).toContainText("koken");
  expect(JSON.parse((await out.textContent())!)).toEqual({
    cerez: "ENGEL",
    depo: "ENGEL",
    ust: "ENGEL",
    ustAdres: "ENGEL",
    yonlendir: expect.any(String),
    panel: "ENGEL",
    api: "ENGEL",
    koken: "null",
  });
  expect(page.url()).toContain("/oyun/gece-bekcisi");
});

test("oyun sunucusu klasör dışına çıkmaz ve oturum çerezi vermez", async ({ request }) => {
  for (const path of [
    "/../../.env",
    "/00000000-0000-0000-0000-000000000000/../../package.json",
    "/%2e%2e/%2e%2e/package.json",
  ]) {
    const r = await request.get(`http://127.0.0.1:3101${path}`);
    expect(r.status()).toBe(404);
    expect(r.headers()["set-cookie"]).toBeUndefined();
  }
});
