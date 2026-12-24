import { notFound } from "next/navigation";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { FileImage } from "@/components/game";
import { Empty, Page } from "@/components/ui";
import { ImageUpload } from "@/components/upload";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { readAssets, readFaqs } from "@/server/modules/content";
import { getManagedEvent } from "@/server/modules/events";
import { deleteFaqAction, saveFaqAction, setAssetAction } from "../community-actions";

export const metadata = { title: "Sayfa içeriği" };
const ASSETS = [
  ["logo", "Logo", "Saydam zeminli PNG en iyi sonucu verir."],
  ["cover", "Kapak", "Etkinlik kartlarında görünür."],
  ["background", "Arka plan", "Etkinlik sayfasının üst bölümünde, tema renginin altında görünür."],
] as const;
export default async function ContentPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params;
  if (!can(actor, "event.update", id)) notFound();
  const [event, assets, faqs] = await Promise.all([
      orNotFound(getManagedEvent(actor, id)),
      readAssets(db(), id),
      readFaqs(db(), id),
    ]),
    open = event.status !== "archived",
    hid = <input type="hidden" name="eventId" value={id} />;
  const fields = (f?: (typeof faqs)[number]) => (
    <>
      <Field label="Soru" name="question" defaultValue={f?.question} />
      <Field label="Yanıt" name="answer" rows={4} defaultValue={f?.answer} />
    </>
  );
  return (
    <Page title="Sayfa içeriği" back={{ href: `/panel/etkinlikler/${id}/onizleme`, label: "Sayfayı ön izle" }}>
      <section className="grid gap-4 lg:grid-cols-3">
        {ASSETS.map(([kind, label, hint]) => (
          <div key={kind} className="sheet flex flex-col gap-4">
            <div>
              <h2>{label}</h2>
              <p className="text-sm text-muted">{hint}</p>
            </div>
            {assets[kind] ? (
              <FileImage
                id={assets[kind]}
                small
                alt={`${label} görseli`}
                className="w-full aspect-video object-contain rounded bg-raised"
              />
            ) : (
              <p className="grid place-items-center aspect-video rounded bg-raised text-sm text-muted">Görsel yok</p>
            )}
            {open && (
              <div className="mt-auto grid gap-3">
                <ActionForm action={setAssetAction} key={assets[kind] ?? "yok"}>
                  {hid}
                  <input type="hidden" name="kind" value={kind} />
                  <ImageUpload label="Yeni görsel" name="fileId" />
                  <div className="mt-3">
                    <Submit>Kaydet</Submit>
                  </div>
                </ActionForm>
                {assets[kind] && (
                  <ConfirmForm
                    danger
                    action={setAssetAction}
                    trigger="Kaldır"
                    title={`${label} görselini kaldır`}
                    text="Görsel kalıcı olarak silinir; sayfa tema renkleriyle görünür."
                    confirm="Kaldır"
                  >
                    {hid}
                    <input type="hidden" name="kind" value={kind} />
                    <input type="hidden" name="fileId" value="" />
                  </ConfirmForm>
                )}
              </div>
            )}
          </div>
        ))}
      </section>
      <section className="sheet">
        <h2 className="mb-3">Sık sorulan sorular</h2>
        {faqs.length === 0 ? (
          <Empty>Henüz soru eklenmedi.</Empty>
        ) : (
          <ul>
            {faqs.map((f) => (
              <li
                key={f.id}
                className="border-t border-line first:border-0 py-4 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="max-w-[60ch]">
                  <h3>{f.question}</h3>
                  <p className="mt-1 text-muted whitespace-pre-line break-words">{f.answer}</p>
                </div>
                {open && (
                  <span className="flex gap-2">
                    <ConfirmForm
                      action={saveFaqAction}
                      trigger="Düzenle"
                      title="Soruyu düzenle"
                      text=""
                      confirm="Kaydet"
                    >
                      {hid}
                      <input type="hidden" name="id" value={f.id} />
                      <div className="grid gap-3 mb-4">{fields(f)}</div>
                    </ConfirmForm>
                    <ConfirmForm
                      danger
                      action={deleteFaqAction}
                      trigger="Sil"
                      title="Soruyu sil"
                      text={f.question}
                      confirm="Sil"
                    >
                      {hid}
                      <input type="hidden" name="id" value={f.id} />
                    </ConfirmForm>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {open && (
        <ActionForm action={saveFaqAction} resetOnSuccess className="sheet">
          {hid}
          <h2 className="mb-4">Soru ekle</h2>
          <div className="grid gap-4">{fields()}</div>
          <div className="mt-4">
            <Submit>Soruyu ekle</Submit>
          </div>
        </ActionForm>
      )}
    </Page>
  );
}
