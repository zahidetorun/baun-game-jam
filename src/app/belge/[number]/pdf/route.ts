import { getActor } from "@/server/auth/session";
import { fileResponse, guard, limitExports } from "@/server/http";
import { certificateFor } from "@/server/modules/certificates";
import { certificatePdf } from "@/server/modules/pdf";

export const GET = (_: Request, { params }: { params: Promise<{ number: string }> }) =>
  guard(async () => {
    await limitExports();
    const c = await certificateFor(await getActor(), (await params).number);
    return fileResponse(
      new Uint8Array(await certificatePdf(c.number, c.snapshot, c.issuedAt)),
      "application/pdf",
      `${c.number}.pdf`,
    );
  });
