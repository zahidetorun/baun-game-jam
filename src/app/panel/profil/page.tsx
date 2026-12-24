import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireActor } from "@/server/auth/session";
import { listSessions } from "@/server/modules/auth";
import { getProfile } from "@/server/modules/users";
import { revokeSessionAction, updateProfileAction } from "../actions";

export const metadata = { title: "Profilim" };

function device(ua: string | null) {
  const browser = /Edg\//.test(ua ?? "")
    ? "Edge"
    : /Firefox\//.test(ua ?? "")
      ? "Firefox"
      : /Chrome\//.test(ua ?? "")
        ? "Chrome"
        : /Safari\//.test(ua ?? "")
          ? "Safari"
          : "Bilinmeyen tarayıcı";
  const os = /Android/.test(ua ?? "")
    ? "Android"
    : /iPhone|iPad/.test(ua ?? "")
      ? "iOS"
      : /Windows/.test(ua ?? "")
        ? "Windows"
        : /Mac OS/.test(ua ?? "")
          ? "macOS"
          : /Linux/.test(ua ?? "")
            ? "Linux"
            : "";
  return os ? `${browser}, ${os}` : browser;
}

export default async function ProfilePage() {
  const actor = await requireActor();
  const [profile, sessions] = await Promise.all([getProfile(actor), listSessions(actor)]);
  return (
    <Page
      title="Profilim"
      aside={
        <Link className="link" href="/panel/parola">
          Parola değiştir
        </Link>
      }
    >
      <ActionForm action={updateProfileAction} className="sheet">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Ad soyad" name="name" defaultValue={profile.name} autoComplete="name" />
          <Field
            label="E-posta"
            name="email"
            defaultValue={profile.email}
            disabled
            hint="E-postayı yalnızca yönetici değiştirebilir."
          />
          <Field
            label="Telefon (isteğe bağlı)"
            name="phone"
            type="tel"
            defaultValue={profile.phone ?? ""}
            autoComplete="tel"
          />
          <Field
            label="GitHub (isteğe bağlı)"
            name="githubUrl"
            type="url"
            defaultValue={profile.githubUrl ?? ""}
            placeholder="https://github.com/kullanici"
          />
          <Field
            className="md:col-span-2"
            label="Hakkınızda (isteğe bağlı)"
            name="bio"
            rows={3}
            defaultValue={profile.bio ?? ""}
          />
        </div>
        <div className="mt-4">
          <Submit>Profili kaydet</Submit>
        </div>
      </ActionForm>
      <section className="sheet">
        <h2 className="mb-3">Açık oturumlar</h2>
        <ul>
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3">
              <span>
                {device(s.userAgent)}
                <span className="block text-sm text-muted">Son kullanım: {formatDateTime(s.lastSeenAt)}</span>
              </span>
              {s.id === actor.sessionId ? (
                <strong>Bu cihaz</strong>
              ) : (
                <ActionForm action={revokeSessionAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <Submit className="btn btn-plain">Oturumu kapat</Submit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}
