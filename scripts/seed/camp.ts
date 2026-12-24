import { eq } from "drizzle-orm";
import type { Tx } from "@/server/db";
import {
  applications,
  attendance,
  attendanceHistory,
  creativeInputs,
  eventSettings,
  payEntries,
  payRates,
  roleAssignments,
  trainingAnswers,
  trainingFeedback,
  trainingMaterials,
  trainingQuestions,
  trainings,
  trainingStaff,
  users,
} from "@/server/db/schema";
import { settingsSchema } from "@/lib/settings";

type Ctx = {
  eventId: string;
  passwordHash: string;
  id: (key: string) => string;
  day: (n: number) => Date;
  apply: (
    n: number,
    when: Date,
    extra?: Partial<typeof applications.$inferInsert>,
  ) => Promise<typeof applications.$inferSelect>;
};
const HOUR = 3600_000;

/** Eğitim aşamasındaki etkinlik: 24 katılımcı, biten ve gelecek eğitimler, yoklama, hakediş, girdiler. */
export async function seedCamp(tx: Tx, c: Ctx) {
  const members = [c.id("katilimci")];
  // n % 3 === 0 tasarımcıdır; 60 numara (Nehir) programcı olduğu için 15 programcı + 8 tasarımcı eklenir.
  for (let n = 100, programmers = 0, designers = 0; programmers < 15 || designers < 8; n++) {
    const designer = n % 3 === 0;
    if (designer ? designers >= 8 : programmers >= 15) continue;
    if (designer) designers++;
    else programmers++;
    const app = await c.apply(n, c.day(-31 + ((n * 7) % 19)), { studentCheck: "verified" });
    const [user] = await tx
      .insert(users)
      .values({ email: app.email, name: app.name, phone: app.phone, passwordHash: c.passwordHash })
      .returning();
    await tx
      .update(applications)
      .set({
        status: "confirmed",
        userId: user!.id,
        confirmBy: c.day(-6),
        decidedAt: c.day(-9),
        respondedAt: c.day(-8),
      })
      .where(eq(applications.id, app.id));
    await tx.insert(roleAssignments).values({ userId: user!.id, role: "participant", eventId: c.eventId });
    members.push(user!.id);
  }
  await tx
    .insert(eventSettings)
    .values({ eventId: c.eventId, config: settingsSchema.parse({ creative: { deadline: c.day(7).toISOString() } }) });
  const plan: [string, number, number, string][] = [
    ["Oyun fikrinden prototipe", -3, 4, "Kâğıt prototip ve oyun döngüsü."],
    ["Unity'ye giriş", -2, 8, "Sahne, bileşen ve C# temelleri."],
    ["Piksel sanat ve arayüz", -1, 6, "Palet seçimi, okunabilir arayüz."],
    ["Oynanış ve fizik", 1, 8, "Çarpışma, hareket, geri bildirim."],
    ["Ses ve atmosfer", 2, 4, "Ses efektleri ve müzik kullanımı."],
    ["Takımla Git kullanımı", 4, 4, "Dal, birleştirme ve çakışma çözme."],
  ];
  const teacher = c.id("egitmen"),
    helper = c.id("yardimci");
  await tx.insert(payRates).values([
    { eventId: c.eventId, role: "instructor", hourly: 90_000 },
    { eventId: c.eventId, role: "assistant", hourly: 45_000 },
  ]);
  for (const [i, [title, offset, hours, description]] of plan.entries()) {
    const startsAt = c.day(offset),
      endsAt = new Date(+startsAt + hours * HOUR),
      minutes = hours * 60;
    const [t] = await tx
      .insert(trainings)
      .values({ eventId: c.eventId, title, description, location: "Bilgisayar Laboratuvarı 2", startsAt, endsAt })
      .returning();
    await tx.insert(trainingStaff).values([
      { trainingId: t!.id, userId: teacher, role: "instructor" },
      { trainingId: t!.id, userId: helper, role: "assistant" },
    ]);
    await tx.insert(trainingMaterials).values({
      trainingId: t!.id,
      authorId: teacher,
      kind: "link",
      title: "Başvuru kaynağı",
      url: "https://docs.unity3d.com/Manual/index.html",
    });
    if (offset >= 0) continue;
    for (const [k, userId] of members.entries()) {
      const status = (k + i) % 11 === 0 ? "absent" : (k + i) % 7 === 0 ? "late" : "present";
      await tx.insert(attendance).values({ trainingId: t!.id, userId, status, viaQr: status !== "absent" });
      await tx.insert(attendanceHistory).values({
        trainingId: t!.id,
        userId,
        actorId: status === "absent" ? teacher : userId,
        toStatus: status,
        reason: status === "absent" ? "" : "QR",
      });
      if (k % 3 === 0 && status !== "absent")
        await tx.insert(trainingFeedback).values({
          trainingId: t!.id,
          userId,
          rating: 3 + ((k + i) % 3),
          comment: k % 6 === 0 ? "Örnekler çok yararlıydı, uygulama süresi biraz uzasın." : "",
        });
    }
    const [q] = await tx
      .insert(trainingQuestions)
      .values({ trainingId: t!.id, userId: members[1 + i]!, body: "Kendi bilgisayarımda hangi sürümü kurmalıyım?" })
      .returning();
    await tx.insert(trainingAnswers).values({
      questionId: q!.id,
      userId: teacher,
      body: "Laboratuvardakiyle aynı LTS sürümünü kurun; proje dosyaları sorunsuz açılır.",
    });
    const approved = (hourly: number) => ({
      status: "approved" as const,
      hourly,
      amount: (minutes * hourly) / 60,
      approvedBy: c.id("organizator2"),
      approvedAt: endsAt,
    });
    if (i < 2)
      await tx.insert(payEntries).values([
        {
          trainingId: t!.id,
          userId: teacher,
          role: "instructor",
          plannedMinutes: minutes,
          actualMinutes: minutes,
          ...approved(90_000),
          ...(i === 0 && { status: "paid" as const, paidAt: endsAt, payNote: "Havale" }),
        },
        {
          trainingId: t!.id,
          userId: helper,
          role: "assistant",
          plannedMinutes: minutes,
          actualMinutes: minutes - 30,
          ...(i === 0 ? { ...approved(45_000), amount: ((minutes - 30) * 45_000) / 60 } : {}),
        },
      ]);
  }
  const words = ["Deniz", "Fener", "Labirent", "Rüzgâr", "Gölge", "Saat", "Ada", "Yankı"],
    colors = ["#12365C", "#FF9F6B", "#2F7D5B", "#7A3E9D", "#C9A227", "#B3403A"];
  for (const [k, userId] of members.entries())
    if (k % 8 !== 7)
      await tx.insert(creativeInputs).values({
        eventId: c.eventId,
        userId,
        values: {
          kavram1: words[k % 8]!,
          kavram2: words[(k + 3) % 8]!,
          renk1: colors[k % 6]!,
          renk2: colors[(k + 2) % 6]!,
          cumle: "Işık her söndüğünde harita değişiyor.",
        },
      });
  return members;
}
