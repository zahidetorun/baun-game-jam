import Link from "next/link";
import { ConfirmForm } from "@/components/form";
import { GameView } from "@/components/game";
import { Page } from "@/components/ui";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { reviewableGame } from "@/server/modules/games";
import { publishGameAction } from "../../jam-actions";

export const metadata = { title: "Oyun" };
export default async function StaffGamePage({ params }: { params: Promise<{ id: string; gameId: string }> }) {
  const actor = await requireActor(),
    { id, gameId } = await params,
    d = await orNotFound(reviewableGame(actor, gameId)),
    live = !!d.game.publishedAt;
  return (
    <Page
      title={d.game.title}
      back={{ href: `/panel/etkinlikler/${id}/oyunlar`, label: "Oyunlara dön" }}
      aside={
        <div className="flex flex-wrap gap-3">
          {live && (
            <Link className="btn btn-plain" href={`/oyun/${d.game.slug}`}>
              Sayfayı aç
            </Link>
          )}
          {can(actor, "game.moderate", id) && (
            <ConfirmForm
              danger={live}
              action={publishGameAction}
              trigger={live ? "Yayından kaldır" : "Onayla ve yayımla"}
              title={live ? "Yayından kaldır" : "Oyunu yayımla"}
              text={
                live
                  ? "Oyun sayfası ve dosyaları ziyaretçilere kapanır."
                  : "Oyun sayfası, görselleri ve dosyası herkese açılır. İçeriği incelediğinizden emin olun."
              }
              confirm={live ? "Yayından kaldır" : "Oyunu yayımla"}
            >
              <input type="hidden" name="id" value={gameId} />
              <input type="hidden" name="publish" value={live ? "0" : "1"} />
            </ConfirmForm>
          )}
        </div>
      }
    >
      {!d.final && <p className="sheet">Takım henüz sürüm kesinleştirmedi.</p>}
      <GameView d={d} />
    </Page>
  );
}
