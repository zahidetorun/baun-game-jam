import { expect, test } from "@playwright/test";
import { signIn } from "../e2e/yardimci";
// @ts-expect-error -- tür bildirimi olmayan test yardımcısı
import { blobReply } from "../blob-taklidi.mjs";

const GAMES = "http://oyun.localhost:3200";
process.env.BLOB_TAKLIT_DIR = "./test-results-blob";

test("oyun ikinci adresten açılır; uygulama o adreste, oyunlar uygulama adresinde açılmaz", async ({
  page,
  request,
}) => {
  await page.goto("/oyun/gece-bekcisi");
  await page.getByRole("button", { name: "Tarayıcıda oyna" }).click();
  const frame = page.locator("iframe[title='Gece Bekçisi']"),
    src = (await frame.getAttribute("src"))!;
  expect(src.startsWith(`${GAMES}/`)).toBe(true);
  await expect(page.frameLocator("iframe[title='Gece Bekçisi']").locator("canvas")).toBeVisible();
  const { pathname } = new URL(src),
    host = { host: "oyun.localhost:3200" };
  const game = await request.get(pathname, { headers: host });
  expect(game.status()).toBe(200);
  expect(game.headers()["content-security-policy"]).toContain("sandbox allow-scripts");
  expect(game.headers()["set-cookie"]).toBeUndefined();
  for (const path of ["/", "/giris", "/api/saglik", "/%2e%2e/%2e%2e/package.json"])
    expect((await request.get(path, { headers: host })).status(), path).toBe(404);
  expect((await request.get(`/oynat${pathname}`)).status()).toBe(404);
});

test("görseller depodan gelir; aralık isteği çalışır, Vercel ara belleğinde kalmaz", async ({ page, request }) => {
  await page.goto("/medya");
  const image = page.locator("main img").first();
  await expect(image).toBeVisible();
  expect(await image.evaluate((el) => (el as HTMLImageElement).decode().then(() => true))).toBe(true);
  const reply = await request.get((await image.getAttribute("src"))!, { headers: { range: "bytes=0-3" } });
  expect(reply.status()).toBe(206);
  expect(await reply.text()).toBe("RIFF");
  expect(reply.headers()["vercel-cdn-cache-control"]).toBe("no-store");
});

test("4 MB'tan büyük görsel tarayıcıdan doğrudan depoya yüklenir", async ({ page }) => {
  const { default: sharp } = await import("sharp");
  const noise = Buffer.from(Array.from({ length: 1400 * 1100 * 3 }, () => Math.floor(Math.random() * 256)));
  const png = await sharp(noise, { raw: { width: 1400, height: 1100, channels: 3 } })
    .png()
    .toBuffer();
  let direct = 0;
  await page.route("https://vercel.com/api/blob/**", async (route) => {
    const request = route.request(),
      cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
      };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    direct++;
    const reply: Response = blobReply(
      request.method(),
      new URL(request.url()),
      new Headers(await request.allHeaders()),
      // Playwright dosya gövdelerini vermez; gönderilen dosyanın kendisi kullanılır.
      png,
    );
    await route.fulfill({ status: reply.status, headers: cors, body: await reply.text() });
  });
  await signIn(page, "organizator");
  const href = await page.locator("a[href*='/panel/etkinlikler/']").first().getAttribute("href");
  const id = href!.match(/[0-9a-f-]{36}/)![0];
  await page.goto(`/panel/etkinlikler/${id}/medya`);
  await page.getByText("Fotoğraf veya video paylaş").click();
  expect(png.length).toBeGreaterThan(4 * 1024 * 1024);
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("foto.png yüklendi")).toBeVisible();
  expect(direct).toBe(1);
});

test("zamanlanmış iş yalnızca anahtarla çalışır; işler ziyaretlerle de başlar", async ({ request }) => {
  expect((await request.get("/api/isler")).status()).toBe(404);
  expect((await request.get("/api/isler", { headers: { authorization: "Bearer yanlis" } })).status()).toBe(404);
  const reply = await request.get("/api/isler", { headers: { authorization: "Bearer yalnizca-test-icin" } });
  expect(reply.status()).toBe(200);
});
