import { getActor } from "@/server/auth/session";
import { fileResponse, guard, limitExports } from "@/server/http";
import { exportCsv } from "@/server/modules/selection";

export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  guard(async () => {
    await limitExports();
    return fileResponse(
      await exportCsv(await getActor(), (await params).id),
      "text/csv; charset=utf-8",
      "basvurular.csv",
    );
  });
