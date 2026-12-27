import Link from "next/link";
import { ActionForm, Submit } from "@/components/form";
import { Empty, Page, pageNumber, Pager } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireActor } from "@/server/auth/session";
import { listNotifications } from "@/server/modules/notifications";
import { readNotificationsAction } from "../actions";

export const metadata = { title: "Bildirimler" };
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ sayfa?: string }> }) {
  const page = pageNumber((await searchParams).sayfa),
    { rows, total, pageSize } = await listNotifications(await requireActor(), page);
  return (
    <Page
      title="Bildirimler"
      aside={
        rows.some((r) => !r.readAt) && (
          <ActionForm action={readNotificationsAction}>
            <Submit className="btn btn-plain">Hepsini okundu işaretle</Submit>
          </ActionForm>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty>Bildiriminiz yok.</Empty>
      ) : (
        <ul className="sheet py-2!">
          {rows.map((n) => (
            <li key={n.id} className="flex flex-wrap justify-between gap-3 border-t border-line first:border-0 py-3">
              <div className="min-w-0 flex gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-2 size-2 rounded-full shrink-0 ${n.readAt ? "bg-line" : "bg-brand"}`}
                />
                <div>
                  <Link className={n.readAt ? "hover:underline" : "font-semibold hover:underline"} href={n.href}>
                    {n.title}
                    {!n.readAt && <span className="sr-only"> (okunmadı)</span>}
                  </Link>
                  <p className="text-muted">{n.body}</p>
                  <p className="text-sm text-muted">{formatDateTime(n.createdAt)}</p>
                </div>
              </div>
              {!n.readAt && (
                <ActionForm action={readNotificationsAction}>
                  <input type="hidden" name="id" value={n.id} />
                  <Submit className="link min-h-11">Okundu</Submit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={total} pageSize={pageSize} />
    </Page>
  );
}
