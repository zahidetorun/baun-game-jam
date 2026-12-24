import { ActionForm, Check, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { FIELD_MODES, OPTIONAL_FIELDS, type OptionalField } from "@/lib/application";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getSettings } from "@/server/modules/application-settings";
import { getManagedEvent } from "@/server/modules/events";
import { saveSettingsAction } from "../../../actions";

export const metadata = { title: "Başvuru ayarları" };

export default async function SettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params;
  const event = await orNotFound(getManagedEvent(actor, id));
  const { config, criteria } = await orNotFound(getSettings(actor, id));
  return (
    <Page title={`${event.name}: başvuru ayarları`}>
      {event.status === "archived" ? (
        <p className="sheet">Arşivlenen etkinliğin ayarları değiştirilemez.</p>
      ) : (
        <ActionForm action={saveSettingsAction} className="grid gap-6">
          <input type="hidden" name="id" value={id} />
          <section className="sheet">
            <h2 className="mb-4">Kimler başvurabilir</h2>
            <Field
              label="İzinli e-posta alan adları"
              name="emailDomains"
              defaultValue={config.emailDomains.join(", ")}
              hint="Virgülle ayırın."
            />
            <Check
              name="studentNoFromEmail"
              defaultChecked={config.studentNoFromEmail}
              label="Öğrenci numarasını e-postadan al (BAÜN adresleri numarayla başlar)"
            />
          </section>
          <section className="sheet">
            <h2 className="mb-4">Form alanları</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {(Object.keys(OPTIONAL_FIELDS) as OptionalField[]).map((k) => (
                <Field
                  key={k}
                  label={OPTIONAL_FIELDS[k]}
                  name={`fields.${k}`}
                  defaultValue={config.fields[k]}
                  options={FIELD_MODES}
                />
              ))}
            </div>
            <h3 className="mt-6 mb-3">Etkinliğe özel sorular</h3>
            <div className="grid gap-4">
              {Array.from({ length: 6 }, (_, i) => config.questions[i]).map((q, i) => (
                <div key={i} className="grid gap-3 md:grid-cols-[1fr_9rem_9rem]">
                  <input type="hidden" name={`questions.${i}.id`} value={q?.id ?? ""} />
                  <Field label={`Soru ${i + 1}`} name={`questions.${i}.label`} defaultValue={q?.label ?? ""} />
                  <Field
                    label="Yanıt"
                    name={`questions.${i}.type`}
                    defaultValue={q?.long ? "long" : "short"}
                    options={{ short: "Kısa", long: "Uzun" }}
                  />
                  <Field
                    label="Durum"
                    name={`questions.${i}.mode`}
                    defaultValue={q?.required ? "required" : "optional"}
                    options={{ optional: "İsteğe bağlı", required: "Zorunlu" }}
                  />
                </div>
              ))}
            </div>
          </section>
          <section className="sheet">
            <h2 className="mb-1">Değerlendirme kriterleri</h2>
            <p className="mb-4 text-muted">
              Ağırlıkların toplamı 100 olmalı. Puanlama başlayınca kriterler kilitlenir.
            </p>
            <div className="grid gap-4">
              {Array.from({ length: 6 }, (_, i) => criteria[i]).map((c, i) => (
                <div key={i} className="grid gap-3 grid-cols-2 md:grid-cols-[1fr_9rem_9rem]">
                  <Field
                    className="col-span-2 md:col-span-1"
                    label={`Kriter ${i + 1}`}
                    name={`criteria.${i}.name`}
                    defaultValue={c?.name ?? ""}
                  />
                  <Field
                    label="En yüksek puan"
                    name={`criteria.${i}.maxScore`}
                    type="number"
                    defaultValue={c?.maxScore ?? 10}
                  />
                  <Field label="Ağırlık" name={`criteria.${i}.weight`} type="number" defaultValue={c?.weight ?? ""} />
                </div>
              ))}
            </div>
          </section>
          <section className="sheet">
            <h2 className="mb-4">Öncelik ve seçim</h2>
            <fieldset className="mb-4">
              <legend className="font-semibold">Öncelikli sınıflar</legend>
              <div className="flex flex-wrap gap-x-6">
                {[1, 2, 3, 4, 5, 6].map((y) => (
                  <Check
                    key={y}
                    name="priorityYears"
                    value={String(y)}
                    defaultChecked={config.priorityYears.includes(y)}
                    label={`${y}. sınıf`}
                  />
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 md:grid-cols-2">
              <Field
                label="Sınıf önceliği (ek puan)"
                name="priorityBonus"
                type="number"
                defaultValue={config.priorityBonus}
              />
              <Field
                label="Önceki yıllarda reddedilene ek puan"
                name="reapplicantBonus"
                type="number"
                defaultValue={config.reapplicantBonus}
              />
              <Field
                label="Aday başına en az değerlendirme"
                name="minReviews"
                type="number"
                defaultValue={config.minReviews}
              />
              <Field
                label="Katılım onayı süresi (saat)"
                name="confirmHours"
                type="number"
                defaultValue={config.confirmHours}
              />
              <Field
                label="Transkript saklama süresi (gün)"
                name="transcriptRetentionDays"
                type="number"
                defaultValue={config.transcriptRetentionDays}
                hint="Sonuçların açıklanmasından itibaren."
              />
              <Field
                label="Kişisel bilgi saklama süresi (gün)"
                name="personalDataRetentionDays"
                type="number"
                defaultValue={config.personalDataRetentionDays}
                hint="Süre dolunca ad, numara, e-posta, telefon ve yanıtlar başvurudan silinir; istatistik kalır."
              />
            </div>
            <Check
              name="autoInvite"
              defaultChecked={config.autoInvite}
              label="Yer açılınca sıradaki yedeği otomatik davet et"
            />
          </section>
          <div>
            <Submit>Ayarları kaydet</Submit>
          </div>
        </ActionForm>
      )}
    </Page>
  );
}
