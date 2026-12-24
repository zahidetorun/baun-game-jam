import Link from "next/link";
import { Countdown } from "@/components/countdown";
import { ActionForm, Field, Submit } from "@/components/form";
import { SupportList } from "@/components/support";
import { Badge, DataTable, Page } from "@/components/ui";
import { formatDateTime, toLocalInput } from "@/lib/dates";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { getManagedEvent } from "@/server/modules/events";
import { deadlineFor, listExtensions, themeStatus } from "@/server/modules/jam";
import { myTeamId } from "@/server/modules/membership";
import { eventSupport, progress } from "@/server/modules/teams";
import { extendJamAction, setThemeAction } from "../jam-actions";

export const metadata = { title: "Yarışma" };
export default async function JamPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params,
    event = await orNotFound(getManagedEvent(actor, id));
  const [status, extensions, team] = await Promise.all([
    themeStatus(actor, id),
    listExtensions(actor, id),
    myTeamId(actor, id),
  ]);
  const manage = can(actor, "jam.manage", id),
    rows = can(actor, "jam.monitor", id) ? await progress(actor, id) : [],
    support = can(actor, "support.answer", id) ? await eventSupport(actor, id) : null;
  const now = new Date(),
    end = await deadlineFor(db(), id, team),
    upcoming = event.jamStart && event.jamStart > now;
  const target = upcoming
    ? { label: "Yarışmanın başlamasına", at: event.jamStart! }
    : end && end > now
      ? { label: "Teslimin kapanmasına", at: end }
      : null;
  const hidden = <input type="hidden" name="eventId" value={id} />;
  return (
    <Page
      title="Game Jam"
      aside={
        team && (
          <Link className="btn btn-primary" href={`/panel/etkinlikler/${id}/takimlar/${team}/oyun`}>
            Oyun ve teslim
          </Link>
        )
      }
    >
      <section className="sheet grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="mb-2">Yarışma teması</h2>
          {status.theme ? (
            <>
              <p className="text-3xl font-semibold">{status.theme.title}</p>
              <p className="mt-2 whitespace-pre-line">{status.theme.description}</p>
            </>
          ) : (
            <p>
              {status.revealAt
                ? `Tema ${formatDateTime(status.revealAt)} tarihinde açıklanacak.`
                : "Temanın açıklanma zamanı henüz belli değil."}
            </p>
          )}
        </div>
        {target ? (
          <Countdown label={target.label} at={target.at.toISOString()} now={now.toISOString()} />
        ) : (
          <p>
            {event.jamEnd ? `Yarışma ${formatDateTime(event.jamEnd)} tarihinde bitti.` : "Yarışma tarihi girilmedi."}
          </p>
        )}
      </section>
      {event.rules && (
        <section className="sheet">
          <h2 className="mb-2">Kurallar</h2>
          <ul className="list-disc pl-5 grid gap-1">
            {event.rules
              .split("\n")
              .filter(Boolean)
              .map((r, i) => (
                <li key={i}>{r}</li>
              ))}
          </ul>
        </section>
      )}
      {extensions.length > 0 && (
        <section className="sheet">
          <h2 className="mb-2">Süre uzatmaları</h2>
          <ul>
            {extensions.map((x) => (
              <li key={x.id} className="border-t border-line py-2">
                {x.minutes} dakika, {x.team ?? "bütün takımlar"}: {x.reason}{" "}
                <span className="text-sm text-muted">
                  ({x.actor}, {formatDateTime(x.createdAt)})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {manage && !status.theme && (
        <ActionForm action={setThemeAction} className="sheet">
          {hidden}
          <h2 className="mb-1">Temayı zamanla</h2>
          <p className="mb-4 text-muted">
            Bu saate kadar temayı yalnızca organizatörler görür. Açıklandıktan sonra değiştirilemez.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Tema" name="title" defaultValue={status.draft?.title} />
            <Field
              label="Açıklanma zamanı"
              name="revealAt"
              type="datetime-local"
              defaultValue={toLocalInput(status.draft?.revealAt ?? event.jamStart)}
            />
            <Field
              className="md:col-span-2"
              label="Açıklama (isteğe bağlı)"
              name="description"
              rows={2}
              defaultValue={status.draft?.description}
            />
          </div>
          <div className="mt-4">
            <Submit>Temayı zamanla</Submit>
          </div>
        </ActionForm>
      )}
      {rows.length > 0 && (
        <>
          <h2>Takımların durumu</h2>
          <DataTable head={["Takım", "Görevler", "Günlük", "Oyun", "Destek"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link className="link" href={`/panel/etkinlikler/${id}/takimlar/${r.id}`}>
                    {r.name}
                  </Link>
                  <span className="block text-sm text-muted">{r.members} üye</span>
                </td>
                <td>
                  {r.done}/{r.tasks}
                </td>
                <td>
                  {r.logs}
                  {r.last_log && <span className="block text-sm text-muted">{r.last_log}</span>}
                </td>
                <td>
                  {r.game ? (
                    <>
                      {r.game}{" "}
                      <Badge tone={r.finalized ? "ok" : r.versions ? "info" : "warn"}>
                        {r.finalized ? "Kesinleşti" : r.versions ? `${r.versions} sürüm` : "Sürüm yok"}
                      </Badge>
                    </>
                  ) : (
                    <Badge tone="warn">Kayıt yok</Badge>
                  )}
                </td>
                <td>{r.open_support || ""}</td>
              </tr>
            ))}
          </DataTable>
        </>
      )}
      {manage && (
        <ActionForm action={extendJamAction} className="sheet" resetOnSuccess>
          {hidden}
          <h2 className="mb-4">Süre uzat</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              label="Kime"
              name="teamId"
              options={{ "": "Bütün takımlar", ...Object.fromEntries(rows.map((r) => [r.id, r.name])) }}
            />
            <Field label="Dakika" name="minutes" type="number" min={1} />
            <Field className="md:col-span-2" label="Gerekçe" name="reason" hint="Takımlara e-postayla gönderilir." />
          </div>
          <div className="mt-4">
            <Submit>Süreyi uzat</Submit>
          </div>
        </ActionForm>
      )}
      {support && (
        <section className="sheet">
          <h2 className="mb-2">Destek talepleri</h2>
          {support.length === 0 ? (
            <p className="text-muted">Açık talep yok.</p>
          ) : (
            <SupportList items={support} canClaim showTeam />
          )}
        </section>
      )}
    </Page>
  );
}
