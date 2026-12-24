import { ActionForm, Check, Field, Submit } from "@/components/form";
import { saveTrainingAction } from "@/app/panel/etkinlikler/[id]/actions";
import { toLocalInput } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/roles";
import type { Training } from "@/server/modules/trainings";

export function TrainingForm({
  eventId,
  training,
  pool,
  selected = [],
}: {
  eventId: string;
  training?: Training;
  pool: { userId: string; name: string; role: string }[];
  selected?: string[];
}) {
  return (
    <ActionForm action={saveTrainingAction} className="sheet max-w-3xl">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="id" value={training?.id ?? ""} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field className="md:col-span-2" label="Eğitimin adı" name="title" defaultValue={training?.title} />
        <Field
          label="Başlangıç"
          name="startsAt"
          type="datetime-local"
          defaultValue={training && toLocalInput(training.startsAt)}
        />
        <Field
          label="Bitiş"
          name="endsAt"
          type="datetime-local"
          defaultValue={training && toLocalInput(training.endsAt)}
        />
        <Field className="md:col-span-2" label="Konum" name="location" defaultValue={training?.location} />
        <Field
          className="md:col-span-2"
          label="Açıklama (isteğe bağlı)"
          name="description"
          rows={4}
          defaultValue={training?.description}
        />
      </div>
      <fieldset className="mt-5">
        <legend className="font-semibold">Eğitmenler ve yardımcılar</legend>
        {pool.length === 0 ? (
          <p className="text-muted">Önce Etkinlik sayfasındaki ekip bölümünden eğitmen ekleyin.</p>
        ) : (
          <div className="grid sm:grid-cols-2">
            {pool.map((p) => (
              <Check
                key={`${p.role}:${p.userId}`}
                name="staff"
                value={`${p.role}:${p.userId}`}
                defaultChecked={selected.includes(`${p.role}:${p.userId}`)}
                label={`${p.name}, ${ROLE_LABELS[p.role as "instructor"].toLocaleLowerCase("tr")}`}
              />
            ))}
          </div>
        )}
      </fieldset>
      <Check
        name="countsAttendance"
        defaultChecked={training?.countsAttendance ?? true}
        label="Devam oranına sayılsın"
      />
      <div className="mt-3">
        <Submit>{training ? "Eğitimi kaydet" : "Eğitimi ekle"}</Submit>
      </div>
    </ActionForm>
  );
}
