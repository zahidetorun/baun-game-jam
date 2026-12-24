import { notFound } from "next/navigation";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { FileImage } from "@/components/game";
import { Badge, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getPost } from "@/server/modules/media";
import {
  commentAction,
  deletePostAction,
  likeAction,
  moderateAction,
  removeTagAction,
  reportMediaAction,
} from "../../community-actions";

export const metadata = { title: "Paylaşım" };
export default async function PostPage({ params }: { params: Promise<{ id: string; postId: string }> }) {
  const actor = await requireActor(),
    { id, postId } = await params,
    { post: p, comments, reports, mod, own } = await orNotFound(getPost(actor, postId));
  if (p.event_id !== id) notFound();
  const hid = (
    <>
      <input type="hidden" name="eventId" value={id} />
      <input type="hidden" name="id" value={postId} />
    </>
  );
  const moderateForm = (action: string, label: string, extra?: React.ReactNode) => (
    <ActionForm action={moderateAction}>
      {hid}
      <input type="hidden" name="action" value={action} />
      {extra}
      <Submit className="btn btn-plain">{label}</Submit>
    </ActionForm>
  );
  return (
    <Page title={`${p.author} paylaştı`} back={{ href: `/panel/etkinlikler/${id}/medya`, label: "Bütün paylaşımlar" }}>
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr] items-start">
        <div className="sheet p-0! overflow-hidden">
          {p.kind === "image" ? (
            <FileImage
              id={p.file_id}
              alt={p.caption || "Paylaşılan fotoğraf"}
              className="w-full h-auto max-h-[75vh] object-contain bg-raised"
            />
          ) : (
            <video controls className="w-full max-h-[75vh]" src={`/dosya/${p.file_id}`} />
          )}
        </div>
        <div className="grid gap-5">
          <section className="sheet grid gap-4">
            <div>
              {p.caption && <p className="break-words whitespace-pre-line mb-2">{p.caption}</p>}
              <p className="text-sm text-muted">
                {p.at}
                {p.album && `, ${p.album}`}
              </p>
            </div>
            <p className="flex flex-wrap gap-2">
              <Badge tone="quiet">{p.visibility === "public" ? "Herkese açık" : "Etkinliğe özel"}</Badge>
              {p.status !== "visible" && (
                <Badge tone={p.status === "pending" ? "warn" : "danger"}>
                  {p.status === "pending" ? "Onay bekliyor" : "Gizli"}
                </Badge>
              )}
              {p.tags.map((t) => (
                <Badge key={t.id} tone="info">
                  {t.name}
                </Badge>
              ))}
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionForm action={likeAction}>
                {hid}
                <Submit className={`btn ${p.liked ? "btn-primary" : "btn-plain"}`}>
                  {p.liked ? `Beğendiniz (${p.likes})` : `Beğen (${p.likes})`}
                </Submit>
              </ActionForm>
              {p.tags.some((t) => t.mine) && (
                <ActionForm action={removeTagAction}>
                  {hid}
                  <Submit className="btn btn-plain">Etiketimi kaldır</Submit>
                </ActionForm>
              )}
              {!own && (
                <ConfirmForm
                  action={reportMediaAction}
                  trigger="Bildir"
                  title="Uygunsuz içeriği bildir"
                  text="Bildiriminizi yalnızca organizatörler görür."
                  confirm="Bildir"
                >
                  {hid}
                  <Field className="mb-4" label="Neden" name="reason" rows={2} />
                </ConfirmForm>
              )}
              {(own || mod) && (
                <ConfirmForm
                  danger
                  action={deletePostAction}
                  trigger="Sil"
                  title="Paylaşımı sil"
                  text="Dosya, yorumlar ve beğeniler kalıcı olarak silinir."
                  confirm="Paylaşımı sil"
                >
                  {hid}
                </ConfirmForm>
              )}
            </div>
          </section>
          {mod && (p.status !== "visible" || reports.length > 0 || !own) && (
            <section className="sheet">
              <h2 className="mb-3">İnceleme</h2>
              {reports.length > 0 && (
                <ul className="mb-3">
                  {reports.map((r) => (
                    <li key={r.id} className="border-t border-line first:border-0 py-2">
                      {r.commentId ? "Yorum bildirimi: " : ""}
                      {r.reason}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                {p.status !== "visible" ? moderateForm("show", "Yayımla") : moderateForm("hide", "Gizle")}
                {reports.length > 0 && moderateForm("dismiss", "Bildirimleri kapat")}
              </div>
            </section>
          )}
          <section className="sheet">
            <h2 className="mb-3">Yorumlar</h2>
            <ul className="mb-4">
              {comments.map((c) => (
                <li key={c.id} className="border-t border-line first:border-0 py-3">
                  <p className="text-sm">
                    <strong>{c.author}</strong> <span className="text-muted">{formatDateTime(c.createdAt)}</span>
                  </p>
                  <p className={`break-words ${c.hidden ? "line-through text-muted" : ""}`}>{c.body}</p>
                  <div className="mt-1 flex gap-2">
                    {mod &&
                      !c.hidden &&
                      moderateForm(
                        "hideComment",
                        "Yorumu gizle",
                        <input type="hidden" name="commentId" value={c.id} />,
                      )}
                    {!mod && (
                      <ConfirmForm
                        action={reportMediaAction}
                        trigger="Yorumu bildir"
                        title="Yorumu bildir"
                        text="Bildiriminizi yalnızca organizatörler görür."
                        confirm="Bildir"
                      >
                        {hid}
                        <input type="hidden" name="commentId" value={c.id} />
                        <Field className="mb-4" label="Neden" name="reason" rows={2} />
                      </ConfirmForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <ActionForm action={commentAction} resetOnSuccess>
              {hid}
              <Field label="Yorum yaz" name="body" rows={2} />
              <div className="mt-3">
                <Submit>Yorum yap</Submit>
              </div>
            </ActionForm>
          </section>
        </div>
      </div>
    </Page>
  );
}
