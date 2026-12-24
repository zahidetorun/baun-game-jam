import { formatDateTime } from "@/lib/dates";
import { getActor } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { fileResponse, guard, limitExports } from "@/server/http";
import { getManagedEvent } from "@/server/modules/events";
import { tablePdf } from "@/server/modules/pdf";
import { logExport, makeReport, toCsv } from "@/server/modules/reports";
import { toXlsx } from "@/server/modules/xlsx";

/** GET …/rapor?tur=devam&bicim=xlsx|csv|pdf — yetkiyi makeReport denetler, indirme işlem geçmişine yazılır. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  guard(async () => {
    await limitExports();
    const { id } = await params,
      q = new URL(request.url).searchParams,
      type = q.get("tur") ?? "",
      format = q.get("bicim") ?? "",
      actor = await getActor();
    if (!["xlsx", "csv", "pdf"].includes(format)) throw new AppError("INVALID", "Biçim xlsx, csv veya pdf olabilir.");
    const report = await makeReport(actor, id, type),
      event = await getManagedEvent(actor, id),
      name = `${event.slug}-${type}.${format}`;
    await logExport(actor!, id, type, format);
    if (format === "csv") return fileResponse(toCsv(report), "text/csv; charset=utf-8", name);
    if (format === "xlsx")
      return fileResponse(
        new Uint8Array(await toXlsx(report.title, report.columns, report.rows)),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        name,
      );
    return fileResponse(
      new Uint8Array(
        await tablePdf(
          report.title,
          `${event.name} ${event.year}, ${formatDateTime(new Date())}`,
          report.columns,
          report.rows,
        ),
      ),
      "application/pdf",
      name,
    );
  });
