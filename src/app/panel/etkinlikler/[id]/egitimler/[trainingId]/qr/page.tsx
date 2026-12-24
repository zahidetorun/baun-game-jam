import QRCode from "qrcode";
import { ActionForm, Submit } from "@/components/form";
import { Refresh } from "@/components/refresh";
import { Page } from "@/components/ui";
import { formatTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { attendanceSheet, currentQr } from "@/server/modules/attendance";
import { closeQrAction, openQrAction } from "../../../actions";

export const metadata = { title: "QR yoklama" };

export default async function QrPage({ params }: { params: Promise<{ id: string; trainingId: string }> }) {
  const actor = await requireActor(),
    { id, trainingId } = await params;
  const { training, rows } = await orNotFound(attendanceSheet(actor, trainingId));
  const qr = await orNotFound(currentQr(actor, trainingId));
  const hidden = (
    <>
      <input type="hidden" name="eventId" value={id} />
      <input type="hidden" name="id" value={trainingId} />
    </>
  );
  const image = qr && (await QRCode.toDataURL(qr.url, { margin: 2, width: 720, errorCorrectionLevel: "M" }));
  return (
    <Page
      title={training.title}
      back={{ href: `/panel/etkinlikler/${id}/egitimler/${trainingId}/yoklama`, label: "Yoklama listesine dön" }}
    >
      <section className="sheet text-center grid gap-4 justify-items-center">
        {qr ? (
          <>
            <Refresh ms={Math.min(qr.nextIn + 300, 5000)} />
            <h2 className="text-2xl">Telefonunuzla okutun</h2>
            <img src={image!} alt="Yoklama QR kodu" className="w-full max-w-md rounded-xl bg-white" />
            <p className="text-lg">
              {rows.filter((r) => r.status === "present" || r.status === "late").length}/{rows.length} kişi katıldı
            </p>
            <p className="text-muted">
              Kod 20 saniyede bir değişir, yoklama {formatTime(qr.expiresAt)} saatinde kapanır.
            </p>
            <ActionForm action={closeQrAction}>
              {hidden}
              <Submit className="btn btn-danger">Yoklamayı kapat</Submit>
            </ActionForm>
          </>
        ) : (
          <>
            <h2>QR yoklama kapalı</h2>
            <ActionForm action={openQrAction}>
              {hidden}
              <Submit>Yeniden aç</Submit>
            </ActionForm>
          </>
        )}
      </section>
    </Page>
  );
}
