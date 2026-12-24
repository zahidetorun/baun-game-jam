"use server";
import { redirect } from "next/navigation";
import { nest } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";
import * as announcements from "@/server/modules/announcements";
import * as certificates from "@/server/modules/certificates";
import * as content from "@/server/modules/content";
import * as media from "@/server/modules/media";
import { deleteRecordOf, isOrgKind, saveRecord } from "@/server/modules/organization";
import { AppError } from "@/server/errors";
import { act, list, text } from "../../act";

const eventOf = (d: FormData) => text(d, "eventId"),
  idOf = (d: FormData) => text(d, "id") || null,
  plain = (d: FormData) => Object.fromEntries(d);
const kindOf = (d: FormData) => {
  const kind = text(d, "kind_");
  if (!isOrgKind(kind)) throw new AppError("INVALID", "Kayıt türü bulunamadı.");
  return kind;
};

export const setAssetAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await content.setAsset(a, eventOf(d), plain(d));
    return text(d, "fileId") ? "Görsel kaydedildi." : "Görsel kaldırıldı.";
  });
export const saveFaqAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await content.saveFaq(a, eventOf(d), idOf(d), plain(d));
    return "Soru kaydedildi.";
  });
export const deleteFaqAction = async (_: FormState, d: FormData) =>
  act((a) => content.deleteFaq(a, eventOf(d), text(d, "id")));
export const saveSponsorAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await content.saveSponsor(a, eventOf(d), idOf(d), plain(d));
    return "Sponsor kaydedildi.";
  });
export const deleteSponsorAction = async (_: FormState, d: FormData) =>
  act((a) => content.deleteSponsor(a, eventOf(d), text(d, "id")));

export const announceAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await announcements.createAnnouncement(a, eventOf(d), {
      ...plain(d),
      roles: list(d, "roles"),
      sendEmail: d.has("sendEmail"),
    });
    return text(d, "publishAt") ? "Duyuru zamanlandı." : "Duyuru yayımlandı.";
  });
export const cancelAnnouncementAction = async (_: FormState, d: FormData) =>
  act((a) => announcements.cancelAnnouncement(a, eventOf(d), text(d, "id")));

export const createPostAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const fileId = text(d, "imageId") || text(d, "videoId");
    const id = await media.createPost(a, eventOf(d), {
      ...plain(d),
      fileId,
      kind: text(d, "imageId") ? "image" : "video",
      tags: list(d, "tags"),
    });
    redirect(`/panel/etkinlikler/${encodeURIComponent(eventOf(d))}/medya/${id}`);
  });
export const likeAction = async (_: FormState, d: FormData) => act((a) => media.toggleLike(a, text(d, "id")));
export const commentAction = async (_: FormState, d: FormData) =>
  act((a) => media.addComment(a, text(d, "id"), plain(d)));
export const reportMediaAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await media.reportMedia(a, text(d, "id"), plain(d));
    return "Bildiriminiz organizatörlere iletildi.";
  });
export const moderateAction = async (_: FormState, d: FormData) =>
  act((a) =>
    media.moderate(a, text(d, "id"), { action: text(d, "action"), commentId: text(d, "commentId") || undefined }),
  );
export const removeTagAction = async (_: FormState, d: FormData) => act((a) => media.removeMyTag(a, text(d, "id")));
export const deletePostAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await media.deletePost(a, text(d, "id"));
    redirect(`/panel/etkinlikler/${encodeURIComponent(eventOf(d))}/medya`);
  });
export const createAlbumAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await media.createAlbum(a, eventOf(d), plain(d));
    return "Albüm oluşturuldu.";
  });

export const saveCertificateAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await certificates.saveCertificateTemplate(a, eventOf(d), plain(d));
    return "Belge metni kaydedildi.";
  });
export const issueAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const n = await certificates.issueCertificates(a, eventOf(d));
    return n ? `${n} belge oluşturuldu.` : "Yeni belge yok; koşulu sağlayan herkesin belgesi hazır.";
  });
export const revokeAction = async (_: FormState, d: FormData) =>
  act((a) => certificates.revokeCertificate(a, text(d, "id"), plain(d)));

export const saveOrgAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await saveRecord(a, eventOf(d), kindOf(d), idOf(d), nest(d));
    return "Kaydedildi.";
  });
export const deleteOrgAction = async (_: FormState, d: FormData) =>
  act((a) => deleteRecordOf(a, eventOf(d), kindOf(d), text(d, "id")));
