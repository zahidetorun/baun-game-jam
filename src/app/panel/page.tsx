import Link from "next/link";
import { ConfirmForm } from "@/components/form";
import { Empty, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { nextMilestone } from "@/lib/phases";
import { ROLE_LABELS, STATUS_LABELS } from "@/lib/roles";
import { isAdmin } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { listManagedEvents } from "@/server/modules/events";
import { listInvitations } from "@/server/modules/invitations";
import { respondAction } from "./actions";

export default async function Dashboard() {
  const actor = await requireActor();
  const [events, invitations] = await Promise.all([listManagedEvents(actor), listInvitations(actor)]);
  return (
    <Page title={`Merhaba, ${actor.name.split(" ")[0]}`}>
      {invitations.map((i) => (
        <section key={i.id} className="sheet bg-sun text-[#0C2622]">
          <h2>{i.eventName} seni bekliyor</h2>
          <p className="my-3">Başvurun kabul edildi. Yerini ayırmak için {formatDateTime(i.confirmBy!)} tarihine kadar yanıt ver.</p>
          <div className="flex flex-wrap gap-3 [&>button]:border-current [&>button]:text-current">
            <ConfirmForm action={respondAction} trigger="Katılacağım" title="Katılımı onayla" text={`${i.eventName} için yerin ayrılacak.`} confirm="Katılımı onayla"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="attend" value="1" /></ConfirmForm>
            <ConfirmForm danger action={respondAction} trigger="Katılamayacağım" title="Daveti reddet" text="Yerin yedek listedeki adaya geçer. Bu karar geri alınamaz." confirm="Daveti reddet"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="attend" value="0" /></ConfirmForm>
          </div>
        </section>
      ))}
      {events.length === 0 ? invitations.length === 0 && <Empty>Görevli olduğunuz bir etkinlik yok. Bir etkinliğe atandığınızda burada görünür.</Empty> : (
        <ul className="grid gap-3">
          {events.map((e) => {
            const next = e.status === "published" ? nextMilestone(e) : null;
            const roles = actor.roles.filter((r) => r.eventId === e.id).map((r) => ROLE_LABELS[r.role]);
            return (
              <li key={e.id} className="sheet grid gap-1 border-l-8" style={{ borderLeftColor: e.theme.background }}>
                <h2><Link className="hover:underline" href={`/panel/etkinlikler/${e.id}`}>{e.name} {e.year}</Link></h2>
                <p>{STATUS_LABELS[e.status]}{roles.length ? `, göreviniz: ${roles.join(", ")}` : isAdmin(actor) ? ", yönetici olarak görüyorsunuz" : ""}</p>
                {next && <p className="text-muted">Sıradaki tarih: {formatDateTime(next.at)}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
