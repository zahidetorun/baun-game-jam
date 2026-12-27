import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Check, ConfirmForm, Field, PdfField, Submit } from "@/components/form";
import { themeStyle } from "@/components/event";
import { Choice, Review, Wizard } from "@/components/wizard";
import { Terrain } from "@/components/terrain";
import { APPLICATION_STATUS, CATEGORY_LABELS, OPTIONAL_FIELDS, type OptionalField } from "@/lib/application";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/server/db";
import { loadSettings } from "@/server/modules/application-settings";
import { getOwnApplication, isOpen, resolveAccess } from "@/server/modules/applications";
import { listActiveDepartments } from "@/server/modules/catalog";
import { getPublicEvent } from "@/server/modules/events";
import { maxTranscript } from "@/server/modules/files";
import { requestLinkAction, submitAction, withdrawAction } from "./actions";

export const metadata: Metadata = { title: "Başvuru" };

const NEXT_STEP: Partial<Record<keyof typeof APPLICATION_STATUS, string>> = {
  submitted: "Organizatörler başvuruları değerlendiriyor. Sonuç e-postayla da gelecek.",
  accepted: "Katılımınızı panelden onaylayın. Hesap bağlantısını e-postanıza gönderdik.",
  confirmed: "Yeriniz ayrıldı. Kampta görüşürüz.",
  waitlisted: "Yer açılırsa sırayla davet ediyoruz ve e-postayla haber veriyoruz.",
  rejected: "Bu yıl yer ayıramadık. Sonraki etkinliklere yeniden başvurabilirsiniz.",
};

