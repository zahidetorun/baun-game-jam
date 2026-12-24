import { notFound } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { listManagedEvents } from "@/server/modules/events";
import { createEventAction } from "../../actions";

export const metadata = { title: "Yeni etkinlik" };

export default async function NewEventPage() {
  const actor = await requireActor();
  if (!can(actor, "event.create")) notFound();
  const events = await listManagedEvents(actor);
  return (
    <Page title="Yeni etkinlik">
      <ActionForm action={createEventAction} className="sheet max-w-xl">
        <div className="grid gap-4">
          <Field label="Etkinlik adı" name="name" />
          <Field
            label="Sayfa adresi"
            name="slug"
            placeholder="bahar-game-jam"
            hint="Sayfa /etkinlik/ ile başlayan bu adreste açılır. Küçük harf, rakam ve tire."
          />
          <Field label="Yıl" name="year" type="number" defaultValue={new Date().getFullYear()} />
          <Field
            label="Ayarları kopyala"
            name="copyFromId"
            hint="Metinler, SSS, kontenjanlar, kurallar, kriterler, ödüller, şablonlar, görev tarifeleri ve tema kopyalanır. Tarihler, ekip, kişiye özel ücretler ve görseller kopyalanmaz."
            options={{
              "": "Kopyalama, boş başla",
              ...Object.fromEntries(events.map((e) => [e.id, `${e.name} ${e.year}`])),
            }}
          />
          <Submit>Taslak oluştur</Submit>
        </div>
      </ActionForm>
    </Page>
  );
}
