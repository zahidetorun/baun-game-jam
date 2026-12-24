import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { Badge, DataTable, Empty, Page } from "@/components/ui";
import { dayKey, formatDate, formatDateTime } from "@/lib/dates";
import { formatMinutes, formatMoney } from "@/lib/money";
import { ROLE_LABELS } from "@/lib/roles";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listPay, listRates } from "@/server/modules/pay";
import { listTrainings, teachingPool } from "@/server/modules/trainings";
import {
  approvePayAction,
  correctPayAction,
  deleteRateAction,
  markPaidAction,
  recordMinutesAction,
  setRateAction,
} from "../actions";

export const metadata = { title: "Hakediş" };
const STATUS = {
  pending: ["warn", "Onay bekliyor"],
  approved: ["info", "Onaylandı, ödeme bekliyor"],
  paid: ["ok", "Ödendi"],
} as const;

export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params;
  const data = await orNotFound(listPay(actor, id));
  const [rates, pool, trainings] = data.manage
    ? await Promise.all([listRates(actor, id), teachingPool(actor, id), listTrainings(actor, id)])
    : [[], [], []];
  const hid = (v: string) => <input type="hidden" name="id" value={v} />;
  return (
    <Page
      title={data.manage ? "Eğitmen hakedişleri" : "Hakedişlerim"}
      aside={
        data.manage && (
          <a className="btn btn-plain" href={`/panel/etkinlikler/${id}/rapor?tur=hakedis&bicim=xlsx`}>
            Excel indir
          </a>
        )
      }
    >
      {data.due.length > 0 && (
        <section className="sheet">
          <h2 className="mb-1">Süresi girilmemiş eğitimler</h2>
          <p className="mb-3 text-muted">Planlanan süre yazılı gelir; gerçekleşen süre farklıysa değiştirin.</p>
          <ul>
            {data.due.map((d) => (
              <li
                key={d.trainingId + d.userId}
                className="border-t border-line py-3 flex flex-wrap items-end justify-between gap-3"
              >
                <span>
                  <strong>{d.training}</strong>
                  <span className="block text-sm text-muted">
                    {data.manage && `${d.name}, `}
                    {formatDateTime(d.startsAt)}
                  </span>
                </span>
                <ActionForm action={recordMinutesAction} className="flex items-end gap-2">
                  {hid(d.trainingId)}
                  <input type="hidden" name="userId" value={d.userId} />
                  <Field className="w-32" label="Dakika" name="minutes" type="number" defaultValue={d.minutes} />
                  <Submit className="btn btn-plain">Süreyi kaydet</Submit>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.people.length > 0 && (
        <DataTable head={["Kişi", "Onaylı süre", "Hakediş", "Ödenen", "Kalan"]}>
          {data.people.map((p) => (
            <tr key={p.userId}>
              <td>{p.name}</td>
              <td>{formatMinutes(p.minutes)}</td>
              <td>{formatMoney(p.amount)}</td>
              <td>{formatMoney(p.paid)}</td>
              <td>{formatMoney(p.amount - p.paid)}</td>
            </tr>
          ))}
          {data.manage && (
            <tr className="font-semibold">
              <td colSpan={2}>Etkinliğin toplam eğitim maliyeti</td>
              <td colSpan={3}>{formatMoney(data.total)}</td>
            </tr>
          )}
        </DataTable>
      )}
      {data.entries.length === 0 ? (
        <Empty>Henüz süre kaydı yok.</Empty>
      ) : (
        <section className="sheet">
          <h2 className="mb-2">Kayıtlar</h2>
          <ul>
            {data.entries.map((e) => (
              <li key={e.id} className="border-t border-line py-4 flex flex-wrap justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {e.training} <Badge tone={STATUS[e.status][0]}>{STATUS[e.status][1]}</Badge>
                  </p>
                  <p className="text-sm text-muted">
                    {data.manage && `${e.name}, ${ROLE_LABELS[e.role].toLocaleLowerCase("tr")}. `}
                    {formatDate(e.startsAt)}. Planlanan {formatMinutes(e.plannedMinutes)}, gerçekleşen{" "}
                    {formatMinutes(e.actualMinutes)}
                  </p>
                  {e.amount !== null && (
                    <p>
                      {formatMoney(e.amount)}{" "}
                      <span className="text-sm text-muted">(saatlik {formatMoney(e.hourly!)})</span>
                    </p>
                  )}
                  {e.paidAt && (
                    <p className="text-sm">
                      {formatDate(e.paidAt)} tarihinde ödendi{e.payNote && `: ${e.payNote}`}
                    </p>
                  )}
                  {data.corrections
                    .filter((c) => c.entryId === e.id)
                    .map((c, i) => (
                      <p key={i} className="text-sm mt-1">
                        Düzeltme: {c.oldMinutes} → {c.newMinutes} dk, {formatMoney(c.oldAmount)} →{" "}
                        {formatMoney(c.newAmount)}. {c.reason}{" "}
                        <span className="text-muted">
                          ({c.actor}, {formatDateTime(c.createdAt)})
                        </span>
                      </p>
                    ))}
                </div>
                {data.manage && e.userId !== actor.id && (
                  <div className="flex flex-wrap gap-2 items-start">
                    {e.status === "pending" && (
                      <ConfirmForm
                        action={approvePayAction}
                        trigger="Süreyi onayla"
                        title="Süreyi onayla"
                        text={`${e.name} için ${formatMinutes(e.actualMinutes)} onaylanır ve ücret bugünkü tarifeyle sabitlenir.`}
                        confirm="Süreyi onayla"
                      >
                        {hid(e.id)}
                      </ConfirmForm>
                    )}
                    {e.status === "approved" && (
                      <>
                        <ConfirmForm
                          action={markPaidAction}
                          trigger="Ödendi işaretle"
                          title="Ödendi işaretle"
                          text={`${e.name}, ${formatMoney(e.amount!)}. Ödenen kayıt bir daha değişmez.`}
                          confirm="Ödendi işaretle"
                        >
                          {hid(e.id)}
                          <Field
                            className="mb-3"
                            label="Ödeme tarihi"
                            name="paidOn"
                            type="date"
                            defaultValue={dayKey(new Date())}
                          />
                          <Field className="mb-4" label="Açıklama (isteğe bağlı)" name="note" />
                        </ConfirmForm>
                        <ConfirmForm
                          action={correctPayAction}
                          trigger="Düzelt"
                          title="Onaylı süreyi düzelt"
                          text="Eski ve yeni değerler gerekçenizle birlikte kalıcı olarak saklanır."
                          confirm="Düzeltmeyi kaydet"
                        >
                          {hid(e.id)}
                          <Field
                            className="mb-3"
                            label="Doğru süre (dakika)"
                            name="minutes"
                            type="number"
                            defaultValue={e.actualMinutes}
                          />
                          <Field className="mb-4" label="Gerekçe" name="reason" rows={2} />
                        </ConfirmForm>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.manage && (
        <section className="sheet">
          <h2 className="mb-1">Ücret tarifeleri</h2>
          <p className="mb-4 text-muted">
            En özel tarife geçerlidir: kişi ve eğitim, kişi, eğitim, görev. Tarife değişikliği onaylı hakedişleri
            etkilemez.
          </p>
          <ul className="mb-5">
            {rates.map((r) => (
              <li key={r.id} className="border-t border-line py-2 flex items-center justify-between gap-3">
                <span>
                  {ROLE_LABELS[r.role]}
                  {r.person && `, ${r.person}`}
                  {r.training && `, ${r.training}`}: <strong>{formatMoney(r.hourly)}</strong> / saat
                </span>
                <ConfirmForm
                  danger
                  action={deleteRateAction}
                  trigger="Sil"
                  title="Tarifeyi sil"
                  text="Onaylı hakedişler korunur; yeni onaylar kalan tarifelere göre hesaplanır."
                  confirm="Tarifeyi sil"
                >
                  <input type="hidden" name="eventId" value={id} />
                  {hid(r.id)}
                </ConfirmForm>
              </li>
            ))}
          </ul>
          <ActionForm action={setRateAction} resetOnSuccess>
            <input type="hidden" name="eventId" value={id} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Görev" name="role" options={{ instructor: "Eğitmen", assistant: "Yardımcı eğitmen" }} />
              <Field label="Saatlik ücret (TL)" name="hourly" inputMode="decimal" placeholder="750,00" />
              <Field
                label="Kişi"
                name="userId"
                options={{ "": "Herkes", ...Object.fromEntries(pool.map((p) => [p.userId, p.name])) }}
              />
              <Field
                label="Eğitim"
                name="trainingId"
                options={{ "": "Bütün eğitimler", ...Object.fromEntries(trainings.map((t) => [t.id, t.title])) }}
              />
            </div>
            <div className="mt-4">
              <Submit>Tarifeyi kaydet</Submit>
            </div>
          </ActionForm>
        </section>
      )}
    </Page>
  );
}
