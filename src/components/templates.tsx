import { saveTemplateAction } from "@/app/panel/actions";
import { ActionForm, Field, Submit } from "./form";

export function TemplateList({
  items,
  eventId,
}: {
  items: { key: string; label: string; vars: string[]; subject: string; body: string }[];
  eventId?: string;
}) {
  return items.map((t) => (
    <details key={t.key} className="sheet">
      <summary className="font-semibold">{t.label}</summary>
      <ActionForm action={saveTemplateAction} className="mt-4 grid gap-4">
        <input type="hidden" name="key" value={t.key} />
        <input type="hidden" name="eventId" value={eventId ?? ""} />
        <Field label="Konu" name="subject" defaultValue={t.subject} />
        <Field
          label="Metin"
          name="body"
          rows={9}
          defaultValue={t.body}
          hint={`Kullanılabilir alanlar: ${t.vars.map((v) => `{{${v}}}`).join(", ")}`}
        />
        <div>
          <Submit>Şablonu kaydet</Submit>
        </div>
      </ActionForm>
    </details>
  ));
}
