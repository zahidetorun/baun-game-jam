import { Icon } from "@/components/icons";
import { Facts } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { clientInfo } from "@/server/auth/session";
import { verifyCertificate } from "@/server/modules/certificates";

export const metadata = { title: "Belge doğrulama", robots: { index: false } };
/** QR kodun açtığı sayfa. Yalnızca belgede zaten yazan bilgiler gösterilir. */
export default async function VerifyPage({ params }: { params: Promise<{ number: string }> }) {
  const number = decodeURIComponent((await params).number).slice(0, 60);
  await hitRateLimit(`belge:${(await clientInfo()).ip ?? "yerel"}`, 120, 60);
  const c = await verifyCertificate(number),
    valid = !!c && !c.revokedAt;
  return (
    <div className="wrap py-12 md:py-20 grid gap-8 max-w-2xl!">
      <div>
        <h1 className="headline text-3xl md:text-4xl">Belge doğrulama</h1>
      </div>
      <section className={`sheet grid gap-5 ${valid ? "border-brand!" : "border-danger!"}`}>
        <p className={`flex items-center gap-3 text-xl font-semibold ${valid ? "text-brand" : "text-danger"}`}>
          <Icon name={valid ? "check" : "close"} />
          {!c ? "Bu numarayla belge bulunamadı" : c.revokedAt ? "Bu belge iptal edilmiş" : "Belge geçerli"}
        </p>
        {c ? (
          <Facts
            items={[
              ["Ad", c.name],
              ["Belge", c.title],
              ["Etkinlik", c.event],
              ["Veriliş", formatDate(c.issuedAt)],
              ["Belge no", c.number],
              ...(c.revokedAt ? [["İptal tarihi", formatDate(c.revokedAt)] as [string, string]] : []),
            ]}
          />
        ) : (
          <p className="text-muted">Numarayı belgenin sağ altındaki satırla karşılaştırın.</p>
        )}
      </section>
    </div>
  );
}
