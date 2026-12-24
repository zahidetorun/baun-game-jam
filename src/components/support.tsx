import { replySupportAction } from "@/app/panel/etkinlikler/[id]/jam-actions";
import { formatDateTime } from "@/lib/dates";
import { ActionForm, Field, Submit } from "./form";
import { Badge } from "./ui";

type Item = {
  id: string;
  title: string;
  body: string;
  status: "open" | "claimed" | "resolved";
  team: string;
  author: string;
  helper: string | null;
  createdAt: Date;
  messages: { body: string; author: string; createdAt: Date }[];
};
const STATUS = { open: ["warn", "Bekliyor"], claimed: ["info", "İlgileniliyor"], resolved: ["ok", "Çözüldü"] } as const;

export function SupportList({ items, canClaim, showTeam }: { items: Item[]; canClaim: boolean; showTeam?: boolean }) {
  return (
    <ul>
      {items.map((r) => (
        <li key={r.id} className="border-t border-line py-4">
          <p className="font-semibold">
            {r.title} <Badge tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge>
          </p>
          <p className="whitespace-pre-line">{r.body}</p>
          <p className="text-sm text-muted">
            {showTeam && `${r.team}, `}
            {r.author}, {formatDateTime(r.createdAt)}
            {r.helper && `. İlgilenen: ${r.helper}`}
          </p>
          {r.messages.map((m, i) => (
            <div key={i} className="mt-3 ml-4 pl-4 border-l-2 border-brand">
              <p className="whitespace-pre-line">{m.body}</p>
              <p className="text-sm text-muted">
                {m.author}, {formatDateTime(m.createdAt)}
              </p>
            </div>
          ))}
          {r.status !== "resolved" && (
            <details className="mt-2">
              <summary className="link inline-block py-1">Yanıtla veya kapat</summary>
              <ActionForm action={replySupportAction} resetOnSuccess className="mt-2 grid gap-3 max-w-xl">
                <input type="hidden" name="id" value={r.id} />
                <Field label="Mesaj" name="body" rows={2} />
                <Field
                  label="İşlem"
                  name="next"
                  options={{
                    reply: "Yanıt yaz",
                    ...(canClaim && r.status === "open" ? { claim: "Talebi üstlen" } : {}),
                    resolve: "Çözüldü olarak kapat",
                  }}
                />
                <div>
                  <Submit>Gönder</Submit>
                </div>
              </ActionForm>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
