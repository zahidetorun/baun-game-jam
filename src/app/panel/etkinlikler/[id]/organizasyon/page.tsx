import Link from "next/link";
import { BarList, Stats } from "@/components/charts";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { FileImage } from "@/components/game";
import { Badge, DataTable, Empty, Page } from "@/components/ui";
import { ImageUpload } from "@/components/upload";
import { dayKey, formatDate, formatDateTime, toLocalInput } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { pick, type SearchParams } from "@/lib/query";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listSponsors } from "@/server/modules/content";
import { getManagedEvent } from "@/server/modules/events";
import { organizationBoard, type OrgKind } from "@/server/modules/organization";
import { deleteOrgAction, deleteSponsorAction, saveOrgAction, saveSponsorAction } from "../community-actions";

export const metadata = { title: "Organizasyon" };
const TABS = {
  butce: "Bütçe",
  sponsor: "Sponsorlar",
  gorev: "Görevler",
  ekipman: "Ekipman",
  alan: "Çalışma alanları",
  yemek: "Yemek ve ikram",
};
const GEAR = { available: "Boşta", assigned: "Takımda", broken: "Arızalı" },
  TASK = { todo: "Yapılacak", doing: "Yapılıyor", done: "Bitti" };
const lira = (k: number) => (k / 100).toFixed(2).replace(".", ",");

