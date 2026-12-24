import Link from "next/link";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { Badge, DataTable, Empty, Page } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { KINDS, listCertificates, readTemplates, VARS, type Kind } from "@/server/modules/certificates";
import { getManagedEvent } from "@/server/modules/events";
import { issueAction, revokeAction, saveCertificateAction } from "../community-actions";

export const metadata = { title: "Belgeler" };
export default async function CertificatesPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params,
    rows = await orNotFound(listCertificates(actor, id));
  const [event, templates] = await Promise.all([orNotFound(getManagedEvent(actor, id)), readTemplates(db(), id)]),
    open = event.status !== "archived",
    hid = <input type="hidden" name="eventId" value={id} />;
  return (
    <Page
      title="Belgeler"
      aside={
        open && (
          <Link className="link" href={`/panel/etkinlikler/${id}/kurallar`}>
            Belge koşulları
          </Link>
        )
      }
    >
      {open && (
        <section className="sheet">
          <h2 className="mb-1">Belgeleri oluştur</h2>
          <p className="mb-4 text-muted max-w-[68ch]">
            Sonuçlar açıklanınca koşulu sağlayan katılımcılar, görevliler ve ödül alanlar için kendiliğinden oluşur.
            Sonradan koşulu sağlayanlar için buradan yeniden çalıştırabilirsiniz; var olan belgeler yinelenmez.
          </p>
          <ConfirmForm
            action={issueAction}
            trigger="Eksik belgeleri oluştur"
            title="Belgeleri oluştur"
            text="Belgelerin metni şu anki şablondan alınır ve sonradan değişmez."
            confirm="Belgeleri oluştur"
          >
            {hid}
          </ConfirmForm>
        </section>
      )}
      {rows.length === 0 ? (
        <Empty>Henüz belge yok.</Empty>
      ) : (
        <DataTable head={["Kişi", "Belge", "Numara", "Veriliş", ""]}>
          {rows.map((c) => (
            <tr key={c.id}>
              <td className="font-medium whitespace-nowrap">{c.snapshot.name}</td>
              <td>{KINDS[c.kind]}</td>
              <td className="whitespace-nowrap tabular-nums">
                <Link className="link" href={`/belge/${c.number}`}>
                  {c.number}
                </Link>
              </td>
              <td className="whitespace-nowrap">{formatDate(c.issuedAt)}</td>
              <td>
                {c.revokedAt ? (
                  <>
                    <Badge tone="danger">İptal</Badge>
                    <span className="block text-sm text-muted">{c.revokeReason}</span>
                  </>
                ) : (
                  <span className="flex gap-2 justify-end">
                    <a className="btn btn-plain" href={`/belge/${c.number}/pdf`}>
                      PDF
                    </a>
                    <ConfirmForm
                      danger
                      action={revokeAction}
                      trigger="İptal et"
                      title="Belgeyi iptal et"
                      text={`${c.snapshot.name} adına düzenlenen belge, doğrulama sayfasında geçersiz görünür. Geri alınamaz.`}
                      confirm="Belgeyi iptal et"
                    >
                      <input type="hidden" name="id" value={c.id} />
                      <Field className="mb-4" label="Gerekçe" name="reason" rows={2} />
                    </ConfirmForm>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </DataTable>
      )}
      {open && (
        <section className="grid gap-4">
          <div>
            <h2>Belge metinleri</h2>
            <p className="mt-1 text-muted">Kullanılabilen alanlar: {VARS.map((v) => `{{${v}}}`).join(", ")}</p>
          </div>
          {(Object.entries(KINDS) as [Kind, string][]).map(([kind, label]) => (
            <details key={kind} className="sheet">
              <summary className="font-semibold cursor-pointer">{label}</summary>
              <ActionForm action={saveCertificateAction} className="mt-4">
                {hid}
                <input type="hidden" name="kind" value={kind} />
                <div className="grid gap-4 md:grid-cols-2">
                  <Field className="md:col-span-2" label="Başlık" name="title" defaultValue={templates[kind].title} />
                  <Field
                    className="md:col-span-2"
                    label="Metin"
                    name="body"
                    rows={3}
                    defaultValue={templates[kind].body}
                  />
                  <Field label="İmza: ad" name="signer" defaultValue={templates[kind].signer} />
                  <Field label="İmza: unvan" name="signerTitle" defaultValue={templates[kind].signerTitle} />
                </div>
                <div className="mt-4">
                  <Submit>Metni kaydet</Submit>
                </div>
              </ActionForm>
            </details>
          ))}
        </section>
      )}
    </Page>
  );
}