export default async function ApplyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getPublicEvent(slug);
  if (!event || event.status !== "published") notFound();
  const open = isOpen(event);
  const access = await resolveAccess((await cookies()).get("basvuru")?.value, slug);
  const { config } = await loadSettings(db(), event.id);
  const hidden = <input type="hidden" name="slug" value={slug} />;
  const app = access ? await getOwnApplication(access) : null;
  const header = (
    <div className="themed" style={themeStyle(event.theme)}>
      <Terrain seed={slug} />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <p>
          <Link className="underline underline-offset-4" href={`/etkinlik/${slug}`}>
            {event.name}
          </Link>
        </p>
        <h1 className="text-4xl mt-2">{access ? "Başvurunuz" : open ? "Başvuru" : "Başvuru sonucu"}</h1>
        {event.applicationEnd && (
          <p className="mt-2">
            {open
              ? `Başvurular ${formatDateTime(event.applicationEnd)} tarihinde kapanıyor.`
              : "Başvuru süresi dışındasınız."}
          </p>
        )}
      </div>
    </div>
  );

  if (!access)
    return (
      <>
        {header}
        <div className="mx-auto w-full max-w-3xl px-4 py-8">
          <ActionForm action={requestLinkAction} className="sheet max-w-xl">
            {hidden}
            <p className="mb-4">
              {open
                ? "Üniversite e-postanızı yazın; formu açan bağlantıyı gönderelim. Daha önce başvurduysanız aynı yolla görüntüleyip değiştirebilirsiniz."
                : "Başvurunuzun sonucunu görmek için üniversite e-postanızı yazın."}
            </p>
            <Field
              label="Öğrenci e-postası"
              name="email"
              type="email"
              autoComplete="email"
              hint={`@${config.emailDomains.join(" veya @")} ile bitmeli.`}
            />
            <div className="mt-4">
              <Submit>Bağlantı gönder</Submit>
            </div>
          </ActionForm>
        </div>
      </>
    );

  const editable = open && (!app || app.status === "submitted");
  const departments = editable ? await listActiveDepartments() : [];
  return (
    <>
      {header}
      <div className="mx-auto w-full max-w-3xl px-4 py-8 grid gap-6">
        {app && (
          <section className="sheet">
            <h2>{APPLICATION_STATUS[app.status]}</h2>
            {app.status === "waitlisted" && (
              <p className="mt-2 font-semibold">
                {CATEGORY_LABELS[app.category]} yedek listesinde {app.waitlistRank}. sıradasınız.
              </p>
            )}
            {NEXT_STEP[app.status] && <p className="mt-2">{NEXT_STEP[app.status]}</p>}
            {app.status === "accepted" && (
              <p className="mt-2 font-semibold">Son onay: {formatDateTime(app.confirmBy!)}</p>
            )}
            <p className="mt-2 text-muted">Son güncelleme: {formatDateTime(app.updatedAt)}</p>
          </section>
        )}
        {!app && !open && <p className="sheet">Bu adresle yapılmış bir başvuru yok.</p>}
        {editable && (
          <ActionForm action={submitAction} className="sheet">
            {hidden}
            <Wizard
              steps={["Kişisel", "Akademik", "Deneyim", "Onay"]}
              submit={app ? "Değişiklikleri kaydet" : "Başvuruyu gönder"}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Ad soyad" name="name" defaultValue={app?.name} autoComplete="name" required />
                <Field
                  label="Telefon"
                  name="phone"
                  type="tel"
                  defaultValue={app?.phone}
                  autoComplete="tel"
                  placeholder="05xx xxx xx xx"
                  required
                />
                <Field label="E-posta" name="shown" defaultValue={access.email} disabled />
                {config.studentNoFromEmail ? (
                  <Field
                    label="Öğrenci numarası"
                    name="shownNo"
                    defaultValue={access.email.split("@")[0]}
                    disabled
                    hint="E-postanızdan alındı."
                  />
                ) : (
                  <Field
                    label="Öğrenci numarası"
                    name="studentNo"
                    defaultValue={app?.studentNo}
                    inputMode="numeric"
                    required
                  />
                )}
                <div className="md:col-span-2">
                  <Choice
                    label="Hangi kategoride başvuruyorsunuz?"
                    name="category"
                    defaultValue={app?.category}
                    options={{
                      programmer: ["Programcı", "Oynanış, araçlar ve teknik altyapı"],
                      designer: ["Tasarımcı", "Görsel, arayüz, ses ve bölüm tasarımı"],
                    }}
                  />
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  className="md:col-span-2"
                  label="Fakülte ve bölüm"
                  name="departmentId"
                  defaultValue={app?.departmentId ?? ""}
                  options={{ "": "Seçin" }}
                  required
                  groups={departments.map((f) => ({
                    label: f.name,
                    options: Object.fromEntries(f.departments.map((d) => [d.id, d.name])),
                  }))}
                />
                <Field
                  label="Sınıf"
                  name="classYear"
                  defaultValue={app?.classYear ?? ""}
                  options={{
                    "": "Seçin",
                    1: "1. sınıf",
                    2: "2. sınıf",
                    3: "3. sınıf",
                    4: "4. sınıf",
                    5: "5. sınıf",
                    6: "6. sınıf",
                  }}
                  required
                />
                <Field
                  label="Genel not ortalaması (4 üzerinden)"
                  name="gpa"
                  inputMode="decimal"
                  defaultValue={app?.gpa.replace(".", ",")}
                  placeholder="3,10"
                  required
                />
                <div className="md:col-span-2">
                  <PdfField
                    label="Transkript"
                    name="transcript"
                    maxBytes={maxTranscript()}
                    required={!app?.transcriptName}
                    hint={
                      app?.transcriptName
                        ? `Yüklü: ${app.transcriptName}. Değiştirmek için yeni dosya seçin.`
                        : `OBS'den aldığınız PDF, en fazla ${maxTranscript() / 1024 / 1024} MB.`
                    }
                  />
                </div>
              </div>
              <div className="grid gap-4">
                {(Object.keys(OPTIONAL_FIELDS) as OptionalField[])
                  .filter((k) => config.fields[k] !== "hidden")
                  .map((k) => (
                    <Field
                      key={k}
                      name={k}
                      label={OPTIONAL_FIELDS[k] + (config.fields[k] === "optional" ? " (isteğe bağlı)" : "")}
                      defaultValue={app?.[k] ?? ""}
                      required={config.fields[k] === "required"}
                      {...(k.endsWith("Url")
                        ? { type: "url", placeholder: k === "githubUrl" ? "https://github.com/kullanici" : "https://" }
                        : { rows: k === "tools" ? 2 : 4 })}
                    />
                  ))}
                {config.questions.map((q) => (
                  <Field
                    key={q.id}
                    name={`answers.${q.id}`}
                    label={q.label + (q.required ? "" : " (isteğe bağlı)")}
                    rows={q.long ? 4 : undefined}
                    defaultValue={app?.answers[q.id] ?? ""}
                    required={q.required}
                  />
                ))}
              </div>
              <div className="grid gap-4">
                <Review
                  fields={{
                    name: "Ad soyad",
                    phone: "Telefon",
                    category: "Kategori",
                    departmentId: "Bölüm",
                    classYear: "Sınıf",
                    gpa: "Not ortalaması",
                    transcript: "Transkript",
                  }}
                />
                <Check
                  name="consent"
                  label={`Bilgilerimin yalnızca bu etkinliğin seçim sürecinde kullanılmasını, transkriptimin sonuçlardan ${Math.min(config.transcriptRetentionDays, config.personalDataRetentionDays)} gün, başvurudaki kişisel bilgilerimin ${config.personalDataRetentionDays} gün sonra silinmesini kabul ediyorum.`}
                />
              </div>
            </Wizard>
          </ActionForm>
        )}
        {editable && app && (
          <div>
            <ConfirmForm
              danger
              action={withdrawAction}
              trigger="Başvuruyu geri çek"
              title="Başvuruyu geri çek"
              text="Başvurunuz ve transkriptiniz silinir. Süre bitmeden yeniden başvurabilirsiniz."
              confirm="Başvuruyu geri çek"
            >
              {hidden}
            </ConfirmForm>
          </div>
        )}
      </div>
    </>
  );
}
