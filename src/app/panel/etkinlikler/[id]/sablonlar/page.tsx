import { TemplateList } from "@/components/templates";
import { Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listTemplates } from "@/server/modules/templates";

export const metadata = { title: "E-posta şablonları" };
export default async function Templates({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    items = await orNotFound(listTemplates(await requireActor(), id));
  return (
    <Page
      title="Etkinliğin e-posta şablonları"
      back={{ href: `/panel/etkinlikler/${id}/kurallar`, label: "Kurallara dön" }}
    >
      <p className="text-muted">Burada kaydettiğiniz şablon yalnızca bu etkinlikte kullanılır.</p>
      <TemplateList items={items.filter((t) => t.key !== "activation" && t.key !== "password_reset")} eventId={id} />
    </Page>
  );
}
