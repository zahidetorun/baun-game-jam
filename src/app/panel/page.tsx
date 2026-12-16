import Link from "next/link";
import { ConfirmForm } from "@/components/form";
import { Empty, EventBadge, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { nextMilestone } from "@/lib/phases";
import { ROLE_LABELS } from "@/lib/roles";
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
        <section key={i.id} className="sheet border-l-4 border-l-brand">
          <h2>{i.eventName} seni bekliyor</h2>
          <p className="my-3">Başvurun kabul edildi. Yerini ayırmak için {formatDateTime(i.confirmBy!)} tarihine kadar yanıt ver.</p>
          <div className="flex flex-wrap gap-3">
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
              <li key={e.id} className="sheet flex gap-4">
                <span aria-hidden="true" className="w-1.5 rounded-full shrink-0" style={{ background: e.theme.background, boxShadow: "0 0 0 1px var(--line)" }} />
                <div className="min-w-0 flex-1 grid gap-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2><Link className="hover:underline underline-offset-4" href={`/panel/etkinlikler/${e.id}`}>{e.name} {e.year}</Link></h2><EventBadge status={e.status} /></div>
                  <p>{roles.length ? `Göreviniz: ${roles.join(", ")}` : isAdmin(actor) ? "Yönetici olarak görüyorsunuz" : ""}</p>
                  {next && <p className="text-sm text-muted">Sıradaki tarih: {formatDateTime(next.at)}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
