import { TrainingForm } from "@/components/training-form";
import { Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { teachingPool } from "@/server/modules/trainings";

export const metadata = { title: "Eğitim ekle" };
export default async function NewTrainingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    pool = await orNotFound(teachingPool(await requireActor(), id));
  return (
    <Page title="Eğitim ekle" back={{ href: `/panel/etkinlikler/${id}/egitimler`, label: "Programa dön" }}>
      <TrainingForm eventId={id} pool={pool} />
    </Page>
  );
}
