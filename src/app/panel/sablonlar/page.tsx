import { TemplateList } from "@/components/templates";
import { Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listTemplates } from "@/server/modules/templates";

export const metadata = { title: "E-posta şablonları" };
export default async function Templates() {
  return (
    <Page title="E-posta şablonları">
      <p className="text-muted">Etkinliğe özel şablon tanımlanmadıysa bunlar kullanılır.</p>
      <TemplateList items={await orNotFound(listTemplates(await requireActor(), null))} />
    </Page>
  );
}
