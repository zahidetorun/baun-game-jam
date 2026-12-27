import Link from "next/link";
import { BarList, ColumnChart, Stats } from "@/components/charts";
import { PhaseSteps, phaseLabel } from "@/components/event";
import { ConfirmForm } from "@/components/form";
import { FileImage } from "@/components/game";
import { Icon } from "@/components/icons";
import { Badge, Empty, EventBadge, Meter } from "@/components/ui";
import { CATEGORY_LABELS } from "@/lib/application";
import { formatDateTime, formatDay, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { nextMilestone } from "@/lib/phases";
import { ROLE_LABELS } from "@/lib/roles";
import { requireActor } from "@/server/auth/session";
import { isOrganizer, juryTodo, organizerBoard, participantBoard, teacherBoard } from "@/server/modules/dashboard";
import { listManagedEvents } from "@/server/modules/events";
import { listInvitations } from "@/server/modules/invitations";
import { can } from "@/server/auth/permissions";
import { eventMedia } from "@/server/modules/media";
import { listNotifications } from "@/server/modules/notifications";
import { organizationBoard } from "@/server/modules/organization";
import { assetsOf, listGallery } from "@/server/modules/showcase";
import { respondAction } from "./actions";

const day = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
const Panel = ({
  title,
  link,
  children,
  className = "",
}: {
  title: string;
  link?: [string, string];
  children: React.ReactNode;
  className?: string;
}) => (
  <section className={`sheet ${className}`}>
    <div className="flex items-baseline justify-between gap-3 mb-4">
      <h2>{title}</h2>
      {link && (
        <Link className="text-sm font-medium text-muted hover:text-ink" href={link[0]}>
          {link[1]}
        </Link>
      )}
    </div>
    {children}
  </section>
);
/** Yapılacaklar: sayı, iş ve doğrudan ilgili ekran. */
const Todo = ({ items, empty }: { items: [number, string, string][]; empty: string }) =>
  items.length === 0 ? (
    <p className="text-muted">{empty}</p>
  ) : (
    <ul className="-mx-2">
      {items.map(([n, label, href]) => (
        <li key={href + label}>
          <Link href={href} className="flex items-center gap-3 rounded-md px-2 min-h-11 hover:bg-raised">
            <span className="min-w-8 text-right font-display text-lg font-semibold tabular-nums">{n}</span>
            <span className="flex-1">{label}</span>
            <Icon name="arrow" className="text-muted size-4!" />
          </Link>
        </li>
      ))}
    </ul>
  );

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ etkinlik?: string }> }) {
  const actor = await requireActor(),
    wanted = (await searchParams).etkinlik;
  const [all, invitations, notices] = await Promise.all([
    listManagedEvents(actor),
    listInvitations(actor),
    listNotifications(actor, 1, 5),
  ]);
  const live = all
    .filter((e) => e.status === "published")
    .sort((a, b) => +(nextMilestone(a)?.at ?? 8e15) - +(nextMilestone(b)?.at ?? 8e15));
  // Varsayılan: kişinin en yakın tarihli etkinliği. Başkası üstteki listeden seçilir.
  const event = all.find((e) => e.id === wanted) ?? live[0] ?? all[0],
    base = event && `/panel/etkinlikler/${event.id}`;
  const [org, me, teach, jury] = event
    ? await Promise.all([
        isOrganizer(actor, event.id) ? organizerBoard(actor, event) : null,
        participantBoard(actor, event),
        teacherBoard(actor, event),
        juryTodo(actor, event),
      ])
    : [null, null, null, null];
  const [cover, shots, games, plan] = event
    ? await Promise.all([
        assetsOf([event.id]).then((f) => f(event.id).cover),
        can(actor, "event.member", event.id) ? eventMedia(actor, event.id, { limit: 4 }).then((m) => m.rows) : [],
        listGallery({ event: event.slug, limit: 4 }).then((g) => g.rows),
        can(actor, "budget.manage", event.id) ? organizationBoard(actor, event.id) : null,
      ])
    : [undefined, [], [], null];
  const next = event && event.status === "published" ? nextMilestone(event) : null;
  const roles = event ? actor.roles.filter((r) => r.eventId === event.id).map((r) => ROLE_LABELS[r.role]) : [];
  return (
    <div className="grid gap-5 grid-cols-[minmax(0,1fr)]">
      <div className="flex flex-wrap items-center justify-between gap-3 min-h-11">
        <h1>Merhaba, {actor.name.split(" ")[0]}</h1>
        {all.length > 1 && (
          <nav
            aria-label="Etkinlik seç"
            className="flex max-w-full overflow-x-auto rounded-lg border border-line p-0.5"
          >
            {[...live, ...all.filter((e) => e.status !== "published")].slice(0, 5).map((e) => (
              <Link
                key={e.id}
                href={`/panel?etkinlik=${e.id}`}
                aria-current={e.id === event!.id ? "true" : undefined}
                className="px-3 min-h-11 lg:min-h-10 inline-flex items-center rounded-md text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-[current]:bg-surface aria-[current]:text-ink"
              >
                {e.name}
              </Link>
            ))}
          </nav>
        )}
      </div>
      {invitations.map((i) => (
        <section key={i.id} className="sheet border-brand!">
          <h2>{i.eventName} sizi bekliyor</h2>
          <p className="my-3">
            Başvurunuz kabul edildi. Yerinizi ayırmak için {formatDateTime(i.confirmBy!)} tarihine kadar yanıt verin.
          </p>
          <div className="flex flex-wrap gap-3">
            <ConfirmForm
              action={respondAction}
              trigger="Katılacağım"
              title="Katılımı onayla"
              text={`${i.eventName} için yeriniz ayrılacak.`}
              confirm="Katılımı onayla"
            >
              <input type="hidden" name="id" value={i.id} />
              <input type="hidden" name="attend" value="1" />
            </ConfirmForm>
            <ConfirmForm
              danger
              action={respondAction}
              trigger="Katılamayacağım"
              title="Daveti reddet"
              text="Yeriniz yedek listedeki adaya geçer. Bu karar geri alınamaz."
              confirm="Daveti reddet"
            >
              <input type="hidden" name="id" value={i.id} />
              <input type="hidden" name="attend" value="0" />
            </ConfirmForm>
          </div>
        </section>
      ))}
      {!event ? (
        invitations.length === 0 && (
          <Empty>Görevli veya katılımcı olduğunuz bir etkinlik yok. Bir etkinliğe eklendiğinizde burada görünür.</Empty>
        )
      ) : (
        <section className="sheet p-0! overflow-hidden grid lg:grid-cols-[1fr_17rem]">
          <div className="p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 mb-6">
              <div>
                <h2 className="text-2xl">
                  <Link className="hover:underline underline-offset-4" href={base!}>
                    {event.name} {event.year}
                  </Link>
                </h2>
                <p className="mt-1 text-muted">
                  {event.status === "published" ? phaseLabel(event) : ""}
                  {roles.length > 0 && (
                    <>
                      {event.status === "published" && ". "}
                      {roles.join(", ")}
                    </>
                  )}
                </p>
              </div>
              <div className="sm:text-right">
                {next ? (
                  <>
                    <p className="text-sm text-muted">Sıradaki tarih</p>
                    <p className="font-semibold">{formatDateTime(next.at)}</p>
                  </>
                ) : (
                  <EventBadge status={event.status} />
                )}
              </div>
            </div>
            <PhaseSteps event={event} />
          </div>
          {cover && (
            <Link
              href={event.status === "draft" ? base! : `/etkinlik/${event.slug}`}
              className="relative hidden lg:block min-h-52"
            >
              <FileImage
                id={cover}
                small
                alt={`${event.name} sayfasını aç`}
                className="absolute inset-0 w-full h-full object-cover"
              />
            </Link>
          )}
        </section>
      )}

      {me && event && (
        <div className="grid gap-5 lg:grid-cols-[3fr_2fr] items-start">
          <div className="grid gap-5">
            {me.creativeMissing && (
              <Link
                href={`${base}/girdiler`}
                className="sheet border-brand! flex items-center justify-between gap-4 hover:bg-raised"
              >
                <span>
                  <strong className="block">Yaratıcı girdilerinizi verin</strong>
                  <span className="text-muted">Takımınız bu kavram ve renklerden yola çıkacak.</span>
                </span>
                <Icon name="arrow" />
              </Link>
            )}
            <Panel title="Eğitim takvimi" link={[`${base}/egitimler`, "Bütün program"]}>
              {me.next.length === 0 ? (
                <p className="text-muted">Yaklaşan eğitim yok.</p>
              ) : (
                <ul>
                  {me.next.map((t) => (
                    <li
                      key={t.id}
                      className="border-t border-line first:border-0 py-3 grid sm:grid-cols-[10rem_1fr] gap-x-4"
                    >
                      <span className="text-sm text-muted">
                        {formatDay(t.startsAt)}
                        <span className="block text-ink font-semibold tabular-nums">
                          {formatTime(t.startsAt)} – {formatTime(t.endsAt)}
                        </span>
                      </span>
                      <span>
                        <Link className="font-semibold hover:underline" href={`${base}/egitimler/${t.id}`}>
                          {t.title}
                        </Link>
                        <span className="block text-sm text-muted">{t.location}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {me.team && (
              <Panel title="Açık görevler" link={[`${base}/takimlar/${me.team.id}`, "Takım alanı"]}>
                {me.team.tasks.length === 0 ? (
                  <p className="text-muted">Açık görev yok.</p>
                ) : (
                  <ul>
                    {me.team.tasks.map((t) => (
                      <li
                        key={t.id}
                        className="border-t border-line first:border-0 py-2.5 flex items-center justify-between gap-3"
                      >
                        <span>{t.title}</span>
                        <span className="flex gap-2">
                          {t.mine && <Badge tone="info">Sizde</Badge>}
                          <Badge tone="quiet">{t.status === "doing" ? "Yapılıyor" : "Yapılacak"}</Badge>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}
            <Panel title="Son bildirimler" link={["/panel/bildirimler", "Hepsi"]}>
              <Notices rows={notices.rows} />
            </Panel>
          </div>
          <div className="grid gap-5">
            {me.team && (
              <Panel title="Teslim durumu" link={[`${base}/takimlar/${me.team.id}/oyun`, "Oyun sayfası"]}>
                {me.theme && (
                  <p className="mb-3">
                    Tema: <strong>{me.theme.title}</strong>
                  </p>
                )}
                <p className="font-display text-xl font-semibold">{me.team.game?.title ?? "Oyun kaydı açılmadı"}</p>
                <p className="mt-1 mb-3">
                  {me.team.game ? (
                    me.team.game.final ? (
                      <Badge tone="ok">Sürüm jüriye hazır</Badge>
                    ) : me.team.game.versions ? (
                      <Badge tone="info">{me.team.game.versions} sürüm teslim edildi</Badge>
                    ) : (
                      <Badge tone="warn">Sürüm teslim edilmedi</Badge>
                    )
                  ) : null}
                </p>
                {me.team.deadline && (
                  <p className="text-sm text-muted">Son teslim: {formatDateTime(me.team.deadline)}</p>
                )}
              </Panel>
            )}
            <Panel title="Takımım" link={me.team ? [`${base}/takimlar/${me.team.id}`, "Aç"] : undefined}>
              {me.team ? (
                <>
                  <p className="font-semibold mb-1">{me.team.name}</p>
                  <ul>
                    {me.team.members.map((m) => (
                      <li key={m.id} className="py-1.5">
                        {m.name}{" "}
                        <span className="text-sm text-muted">
                          {m.duty || CATEGORY_LABELS[m.category].toLocaleLowerCase("tr")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-muted">Takımlar eğitim kampından sonra açıklanacak.</p>
              )}
            </Panel>
            <Panel title="Devam durumu" link={[`${base}/yoklama`, "Ayrıntı"]}>
              <p className="font-display text-[1.75rem] font-semibold leading-none">
                {me.ratio === null ? "Henüz yok" : `%${Math.round(me.ratio)}`}
              </p>
              <p className="my-2 text-sm text-muted">Belge için en az %{me.threshold}</p>
              <Meter value={me.ratio ?? 0} tone={me.ratio !== null && me.ratio < me.threshold ? "danger" : undefined} />
            </Panel>
          </div>
        </div>
      )}

      {org && event && (
        <>
          <Stats
            items={[
              {
                label: "Başvuru",
                value: String(org.counts.applications),
                note: org.counts.undecided ? `${org.counts.undecided} karar bekliyor` : "Hepsi sonuçlandı",
              },
              {
                label: "Katılımcı",
                value: `${org.counts.confirmed}/${event.programmerQuota + event.designerQuota}`,
                note: org.counts.invited ? `${org.counts.invited} davet yanıt bekliyor` : "Onaylanan / kontenjan",
              },
              {
                label: "Ortalama devam",
                value: org.attendance === null ? "—" : `%${Math.round(org.attendance)}`,
                note: org.attendance === null ? "Eğitim başlamadı" : "Biten eğitimlerde",
              },
              {
                label: "Oyun kaydı",
                value: `${org.counts.games}/${org.counts.teams}`,
                note: org.counts.teams ? "Takımlar arasında" : "Takımlar kurulmadı",
              },
            ]}
          />
          <div className="-mb-5 lg:columns-2 gap-5 [&>*]:mb-5 [&>*]:break-inside-avoid">
            <Panel title="Sizi bekleyenler">
              <Todo items={org.todo} empty="Bekleyen iş yok." />
            </Panel>
            <Panel title="Günlük başvuru" link={[`${base}/basvurular`, "Başvurular"]}>
              {org.counts.applications ? (
                <ColumnChart
                  label="Günlere göre başvuru sayısı"
                  unit="başvuru"
                  data={org.daily.map((d) => ({ label: day(d.day), value: d.n }))}
                />
              ) : (
                <p className="text-muted">Henüz başvuru yok.</p>
              )}
            </Panel>
            {org.departments.length > 0 && (
              <Panel title="Bölümlere göre başvuru">
                <BarList data={org.departments.map((d) => ({ label: d.name, value: d.n }))} />
              </Panel>
            )}
            {plan && (
              <Panel title="Ekip görevleri" link={[`${base}/organizasyon?bolum=gorev`, "Hepsi"]}>
                {plan.tasks.length === 0 ? (
                  <p className="text-muted">Görev eklenmedi.</p>
                ) : (
                  <ul>
                    {plan.tasks.slice(0, 5).map((t) => (
                      <li
                        key={t.id}
                        className="border-t border-line first:border-0 py-2.5 flex items-center justify-between gap-3"
                      >
                        <span>
                          {t.title}
                          <span className="block text-sm text-muted">
                            {plan.organizers.find((o) => o.id === t.assigneeId)?.name ?? "Atanmadı"}
                            {t.dueAt && `, ${day(t.dueAt.toISOString().slice(0, 10))}`}
                          </span>
                        </span>
                        <Badge tone={t.status === "done" ? "ok" : t.status === "doing" ? "info" : "quiet"}>
                          {t.status === "done" ? "Bitti" : t.status === "doing" ? "Yapılıyor" : "Yapılacak"}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}
            {plan && plan.summary.totalExpense > 0 && (
              <Panel title="Bütçe" link={[`${base}/organizasyon`, "Ayrıntı"]}>
                <p className="flex flex-wrap gap-x-8 gap-y-2 mb-5">
                  {(
                    [
                      ["Gelir", plan.summary.totalIncome],
                      ["Gider", plan.summary.totalExpense],
                    ] as const
                  ).map(([k, v]) => (
                    <span key={k}>
                      <span className="block text-sm text-muted">{k}</span>
                      <span className="font-display text-xl font-semibold tabular-nums">{formatMoney(v)}</span>
                    </span>
                  ))}
                </p>
                <BarList
                  data={plan.summary.byCategory
                    .slice(0, 4)
                    .map((c) => ({ label: c.category, value: c.amount, note: formatMoney(c.amount) }))}
                />
              </Panel>
            )}
            <Panel title="Son bildirimler" link={["/panel/bildirimler", "Hepsi"]}>
              <Notices rows={notices.rows} />
            </Panel>
          </div>
        </>
      )}

      {jury && event && (
        <Panel title={`Değerlendirme: ${jury.done}/${jury.games.length}`} link={[`${base}/juri`, "Jüri sayfası"]}>
          {jury.games.length === 0 ? (
            <p className="text-muted">Oyunlar, teslim süresi bitince burada listelenir.</p>
          ) : (
            <>
              <Meter value={jury.done} max={jury.games.length} />
              <ul className="mt-3">
                {jury.games.map((g) => (
                  <li key={g.id} className="border-t border-line py-2.5 flex items-center justify-between gap-3">
                    <span>
                      <strong>{g.title}</strong> <span className="text-muted">{g.team}</span>
                    </span>
                    {g.state?.submittedAt ? (
                      <Badge tone="ok">Onayladınız</Badge>
                    ) : (
                      <Link className="btn btn-plain" href={`${base}/juri/${g.id}`}>
                        {g.state ? "Taslağa dön" : "Değerlendir"}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      )}
      {teach && event && (
        <div className="grid gap-5 lg:grid-cols-2 items-start">
          <Panel title="Eğitimlerim" link={[`${base}/egitimler`, "Bütün program"]}>
            {teach.next.length === 0 ? (
              <p className="text-muted">Yaklaşan eğitiminiz yok.</p>
            ) : (
              <ul>
                {teach.next.map((t) => (
                  <li key={t.id} className="border-t border-line first:border-0 py-2.5">
                    <Link className="font-semibold hover:underline" href={`${base}/egitimler/${t.id}`}>
                      {t.title}
                    </Link>
                    <span className="block text-sm text-muted">
                      {t.starts_at}, {t.location}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Sizi bekleyenler">
            <Todo items={teach.todo} empty="Bekleyen iş yok." />
          </Panel>
        </div>
      )}
      {event && (games.length > 0 || shots.length > 0) && (
        <div className={`grid gap-5 ${games.length && shots.length ? "lg:grid-cols-2" : ""}`}>
          {games.length > 0 && (
            <Panel title="Takımların oyunları" link={[`/oyunlar?etkinlik=${event.slug}`, "Galeri"]}>
              <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {games.map((g) => (
                  <li key={g.id}>
                    <Link href={`/oyun/${g.slug}`} className="block">
                      {g.cover_id && (
                        <FileImage id={g.cover_id} small alt="" className="w-full aspect-square object-cover rounded" />
                      )}
                      <span className="block mt-1.5 text-sm font-semibold truncate">{g.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {shots.length > 0 && (
            <Panel title="Son paylaşımlar" link={[`${base}/medya`, "Hepsi"]}>
              <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {shots
                  .filter((s) => s.kind === "image")
                  .map((s) => (
                    <li key={s.id}>
                      <Link href={`${base}/medya/${s.id}`} className="block">
                        <FileImage
                          id={s.file_id}
                          small
                          alt={s.caption}
                          className="w-full aspect-square object-cover rounded"
                        />
                        <span className="block mt-1.5 text-sm text-muted truncate">{s.author}</span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
      {!org && !me && event && (
        <Panel title="Son bildirimler" link={["/panel/bildirimler", "Hepsi"]}>
          <Notices rows={notices.rows} />
        </Panel>
      )}
    </div>
  );
}
const Notices = ({
  rows,
}: {
  rows: { id: string; title: string; href: string; readAt: Date | null; createdAt: Date }[];
}) =>
  rows.length === 0 ? (
    <p className="text-muted">Bildiriminiz yok.</p>
  ) : (
    <ul>
      {rows.map((n) => (
        <li key={n.id} className="border-t border-line first:border-0 py-2.5 flex gap-3">
          <span aria-hidden="true" className={`mt-2 size-1.5 shrink-0 ${n.readAt ? "bg-line" : "bg-brand"}`} />
          <span>
            <Link className={n.readAt ? "hover:underline" : "font-semibold hover:underline"} href={n.href}>
              {n.title}
            </Link>
            <span className="block text-sm text-muted">{formatDateTime(n.createdAt)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