export default async function OrganizationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requireActor(),
    { id } = await params,
    want = (await pick(searchParams, "bolum")).bolum ?? "butce",
    tab = (Object.hasOwn(TABS, want) ? want : "butce") as keyof typeof TABS;
  const b = await orNotFound(organizationBoard(actor, id)),
    [event, sponsors] = await Promise.all([orNotFound(getManagedEvent(actor, id)), listSponsors(actor, id)]),
    open = event.status !== "archived",
    s = b.summary;
  const teamOptions = { "": "Takım yok", ...Object.fromEntries(b.teams.map((t) => [t.id, t.name])) },
    teamName = (t: string | null) => (t ? teamOptions[t as ""] : "");
  const hid = (kind?: OrgKind, row?: string) => (
    <>
      <input type="hidden" name="eventId" value={id} />
      {kind && <input type="hidden" name="kind_" value={kind} />}
      {row && <input type="hidden" name="id" value={row} />}
    </>
  );
  const add = (kind: OrgKind, title: string, fields: React.ReactNode) =>
    open && (
      <ActionForm action={saveOrgAction} resetOnSuccess className="sheet">
        {hid(kind)}
        <h2 className="mb-4">{title}</h2>
        <div className="grid gap-4 md:grid-cols-2">{fields}</div>
        <div className="mt-4">
          <Submit>Ekle</Submit>
        </div>
      </ActionForm>
    );
  /** Satırdaki "Düzenle" ve "Sil": aynı alanlar kayıtlı değerlerle açılır. */
  const tools = (kind: OrgKind, row: { id: string }, name: string, fields: React.ReactNode) =>
    open && (
      <span className="flex flex-wrap gap-2 justify-end">
        <ConfirmForm
          action={saveOrgAction}
          trigger="Düzenle"
          title={name}
          text="Değişiklik işlem geçmişine yazılır."
          confirm="Kaydet"
        >
          {hid(kind, row.id)}
          <div className="grid gap-3 mb-4">{fields}</div>
        </ConfirmForm>
        <ConfirmForm
          danger
          action={deleteOrgAction}
          trigger="Sil"
          title={`Sil: ${name}`}
          text="Kayıt kalıcı olarak silinir."
          confirm="Sil"
        >
          {hid(kind, row.id)}
        </ConfirmForm>
      </span>
    );
  const noteField = (v = "") => <Field label="Not (isteğe bağlı)" name="note" defaultValue={v} />;
  const F = {
    budget: (r?: (typeof b.budget)[number]) => (
      <>
        <Field
          label="Tür"
          name="kind"
          defaultValue={r?.kind ?? "expense"}
          options={{ expense: "Gider", income: "Gelir" }}
        />
        <Field
          label="Kategori"
          name="category"
          defaultValue={r?.category}
          options={Object.fromEntries(b.categories.map((c) => [c, c]))}
        />
        <Field label="Açıklama" name="title" defaultValue={r?.title} />
        <Field label="Tutar (TL)" name="amount" inputMode="decimal" defaultValue={r && lira(r.amount)} />
        <Field label="Tarih" name="happenedOn" type="date" defaultValue={dayKey(r?.happenedOn ?? new Date())} />
        {noteField(r?.note)}
      </>
    ),
    equipment: (r?: (typeof b.equipment)[number]) => (
      <>
        <Field label="Ekipman" name="name" defaultValue={r?.name} />
        <Field label="Demirbaş veya seri no" name="serial" defaultValue={r?.serial} />
        <Field label="Durum" name="status" defaultValue={r?.status} options={GEAR} />
        <Field label="Takım" name="teamId" defaultValue={r?.teamId ?? ""} options={teamOptions} />
        {noteField(r?.note)}
      </>
    ),
    workspace: (r?: (typeof b.workspaces)[number]) => (
      <>
        <Field label="Alan" name="name" defaultValue={r?.name} />
        <Field label="Kapasite" name="capacity" type="number" defaultValue={r?.capacity} />
        <Field label="Takım" name="teamId" defaultValue={r?.teamId ?? ""} options={teamOptions} />
        {noteField(r?.note)}
      </>
    ),
    meal: (r?: (typeof b.meals)[number]) => (
      <>
        <Field label="Öğün" name="title" defaultValue={r?.title} />
        <Field label="Zaman" name="servedAt" type="datetime-local" defaultValue={toLocalInput(r?.servedAt ?? null)} />
        <Field label="Kişi sayısı" name="headcount" type="number" defaultValue={r?.headcount} />
        <Field label="Maliyet (TL)" name="cost" inputMode="decimal" defaultValue={r ? lira(r.cost) : ""} />
        {noteField(r?.note)}
      </>
    ),
    task: (r?: (typeof b.tasks)[number]) => (
      <>
        <Field label="Görev" name="title" defaultValue={r?.title} />
        <Field
          label="Sorumlu"
          name="assigneeId"
          defaultValue={r?.assigneeId ?? ""}
          options={{ "": "Atanmadı", ...Object.fromEntries(b.organizers.map((o) => [o.id, o.name])) }}
        />
        <Field label="Son tarih" name="dueAt" type="datetime-local" defaultValue={toLocalInput(r?.dueAt ?? null)} />
        <Field label="Durum" name="status" defaultValue={r?.status} options={TASK} />
        {noteField(r?.note)}
      </>
    ),
  };
  const sponsorFields = (r?: (typeof sponsors)[number]) => (
    <>
      <Field label="Ad" name="name" defaultValue={r?.name} />
      <Field label="Kategori" name="tier" defaultValue={r?.tier} placeholder="Ana sponsor" />
      <Field label="Web adresi" name="url" type="url" defaultValue={r?.url ?? ""} placeholder="https://" />
      <Field label="Nakdi destek (TL)" name="cash" inputMode="decimal" defaultValue={r ? lira(r.cash) : ""} />
      <Field label="Ayni destek" name="inKind" defaultValue={r?.inKind} placeholder="5 grafik tablet" />
      <Field
        label="Ayni desteğin değeri (TL)"
        name="inKindValue"
        inputMode="decimal"
        defaultValue={r ? lira(r.inKindValue) : ""}
      />
      <ImageUpload label="Logo" name="logoId" />
    </>
  );
  return (
    <Page
      title="Organizasyon"
      aside={
        <a className="btn btn-plain" href={`/panel/etkinlikler/${id}/rapor?tur=butce&bicim=pdf`}>
          Maliyet raporu (PDF)
        </a>
      }
    >
      <nav aria-label="Bölümler" className="flex gap-5 overflow-x-auto border-b border-line">
        {Object.entries(TABS).map(([k, label]) => (
          <Link key={k} href={`?bolum=${k}`} className="tab" aria-current={k === tab ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {tab === "butce" && (
        <>
          <Stats
            items={[
              {
                label: "Gelir",
                value: formatMoney(s.totalIncome),
                note: s.sponsor ? `${formatMoney(s.sponsor)} sponsor` : undefined,
              },
              {
                label: "Gider",
                value: formatMoney(s.totalExpense),
                note: s.pay ? `${formatMoney(s.pay)} eğitmen` : undefined,
              },
              { label: "Fark", value: formatMoney(s.balance) },
              { label: "Ayni destek", value: formatMoney(s.in_kind), note: "Toplama girmez" },
            ]}
          />
          {s.byCategory.length > 0 && (
            <section className="sheet">
              <h2 className="mb-4">Gider dağılımı</h2>
              <BarList
                data={s.byCategory.map((c) => ({ label: c.category, value: c.amount, note: formatMoney(c.amount) }))}
              />
            </section>
          )}
          {b.budget.length === 0 ? (
            <Empty>Henüz gelir veya gider kaydı yok.</Empty>
          ) : (
            <DataTable head={["Tarih", "Kalem", "Kategori", "Tutar", ""]}>
              {b.budget.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{formatDate(r.happenedOn)}</td>
                  <td>
                    {r.title}
                    {r.note && <span className="block text-sm text-muted">{r.note}</span>}
                  </td>
                  <td>{r.category}</td>
                  <td className="whitespace-nowrap tabular-nums">
                    {r.kind === "income" ? "+" : "−"}
                    {formatMoney(r.amount)}
                  </td>
                  <td>{tools("budget", r, r.title, F.budget(r))}</td>
                </tr>
              ))}
            </DataTable>
          )}
          {add("budget", "Gelir veya gider ekle", F.budget())}
        </>
      )}
      {tab === "sponsor" && (
        <>
          {sponsors.length === 0 ? (
            <Empty>Henüz sponsor yok.</Empty>
          ) : (
            <DataTable head={["Sponsor", "Kategori", "Nakdi", "Ayni", ""]}>
              {sponsors.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="flex items-center gap-3">
                      {r.logoId && (
                        <FileImage id={r.logoId} small alt="" className="h-9 w-14 object-contain rounded bg-white" />
                      )}
                      <strong>{r.name}</strong>
                    </span>
                  </td>
                  <td>{r.tier}</td>
                  <td className="whitespace-nowrap">{formatMoney(r.cash)}</td>
                  <td>
                    {r.inKind && (
                      <>
                        {r.inKind}
                        <span className="block text-sm text-muted">{formatMoney(r.inKindValue)}</span>
                      </>
                    )}
                  </td>
                  <td>
                    {open && (
                      <span className="flex flex-wrap gap-2 justify-end">
                        <ConfirmForm
                          action={saveSponsorAction}
                          trigger="Düzenle"
                          title={r.name}
                          text="Tutarlar herkese açık sayfada gösterilmez."
                          confirm="Kaydet"
                        >
                          {hid(undefined, r.id)}
                          <div className="grid gap-3 mb-4">{sponsorFields(r)}</div>
                        </ConfirmForm>
                        <ConfirmForm
                          danger
                          action={deleteSponsorAction}
                          trigger="Sil"
                          title={`Sil: ${r.name}`}
                          text="Sponsor etkinlik sayfasından ve bütçeden çıkar."
                          confirm="Sil"
                        >
                          {hid(undefined, r.id)}
                        </ConfirmForm>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          {open && (
            <ActionForm action={saveSponsorAction} resetOnSuccess className="sheet">
              {hid()}
              <h2 className="mb-1">Sponsor ekle</h2>
              <p className="mb-4 text-muted">
                Ad, kategori, logo ve bağlantı etkinlik sayfasında görünür. Tutarları yalnızca organizatörler görür.
              </p>
              <div className="grid gap-4 md:grid-cols-2">{sponsorFields()}</div>
              <div className="mt-4">
                <Submit>Sponsoru ekle</Submit>
              </div>
            </ActionForm>
          )}
        </>
      )}
      {tab === "gorev" && (
        <>
          {b.tasks.length === 0 ? (
            <Empty>Henüz görev yok.</Empty>
          ) : (
            <DataTable head={["Görev", "Sorumlu", "Son tarih", "Durum", ""]}>
              {b.tasks.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.title}
                    {r.note && <span className="block text-sm text-muted">{r.note}</span>}
                  </td>
                  <td>{b.organizers.find((o) => o.id === r.assigneeId)?.name ?? "Atanmadı"}</td>
                  <td className="whitespace-nowrap">{r.dueAt && formatDateTime(r.dueAt)}</td>
                  <td>
                    <Badge tone={r.status === "done" ? "ok" : r.status === "doing" ? "info" : "quiet"}>
                      {TASK[r.status]}
                    </Badge>
                  </td>
                  <td>{tools("task", r, r.title, F.task(r))}</td>
                </tr>
              ))}
            </DataTable>
          )}
          {add("task", "Görev ekle", F.task())}
        </>
      )}
      {tab === "ekipman" && (
        <>
          {b.equipment.length === 0 ? (
            <Empty>Henüz ekipman yok.</Empty>
          ) : (
            <DataTable head={["Ekipman", "Demirbaş", "Durum", "Takım", ""]}>
              {b.equipment.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.name}
                    {r.note && <span className="block text-sm text-muted">{r.note}</span>}
                  </td>
                  <td>{r.serial}</td>
                  <td>
                    <Badge tone={r.status === "broken" ? "danger" : r.status === "assigned" ? "info" : "ok"}>
                      {GEAR[r.status]}
                    </Badge>
                  </td>
                  <td>{teamName(r.teamId)}</td>
                  <td>{tools("equipment", r, r.name, F.equipment(r))}</td>
                </tr>
              ))}
            </DataTable>
          )}
          {add("equipment", "Ekipman ekle", F.equipment())}
        </>
      )}
      {tab === "alan" && (
        <>
          {b.workspaces.length === 0 ? (
            <Empty>Henüz çalışma alanı yok.</Empty>
          ) : (
            <DataTable head={["Alan", "Kapasite", "Takım", ""]}>
              {b.workspaces.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.name}
                    {r.note && <span className="block text-sm text-muted">{r.note}</span>}
                  </td>
                  <td>{r.capacity}</td>
                  <td>{teamName(r.teamId) || <span className="text-muted">Boş</span>}</td>
                  <td>{tools("workspace", r, r.name, F.workspace(r))}</td>
                </tr>
              ))}
            </DataTable>
          )}
          {add("workspace", "Çalışma alanı ekle", F.workspace())}
        </>
      )}
      {tab === "yemek" && (
        <>
          {b.meals.length === 0 ? (
            <Empty>Henüz öğün planlanmadı.</Empty>
          ) : (
            <DataTable head={["Öğün", "Zaman", "Kişi", "Maliyet", ""]}>
              {b.meals.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.title}
                    {r.note && <span className="block text-sm text-muted">{r.note}</span>}
                  </td>
                  <td className="whitespace-nowrap">{formatDateTime(r.servedAt)}</td>
                  <td>{r.headcount}</td>
                  <td className="whitespace-nowrap">{formatMoney(r.cost)}</td>
                  <td>{tools("meal", r, r.title, F.meal(r))}</td>
                </tr>
              ))}
            </DataTable>
          )}
          {add("meal", "Öğün ekle", F.meal())}
        </>
      )}
    </Page>
  );
}
