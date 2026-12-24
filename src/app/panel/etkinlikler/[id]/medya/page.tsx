import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { MediaFilter, MediaGrid } from "@/components/media";
import { Empty, Page, pageNumber, Pager } from "@/components/ui";
import { ImageUpload, VideoUpload } from "@/components/upload";
import { pick, type SearchParams } from "@/lib/query";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { getManagedEvent } from "@/server/modules/events";
import { eventMedia, listAlbums, taggables } from "@/server/modules/media";
import { loadEventSettings } from "@/server/modules/settings";
import { createAlbumAction, createPostAction } from "../community-actions";

export const metadata = { title: "Fotoğraf ve video" };
export default async function MediaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requireActor(),
    { id } = await params,
    q = await pick(searchParams, "album", "tarih", "durum", "sayfa"),
    page = pageNumber(q.sayfa),
    mod = can(actor, "media.moderate", id),
    pending = mod && q.durum === "bekleyen";
  const list = await orNotFound(eventMedia(actor, id, { album: q.album, date: q.tarih, pending, page }));
  const [event, albums, tags, settings] = await Promise.all([
    orNotFound(getManagedEvent(actor, id)),
    listAlbums(id),
    taggables(actor, id),
    loadEventSettings(db(), id),
  ]);
  const hid = <input type="hidden" name="eventId" value={id} />;
  return (
    <Page
      title="Fotoğraf ve video"
      aside={
        <span className="flex flex-wrap gap-2">
          {mod && (
            <Link className="btn btn-plain" href={pending ? "?" : "?durum=bekleyen"}>
              {pending ? "Bütün paylaşımlar" : "İncelenecekler"}
            </Link>
          )}
          {event.status !== "draft" && (
            <Link className="btn btn-plain" href={`/etkinlik/${event.slug}/duvar`}>
              Canlı duvar
            </Link>
          )}
        </span>
      }
    >
      {event.status !== "archived" && !pending && (
        <details className="sheet">
          <summary className="font-semibold cursor-pointer">Fotoğraf veya video paylaş</summary>
          <ActionForm action={createPostAction} className="mt-5">
            {hid}
            <div className="grid gap-4 md:grid-cols-2">
              <ImageUpload label="Fotoğraf" name="imageId" />
              <VideoUpload label="veya video" name="videoId" />
              <Field className="md:col-span-2" label="Açıklama" name="caption" rows={2} />
              <Field
                label="Kimler görebilir"
                name="visibility"
                options={{ event: "Yalnızca etkinliktekiler", ...(settings.media.allowPublic && { public: "Herkes" }) }}
                hint={settings.media.premoderation && !mod ? "Organizatör onayladıktan sonra görünür." : undefined}
              />
              <Field
                label="Albüm"
                name="albumId"
                options={{ "": "Albümsüz", ...Object.fromEntries(albums.map((a) => [a.id, a.title])) }}
              />
              <label className="md:col-span-2 font-semibold">
                Kişi ve takım etiketle
                <select multiple name="tags" size={6} className="input mt-1 font-normal">
                  <optgroup label="Takımlar">
                    {tags.teams.map((t) => (
                      <option key={t.id} value={`team:${t.id}`}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Kişiler">
                    {tags.people.map((t) => (
                      <option key={t.id} value={`user:${t.id}`}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <span className="block mt-1 text-sm font-normal text-muted">
                  Birden çok seçim için Ctrl veya Command tuşunu basılı tutun.
                </span>
              </label>
            </div>
            <div className="mt-4">
              <Submit>Paylaş</Submit>
            </div>
          </ActionForm>
        </details>
      )}
      {!pending && <MediaFilter albums={albums} values={q as Record<string, string>} />}
      {list.rows.length === 0 ? (
        <Empty>{pending ? "İncelenecek paylaşım yok." : "Burada gösterilecek paylaşım yok."}</Empty>
      ) : (
        <MediaGrid rows={list.rows} base={`/panel/etkinlikler/${id}/medya`} />
      )}
      {list.total > list.pageSize && (
        <Pager page={page} total={list.total} pageSize={list.pageSize} query={q as Record<string, string>} />
      )}
      {mod && event.status !== "archived" && (
        <ActionForm action={createAlbumAction} resetOnSuccess className="sheet">
          {hid}
          <h2 className="mb-3">Yeni albüm</h2>
          <div className="flex flex-wrap items-end gap-3">
            <Field className="flex-1 min-w-56" label="Albüm adı" name="title" />
            <Submit className="btn btn-plain">Albüm oluştur</Submit>
          </div>
        </ActionForm>
      )}
    </Page>
  );
}
