import Link from "next/link";
import { Badge, Empty, Page } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { requireActor } from "@/server/auth/session";
import { myCertificates } from "@/server/modules/certificates";

export const metadata = { title: "Belgelerim" };
export default async function MyCertificates() {
  const rows = await myCertificates(await requireActor());
  return (
    <Page title="Belgelerim">
      {rows.length === 0 ? (
        <Empty>Henüz belgeniz yok. Sonuçlar açıklandığında katılım ve görev belgeleriniz burada görünür.</Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map((c) => (
            <li key={c.id} className="sheet flex flex-col gap-3">
              <div>
                <h2>{c.snapshot.title}</h2>
                <p className="text-muted">{c.snapshot.event}</p>
              </div>
              <p>{c.snapshot.text}</p>
              <p className="text-sm text-muted">
                {formatDate(c.issuedAt)}, {c.number}
              </p>
              {c.revokedAt ? (
                <p>
                  <Badge tone="danger">İptal edildi</Badge> {c.revokeReason}
                </p>
              ) : (
                <p className="mt-auto flex flex-wrap gap-2">
                  <a className="btn btn-primary" href={`/belge/${c.number}/pdf`}>
                    PDF indir
                  </a>
                  <Link className="btn btn-plain" href={`/belge/${c.number}`}>
                    Doğrulama sayfası
                  </Link>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
