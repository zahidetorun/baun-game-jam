import { ActionForm, Submit } from "@/components/form";
import { Badge, Empty, Page, pageNumber, Pager } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listMail } from "@/server/modules/mail";
import { retryMailAction } from "../actions";

export const metadata = { title: "E-postalar" };
const STATUS = { pending: "Sırada", sending: "Gönderiliyor", sent: "Gönderildi", failed: "Gönderilemedi" };

export default async function MailPage({ searchParams }: { searchParams: Promise<{ sayfa?: string }> }) {
  const page = pageNumber((await searchParams).sayfa);
  const { rows, total, pageSize } = await orNotFound(listMail(await requireActor(), page));
  return (
    <Page title="E-postalar">
      {rows.length === 0 ? (
        <Empty>Henüz e-posta gönderilmedi.</Empty>
      ) : (
        <ul className="sheet">
          {rows.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-line first:border-0 py-3"
            >
              <div className="min-w-0">
                <p className="font-semibold flex flex-wrap gap-x-3 gap-y-1">
                  {m.subject}
                  <Badge tone={({ pending: "info", sending: "info", sent: "ok", failed: "danger" } as const)[m.status]}>
                    {STATUS[m.status]}
                  </Badge>
                </p>
                <p className="break-all">{m.recipient}</p>
                <p className="text-sm text-muted">
                  {m.attempts} deneme, {formatDateTime(m.createdAt)}
                </p>
                {m.lastError && <p className="text-sm text-danger">{m.lastError}</p>}
              </div>
              {(m.status === "failed" || m.lastError) && (
                <ActionForm action={retryMailAction}>
                  <input type="hidden" name="id" value={m.id} />
                  <Submit className="btn btn-plain">Yeniden gönder</Submit>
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
