import { ActionForm, Check, ConfirmForm, Field, Submit } from "@/components/form";
import { Countdown } from "@/components/countdown";
import { FileImage, GameView } from "@/components/game";
import { ShotUploads } from "@/components/shots";
import { GameUpload, ImageUpload, VideoUpload } from "@/components/upload";
import { Badge, Empty, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { teamGame } from "@/server/modules/games";
import { teamFeedback } from "@/server/modules/jury";
import { finalizeVersionAction, removeShotAction, saveGameAction, submitVersionAction } from "../../../jam-actions";

export const metadata = { title: "Oyun teslimi" };
const PLAY = {
  none: null,
  pending: ["info", "Tarayıcı sürümü hazırlanıyor"],
  ready: ["ok", "Tarayıcıda oynanır"],
  failed: ["danger", "Tarayıcı sürümü açılamadı"],
} as const;

export default async function GamePage({ params }: { params: Promise<{ id: string; teamId: string }> }) {
  const actor = await requireActor(),
    { id, teamId } = await params;
  const { team, member, deadline, started, open, details: d } = await orNotFound(teamGame(actor, teamId)),
    g = d?.game;
  const feedback = member ? await teamFeedback(teamId) : [],
    edit = member && open;
  const hidden = <input type="hidden" name="teamId" value={teamId} />;
  return (
    <Page
      title={g?.title ?? `${team.name}: oyun`}
      back={{ href: `/panel/etkinlikler/${id}/takimlar/${teamId}`, label: "Takıma dön" }}
    >
      <section className="sheet">
        {!started ? (
          <p>Oyun teslimi, yarışma başlayınca açılır.</p>
        ) : open && deadline ? (
          <Countdown label="Teslimin kapanmasına" at={deadline.toISOString()} now={new Date().toISOString()} />
        ) : (
          <p className="font-semibold">
            Teslim süresi {deadline && formatDateTime(deadline)} tarihinde doldu. Oyun bilgileri ve sürümler artık
            değişmez.
          </p>
        )}
      </section>
      {feedback.length > 0 && (
        <section className="sheet">
          <h2 className="mb-2">Jüri geri bildirimleri</h2>
          <ul>
            {feedback.map((f, i) => (
              <li key={i} className="border-t border-line py-3 whitespace-pre-line">
                {f}
              </li>
            ))}
          </ul>
        </section>
      )}
      {edit && (
        <ActionForm action={saveGameAction} className="sheet">
          {hidden}
          <h2 className="mb-4">Oyun bilgileri</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Oyunun adı" name="title" defaultValue={g?.title} />
            <Field label="Tür" name="genre" defaultValue={g?.genre} placeholder="Bulmaca, platform" />
            <Field label="Oyun motoru" name="engine" defaultValue={g?.engine} placeholder="Unity 6" />
            <Field
              label="Teknolojiler (isteğe bağlı)"
              name="technologies"
              defaultValue={g?.technologies}
              placeholder="C#, Blender"
            />
            <Field
              className="md:col-span-2"
              label="Açıklama"
              name="description"
              rows={4}
              defaultValue={g?.description}
            />
            <Field
              className="md:col-span-2"
              label="Nasıl oynanır"
              name="instructions"
              rows={3}
              defaultValue={g?.instructions}
            />
            <Field
              label="Kaynak kodu (isteğe bağlı)"
              name="repoUrl"
              type="url"
              defaultValue={g?.repoUrl ?? ""}
              placeholder="https://github.com/…"
            />
            <Field
              label="YouTube videosu (isteğe bağlı)"
              name="videoUrl"
              type="url"
              defaultValue={g?.videoUrl ?? ""}
              placeholder="https://youtu.be/…"
            />
            <ImageUpload
              label="Kapak görseli"
              name="coverId"
              current={g?.coverId && <FileImage id={g.coverId} small alt="Şu anki kapak" className="w-48 rounded-lg" />}
            />
            <VideoUpload label="Video dosyası (YouTube yerine)" name="videoId" />
            <ShotUploads max={8 - (d?.shots.length ?? 0)} />
          </div>
          <div className="mt-5">
            <Submit>Oyun bilgilerini kaydet</Submit>
          </div>
        </ActionForm>
      )}
      {edit && d && d.shots.length > 0 && (
        <section className="sheet">
          <h2 className="mb-3">Ekran görüntüleri</h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {d.shots.map((s, i) => (
              <li key={s} className="grid gap-2">
                <FileImage
                  id={s}
                  small
                  alt={`Ekran görüntüsü ${i + 1}`}
                  className="w-full aspect-video object-cover rounded-lg"
                />
                <ConfirmForm
                  danger
                  action={removeShotAction}
                  trigger="Sil"
                  title="Görseli sil"
                  text="Ekran görüntüsü kalıcı olarak silinir."
                  confirm="Görseli sil"
                >
                  {hidden}
                  <input type="hidden" name="id" value={s} />
                </ConfirmForm>
              </li>
            ))}
          </ul>
        </section>
      )}
      {edit && d && !g!.finalVersionId && (
        <ActionForm action={submitVersionAction} className="sheet">
          {hidden}
          <h2 className="mb-4">Yeni sürüm teslim et</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <GameUpload label="Oyun dosyası" name="fileId" />
            <Field label="Veya indirme bağlantısı" name="downloadUrl" type="url" placeholder="https://" />
            <Field className="md:col-span-2" label="Sürüm notu (isteğe bağlı)" name="notes" rows={2} />
          </div>
          <Check name="playable" label="Bu bir HTML5 oyunu; tarayıcıda oynansın (ZIP'in kökünde index.html olmalı)" />
          <div className="mt-3">
            <Submit>Sürümü teslim et</Submit>
          </div>
        </ActionForm>
      )}
      {d && d.versions.length > 0 && (
        <section className="sheet">
          <h2 className="mb-2">Sürümler</h2>
          <p className="mb-3 text-muted">
            {g!.finalVersionId
              ? "Jüri, kesinleşen sürümü değerlendirir."
              : "Siz seçmezseniz süre bitince son sürüm jüriye gider."}
          </p>
          <ul>
            {d.versions.map((v) => {
              const play = PLAY[v.play];
              return (
                <li key={v.id} className="border-t border-line py-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      Sürüm {v.number} {v.id === g!.finalVersionId && <Badge tone="ok">Jüriye gidecek</Badge>}{" "}
                      {play && <Badge tone={play[0]}>{play[1]}</Badge>}
                    </p>
                    <p className="text-sm text-muted">
                      {v.author}, {formatDateTime(v.createdAt)}
                    </p>
                    {v.notes && <p>{v.notes}</p>}
                    {v.play === "failed" && <p className="text-danger text-sm">{v.playInfo}</p>}
                    {v.fileId && (
                      <a className="link" href={`/dosya/${v.fileId}`}>
                        Dosyayı indir
                      </a>
                    )}
                    {v.downloadUrl && (
                      <a className="link break-all" href={v.downloadUrl} target="_blank" rel="noopener noreferrer">
                        {v.downloadUrl}
                      </a>
                    )}
                  </div>
                  {edit &&
                    (v.id === g!.finalVersionId ? (
                      <ActionForm action={finalizeVersionAction}>
                        {hidden}
                        <input type="hidden" name="id" value="" />
                        <Submit className="btn btn-plain">Kesinleştirmeyi geri al</Submit>
                      </ActionForm>
                    ) : (
                      !g!.finalVersionId && (
                        <ActionForm action={finalizeVersionAction}>
                          {hidden}
                          <input type="hidden" name="id" value={v.id} />
                          <Submit className="btn btn-plain">Jüriye bunu gönder</Submit>
                        </ActionForm>
                      )
                    ))}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {d ? (
        <>
          <h2 className="text-xl mt-2">Sayfanın görünümü</h2>
          <GameView d={{ ...d, final: d.final ?? d.versions[0] }} />
        </>
      ) : (
        !edit && <Empty>Takım henüz oyun kaydı açmadı.</Empty>
      )}
    </Page>
  );
}
