import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Check, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { toLocalInput } from "@/lib/dates";
import { CREATIVE_TYPES } from "@/lib/settings";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadEventSettings } from "@/server/modules/settings";
import { saveRulesAction } from "../actions";

export const metadata = { title: "Kurallar" };
const local = (iso: string | null) => toLocalInput(iso ? new Date(iso) : null);

export default async function RulesPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params;
  if (!can(actor, "event.update", id)) notFound();
  const s = await loadEventSettings(db(), id);
  const section = (key: string, title: string, children: React.ReactNode, note?: string) => (
    <ActionForm action={saveRulesAction} className="sheet">
      <input type="hidden" name="eventId" value={id} />
      <input type="hidden" name="section" value={key} />
      <h2 className={note ? "mb-1" : "mb-4"}>{title}</h2>
      {note && <p className="mb-4 text-muted">{note}</p>}
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
      <div className="mt-4">
        <Submit>Kaydet</Submit>
      </div>
    </ActionForm>
  );
  const number = (name: string, label: string, value: number, hint?: string) => (
    <Field name={name} label={label} type="number" defaultValue={value} hint={hint} />
  );
  return (
    <Page
      title="Etkinlik kuralları"
      aside={
        <Link className="link" href={`/panel/etkinlikler/${id}/sablonlar`}>
          E-posta şablonları
        </Link>
      }
    >
      {section(
        "attendance",
        "Devam ve yoklama",
        <>
          {number("threshold", "Devam koşulu (%)", s.attendance.threshold)}
          {number("lateAfterMinutes", "Geç sayılma (dakika)", s.attendance.lateAfterMinutes)}
          {number(
            "latePercent",
            "Geç katılımın değeri (%)",
            s.attendance.latePercent,
            "100 yazarsanız geç katılım tam sayılır.",
          )}
          <Field
            name="excused"
            label="Mazeretli devamsızlık"
            defaultValue={s.attendance.excused}
            options={{ exclude: "Orana katılmaz", count: "Katılmış sayılır", absent: "Yok sayılır" }}
          />
          {number("qrMinutes", "QR yoklama süresi (dakika)", s.attendance.qrMinutes)}
        </>,
      )}
      {section(
        "creative",
        "Yaratıcı girdiler",
        <>
          <Field
            className="md:col-span-2"
            name="deadline"
            label="Son tarih"
            type="datetime-local"
            defaultValue={local(s.creative.deadline)}
            hint="Boş bırakırsanız takımlar kurulana kadar değiştirilebilir."
          />
          {Array.from({ length: 10 }, (_, i) => s.creative.items[i])
            .slice(0, Math.max(6, s.creative.items.length + 1))
            .map((item, i) => (
              <div key={i} className="grid grid-cols-[1fr_11rem] gap-3 md:col-span-2">
                <input type="hidden" name={`items.${i}.id`} value={item?.id ?? ""} />
                <Field name={`items.${i}.label`} label={`Girdi ${i + 1}`} defaultValue={item?.label ?? ""} />
                <Field
                  name={`items.${i}.type`}
                  label="Tür"
                  defaultValue={item?.type ?? "word"}
                  options={CREATIVE_TYPES}
                />
              </div>
            ))}
        </>,
        "Boş bırakılan satırlar forma eklenmez.",
      )}
      {section(
        "teams",
        "Takımlar",
        <>
          {number("teamCount", "Takım sayısı", s.teams.teamCount)}
          {number("programmersPerTeam", "Takım başına programcı", s.teams.programmersPerTeam)}
          {number("designersPerTeam", "Takım başına tasarımcı", s.teams.designersPerTeam)}
          <Field
            name="extras"
            label="Artan katılımcı olursa"
            defaultValue={s.teams.extras}
            options={{ reject: "Takım kurma, uyar", distribute: "Takımlara dağıt" }}
          />
          <Field
            name="balance"
            label="Dengeleme"
            defaultValue={s.teams.balance}
            options={{ class: "Sınıfa göre", score: "Başvuru puanına göre", none: "Tamamen rastgele" }}
          />
        </>,
      )}
      {section(
        "jury",
        "Jüri",
        <>
          {number("minReviews", "Oyun başına en az değerlendirme", s.jury.minReviews)}
          <Field
            name="tieBreak"
            label="Eşitlik kuralı"
            defaultValue={s.jury.tieBreak}
            options={{ criteria: "En ağırlıklı kriterin puanı", votes: "Halk oyu", shared: "Sıra paylaşılır" }}
          />
        </>,
      )}
      {section(
        "voting",
        "Halk oylaması",
        <>
          <Field name="start" label="Başlangıç" type="datetime-local" defaultValue={local(s.voting.start)} />
          <Field name="end" label="Bitiş" type="datetime-local" defaultValue={local(s.voting.end)} />
          <Field
            className="md:col-span-2"
            name="emailDomains"
            label="Oy verebilecek e-posta alan adları (isteğe bağlı)"
            defaultValue={s.voting.emailDomains.join(", ")}
            hint="Boşsa herkes oy verebilir. Her e-posta bir oy hakkına sahiptir ve doğrulanır."
          />
          <Check name="enabled" defaultChecked={s.voting.enabled} label="Halk oylaması açık" />
        </>,
      )}
      {section(
        "certificates",
        "Katılım belgesi koşulları",
        <>
          <Check
            name="requireAttendance"
            defaultChecked={s.certificates.requireAttendance}
            label="Devam koşulunu karşılama"
          />
          <Check
            name="requireGame"
            defaultChecked={s.certificates.requireGame}
            label="Takımının oyun teslim etmiş olması"
          />
        </>,
      )}
      {section(
        "media",
        "Fotoğraf ve video",
        <>
          <Check
            name="premoderation"
            defaultChecked={s.media.premoderation}
            label="Paylaşımlar onaydan sonra görünsün"
          />
          <Check name="allowPublic" defaultChecked={s.media.allowPublic} label="Herkese açık paylaşıma izin ver" />
        </>,
      )}
      {section(
        "reminders",
        "Hatırlatmalar",
        <>
          {number("applicationHours", "Başvuru bitmeden (saat)", s.reminders.applicationHours)}
          {number("confirmHours", "Katılım onayı bitmeden (saat)", s.reminders.confirmHours)}
          {number("trainingHours", "Eğitimden önce (saat)", s.reminders.trainingHours)}
          {number("submissionHours", "Oyun tesliminden önce (saat)", s.reminders.submissionHours)}
          {number("juryHours", "Sonuçlardan önce jüriye (saat)", s.reminders.juryHours)}
        </>,
        "0 yazarsanız o hatırlatma gönderilmez.",
      )}
      {section(
        "budget",
        "Bütçe kategorileri",
        <Field
          className="md:col-span-2"
          name="categories"
          label="Kategoriler"
          defaultValue={s.budget.categories.join(", ")}
          hint="Virgülle ayırın. Eski kayıtların kategorisi değişmez."
        />,
      )}
      {section(
        "archive",
        "Arşiv",
        <Check
          name="showParticipants"
          defaultChecked={s.archive.showParticipants}
          label="Takım üyelerinin adları herkese açık sayfada görünsün"
        />,
      )}
    </Page>
  );
}
