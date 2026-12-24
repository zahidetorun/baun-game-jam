import { Empty, Page, pageNumber, Pager } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listAudit } from "@/server/modules/audit";

export const metadata = { title: "İşlem geçmişi" };
const ACTIONS: Record<string, string> = {
  "auth.login": "Giriş yaptı",
  "auth.login_failed": "Hatalı giriş denemesi",
  "auth.reset_requested": "Parola sıfırlama istedi",
  "auth.activation_completed": "Hesabını etkinleştirdi",
  "auth.password_reset_completed": "Parolasını sıfırladı",
  "auth.password_changed": "Parolasını değiştirdi",
  "user.created": "Hesap açtı",
  "user.activated": "Hesabı açtı",
  "user.deactivated": "Hesabı kapattı",
  "role.granted": "Görev verdi",
  "role.revoked": "Görevi kaldırdı",
  "event.created": "Etkinlik oluşturdu",
  "event.updated": "Etkinliği düzenledi",
  "event.theme_updated": "Temayı değiştirdi",
  "event.status_changed": "Etkinlik durumunu değiştirdi",
  "catalog.added": "Birim veya bölüm ekledi",
  "catalog.changed": "Bölüm durumunu değiştirdi",
  "application.configured": "Başvuru ayarlarını değiştirdi",
  "application.submitted": "Başvuru yapıldı",
  "application.updated": "Başvuru güncellendi",
  "application.withdrawn": "Başvuru geri çekildi",
  "application.reviewed": "Adayı puanladı",
  "application.student_check": "Öğrencilik kontrolü yaptı",
  "application.accepted": "Aday davet edildi",
  "application.waitlisted": "Aday yedeğe alındı",
  "application.rejected": "Başvuru kabul edilmedi",
  "application.confirmed": "Katılımını onayladı",
  "application.declined": "Daveti reddetti",
  "application.expired": "Davetin süresi doldu",
  "application.exported": "Başvuruları dışa aktardı",
  "transcript.viewed": "Transkript açtı",
  "event.settings_changed": "Etkinlik kuralını değiştirdi",
  "template.changed": "E-posta şablonunu değiştirdi",
  "training.created": "Eğitim ekledi",
  "training.updated": "Eğitimi düzenledi",
  "training.cancelled": "Eğitimi iptal etti",
  "pay.rate_changed": "Ücret tarifesini değiştirdi",
  "pay.minutes_recorded": "Eğitim süresi girdi",
  "pay.approved": "Hakediş onayladı",
  "pay.paid": "Ödeme işaretledi",
  "pay.corrected": "Hakediş düzeltti",
  "team.generated": "Takım taslağı oluşturdu",
  "team.applied": "Takımları kurdu",
  "team.member_moved": "Takım üyesini taşıdı",
  "participant.left": "Katılımcı ayrıldı",
  "jam.theme_set": "Yarışma temasını ayarladı",
  "jam.extended": "Süre uzattı",
  "game.version_submitted": "Oyun sürümü teslim etti",
  "game.finalized": "Sürüm kesinleşti",
  "game.unfinalized": "Kesinleştirmeyi geri aldı",
  "game.published": "Oyunu yayımladı",
  "game.unpublished": "Oyunu yayından kaldırdı",
  "jury.criteria_changed": "Jüri kriterlerini değiştirdi",
  "jury.submitted": "Jüri değerlendirmesini onayladı",
  "jury.reopened": "Jüri değerlendirmesini yeniden açtı",
  "jury.results_finalized": "Sonuçları kesinleştirdi",
  "event.asset_changed": "Etkinlik görselini değiştirdi",
  "sponsor.saved": "Sponsor kaydetti",
  "sponsor.deleted": "Sponsoru sildi",
  "announcement.created": "Duyuru yaptı",
  "media.show": "Paylaşımı yayımladı",
  "media.hide": "Paylaşımı gizledi",
  "media.dismiss": "Bildirimi kapattı",
  "media.hideComment": "Yorumu gizledi",
  "media.deleted": "Paylaşımı sildi",
  "certificate.issued": "Belge oluşturdu",
  "certificate.revoked": "Belgeyi iptal etti",
  "org.created": "Organizasyon kaydı ekledi",
  "org.updated": "Organizasyon kaydını düzenledi",
  "org.deleted": "Organizasyon kaydını sildi",
  "report.exported": "Rapor indirdi",
  "email.retry": "E-postayı yeniden gönderdi",
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ sayfa?: string }> }) {
  const page = pageNumber((await searchParams).sayfa);
  const { rows, total, pageSize } = await orNotFound(listAudit(await requireActor(), page));
  return (
    <Page title="İşlem geçmişi">
      {rows.length === 0 ? (
        <Empty>Henüz kayıt yok.</Empty>
      ) : (
        <div className="sheet sheet-flush" tabIndex={0} role="region" aria-label="Tablo">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Tarih</th>
                <th scope="col">Kişi</th>
                <th scope="col">İşlem</th>
                <th scope="col">Ayrıntı</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                  <td>{r.actorName ?? "Sistem veya aday"}</td>
                  <td>{ACTIONS[r.action] ?? r.action}</td>
                  <td className="text-sm text-muted break-all">
                    {Object.keys(r.data).length ? JSON.stringify(r.data) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} pageSize={pageSize} />
    </Page>
  );
}
