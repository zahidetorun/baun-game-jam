import { ConfirmForm, Field } from "@/components/form";
import { TrainingForm } from "@/components/training-form";
import { Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getTraining, teachingPool } from "@/server/modules/trainings";
import { cancelTrainingAction } from "../../../actions";

export const metadata = { title: "Eğitimi düzenle" };
export default async function EditTrainingPage({ params }: { params: Promise<{ id: string; trainingId: string }> }) {
  const actor = await requireActor(),
    { id, trainingId } = await params;
  const pool = await orNotFound(teachingPool(actor, id)),
    { training, staff } = await orNotFound(getTraining(actor, trainingId));
  return (
    <Page
      title="Eğitimi düzenle"
      back={{ href: `/panel/etkinlikler/${id}/egitimler/${trainingId}`, label: "Eğitime dön" }}
      aside={
        !training.cancelledAt && (
          <ConfirmForm
            danger
            action={cancelTrainingAction}
            trigger="Eğitimi iptal et"
            title="Eğitimi iptal et"
            text="Katılımcılara ve eğitmenlere e-posta gönderilir. Bu işlem geri alınamaz."
            confirm="Eğitimi iptal et"
          >
            <input type="hidden" name="id" value={trainingId} />
            <Field className="mb-4" label="İptal nedeni" name="reason" />
          </ConfirmForm>
        )
      }
    >
      <p className="text-muted">Saat veya yer değişirse katılımcılara ve eğitmenlere e-posta gider.</p>
      <TrainingForm eventId={id} training={training} pool={pool} selected={staff.map((s) => `${s.role}:${s.userId}`)} />
    </Page>
  );
}
