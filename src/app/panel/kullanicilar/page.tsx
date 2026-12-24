import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { Badge, Empty, Page, pageNumber, Pager } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/roles";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listUsers } from "@/server/modules/users";
import { createUserAction, setActiveAction, setAdminAction } from "../actions";

export const metadata = { title: "Kullanıcılar" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; sayfa?: string }> }) {
  const actor = await requireActor();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "",
    page = pageNumber(params.sayfa);
  const { rows, total, pageSize } = await orNotFound(listUsers(actor, { q, page }));
  return (
    <Page title="Kullanıcılar">
      <details className="sheet">
        <summary className="font-semibold">Yeni hesap aç</summary>
        <ActionForm action={createUserAction} className="mt-4" resetOnSuccess>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Ad soyad" name="name" />
            <Field
              label="E-posta"
              name="email"
              type="email"
              hint="Kişi parolasını bu adrese gelen bağlantıyla belirler."
            />
          </div>
          <div className="mt-4">
            <Submit>Hesap aç</Submit>
          </div>
        </ActionForm>
      </details>
      <form role="search" className="flex gap-3">
        <input
          className="input max-w-sm"
          type="search"
          name="q"
          defaultValue={q}
          aria-label="Ad veya e-posta ara"
          placeholder="Ad veya e-posta"
        />
        <button className="btn btn-plain">Ara</button>
      </form>
      {rows.length === 0 ? (
        <Empty>Aramanızla eşleşen hesap yok.</Empty>
      ) : (
        <ul className="sheet">
          {rows.map((u) => {
            const admin = u.roles.some((r) => r.role === "admin");
            return (
              <li
                key={u.id}
                className="flex flex-wrap items-start justify-between gap-3 border-t border-line first:border-0 py-4"
              >
                <div className="min-w-0">
                  <p className="font-semibold flex flex-wrap gap-x-3 gap-y-1">
                    {u.name}
                    {!u.isActive ? (
                      <Badge tone="danger">Kapalı</Badge>
                    ) : (
                      !u.activated && <Badge tone="warn">Etkinleştirme bekliyor</Badge>
                    )}
                  </p>
                  <p className="text-muted break-all">{u.email}</p>
                  {u.roles.map((r, i) => (
                    <p key={i} className="text-sm">
                      {ROLE_LABELS[r.role]}
                      {r.eventName ? `: ${r.eventName}` : ""}
                    </p>
                  ))}
                </div>
                {u.id === actor.id ? (
                  <strong>Siz</strong>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <ConfirmForm
                      action={setAdminAction}
                      trigger={admin ? "Yöneticiliği kaldır" : "Yönetici yap"}
                      title={admin ? "Yöneticiliği kaldır" : "Yönetici yap"}
                      text={
                        admin
                          ? `${u.name} artık sistem genelinde işlem yapamayacak.`
                          : `${u.name} bütün etkinliklere ve hesaplara erişebilecek.`
                      }
                      confirm={admin ? "Yöneticiliği kaldır" : "Yönetici yap"}
                    >
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="admin" value={admin ? "0" : "1"} />
                    </ConfirmForm>
                    <ConfirmForm
                      danger={u.isActive}
                      action={setActiveAction}
                      trigger={u.isActive ? "Hesabı kapat" : "Hesabı aç"}
                      title={u.isActive ? "Hesabı kapat" : "Hesabı aç"}
                      text={
                        u.isActive
                          ? `${u.name} bütün cihazlarda oturumdan çıkarılır ve yeniden giriş yapamaz.`
                          : `${u.name} yeniden giriş yapabilir.`
                      }
                      confirm={u.isActive ? "Hesabı kapat" : "Hesabı aç"}
                    >
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="active" value={u.isActive ? "0" : "1"} />
                    </ConfirmForm>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} pageSize={pageSize} query={q ? { q } : {}} />
    </Page>
  );
}
