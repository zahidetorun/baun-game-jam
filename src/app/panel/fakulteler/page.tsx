import { ActionForm, Field, Submit } from "@/components/form";
import { Empty, Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listCatalog } from "@/server/modules/catalog";
import { addDepartmentAction, addFacultyAction, setDepartmentAction } from "../actions";

export const metadata = { title: "Fakülteler" };

export default async function CatalogPage() {
  const list = await orNotFound(listCatalog(await requireActor()));
  return (
    <Page title="Fakülteler ve bölümler">
      <div className="grid gap-4 md:grid-cols-2">
        <ActionForm action={addFacultyAction} className="sheet" resetOnSuccess>
          <div className="grid gap-4">
            <Field label="Yeni fakülte veya yüksekokul" name="name" />
            <div>
              <Submit>Birim ekle</Submit>
            </div>
          </div>
        </ActionForm>
        {list.length > 0 && (
          <ActionForm action={addDepartmentAction} className="sheet" resetOnSuccess>
            <div className="grid gap-4">
              <Field label="Birim" name="facultyId" options={Object.fromEntries(list.map((f) => [f.id, f.name]))} />
              <Field label="Yeni bölüm" name="name" />
              <div>
                <Submit>Bölüm ekle</Submit>
              </div>
            </div>
          </ActionForm>
        )}
      </div>
      {list.length === 0 && <Empty>Başvuru formunun açılabilmesi için önce bir birim ve bölüm ekleyin.</Empty>}
      {list.map((f) => (
        <section key={f.id} className="sheet">
          <h2 className="mb-2">{f.name}</h2>
          {f.departments.length === 0 && <p className="text-muted">Bölüm eklenmedi.</p>}
          <ul>
            {f.departments.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-2">
                <span>
                  {d.name}
                  {!d.isActive && " (başvuruya kapalı)"}
                </span>
                <ActionForm action={setDepartmentAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="active" value={d.isActive ? "0" : "1"} />
                  <Submit className="btn btn-plain">{d.isActive ? "Kapat" : "Aç"}</Submit>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}
