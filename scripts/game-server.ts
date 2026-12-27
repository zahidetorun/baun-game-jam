import { createServer } from "node:http";
import { Readable } from "node:stream";
import { env } from "@/server/env";
import { servePlay } from "@/server/play";

/** Oyunları ayrı adresten sunan süreç. Veritabanına erişmez. Vercel'de aynı işi src/app/oynat yapar. */
const { GAME_PORT } = env();
createServer(async (req, res) => {
  // new URL() adresteki ".." parçalarını çözer.
  const { pathname } = new URL(req.url ?? "/", "http://x"),
    reply = await servePlay(req.method ?? "GET", pathname);
  res.writeHead(reply.status, Object.fromEntries(reply.headers));
  if (!reply.body) return res.end();
  Readable.fromWeb(reply.body as never)
    .on("error", () => res.destroy())
    .pipe(res);
}).listen(GAME_PORT, () => console.log(`Oyun sunucusu ${GAME_PORT} numaralı bağlantı noktasında.`));
