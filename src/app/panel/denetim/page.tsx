import { Empty, Page, pageNumber, Pager } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listAudit } from "@/server/modules/audit";

export const metadata = { title: "İşlem geçmişi" };
const ACTIONS: Record<string, string> = {
  "auth.login": "Giriş yaptı", "auth.login_failed": "Hatalı giriş denemesi", "auth.reset_requested": "Parola sıfırlama istedi",
  "auth.activation_completed": "Hesabını etkinleştirdi", "auth.password_reset_completed": "Parolasını sıfırladı", "auth.password_changed": "Parolasını değiştirdi",
  "user.created": "Hesap açtı", "user.activated": "Hesabı açtı", "user.deactivated": "Hesabı kapattı", "role.granted": "Görev verdi", "role.revoked": "Görevi kaldırdı",
  "event.created": "Etkinlik oluşturdu", "event.updated": "Etkinliği düzenledi", "event.theme_updated": "Temayı değiştirdi", "event.status_changed": "Etkinlik durumunu değiştirdi", "email.retry": "E-postayı yeniden gönderdi",
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ sayfa?: string }> }) {
  const page = pageNumber((await searchParams).sayfa);
  const { rows, total, pageSize } = await orNotFound(listAudit(await requireActor(), page));
  return (
    <Page title="İşlem geçmişi">
      {rows.length === 0 ? <Empty>Henüz kayıt yok.</Empty> : (
        <div className="sheet overflow-x-auto">
          <table className="table">
            <thead><tr><th scope="col">Tarih</th><th scope="col">Kişi</th><th scope="col">İşlem</th><th scope="col">Ayrıntı</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}><td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td><td>{r.actorName ?? "Bilinmiyor"}</td><td>{ACTIONS[r.action] ?? r.action}</td>
                <td className="text-sm text-muted break-all">{Object.keys(r.data).length ? JSON.stringify(r.data) : ""}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} pageSize={pageSize} />
    </Page>
  );
}
