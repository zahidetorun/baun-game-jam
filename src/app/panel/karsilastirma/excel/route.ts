import { getActor } from "@/server/auth/session";
import { fileResponse, guard, limitExports } from "@/server/http";
import { compareEvents, logExport } from "@/server/modules/reports";
import { toXlsx } from "@/server/modules/xlsx";

export const GET = () =>
  guard(async () => {
    await limitExports();
    const actor = await getActor(),
      rows = await compareEvents(actor);
    await logExport(actor!, null, "karsilastirma", "xlsx");
    const body = await toXlsx(
      "Yıllar arası rapor",
      [
        "Etkinlik",
        "Yıl",
        "Başvuru",
        "Kabul",
        "Tekrar başvuru",
        "Katılımcı",
        "Eğitim saati",
        "Takım",
        "Oyun",
        "Halk oyu",
        "Gider (TL)",
      ],
      rows.map((r) => [
        r.name,
        r.year,
        r.applications,
        r.accepted,
        r.returning,
        r.participants,
        r.hours,
        r.teams,
        r.games,
        r.votes,
        r.expense / 100,
      ]),
    );
    return fileResponse(
      new Uint8Array(body),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "yillar-arasi.xlsx",
    );
  });
