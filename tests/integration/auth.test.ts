import { inspect } from "node:util";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db, isUniqueViolation } from "@/server/db";
import { emailOutbox, oneTimeTokens, sessions, users } from "@/server/db/schema";
import {
  changePassword,
  listSessions,
  requestPasswordReset,
  resolveSession,
  revokeOwnSession,
  setPasswordWithToken,
} from "@/server/modules/auth";
import { bootstrapAdmin, createUser, setAdmin, setUserActive } from "@/server/modules/users";
import { actorWith, expectCode, makeUser, PASSWORD, resetDb, signIn } from "../helpers";

beforeEach(resetDb);
const tokenFromMail = async () => {
  const [mail] = await db()
    .select()
    .from(emailOutbox)
    .orderBy(sql`created_at desc`)
    .limit(1);
  return mail!.body!.match(/token=(\S+)/)![1]!;
};
const NEW = "bambaska-bir-parola-9";

describe("giriş ve oturum", () => {
  it("e-postayı büyük/küçük harf ayırmadan kabul eder", async () => {
    const user = await makeUser();
    expect((await signIn(user.email.toUpperCase())).actor.id).toBe(user.id);
  });
  it("olmayan hesapla yanlış parolaya aynı yanıtı verir", async () => {
    const user = await makeUser();
    const a = await signIn(user.email, "yanlis-parola").catch((e) => e.message);
    const b = await signIn("yok@jam.test", "yanlis-parola").catch((e) => e.message);
    expect(a).toBe(b);
  });
  it("5 hatalı denemeden sonra doğru parolayı da geçici olarak reddeder", async () => {
    const user = await makeUser();
    for (let i = 0; i < 5; i++) await expectCode(signIn(user.email, "yanlis-parola"), "INVALID");
    await expectCode(signIn(user.email), "RATE_LIMITED");
  });
  it("çerez değerini veritabanında açık tutmaz", async () => {
    const { token } = await signIn((await makeUser()).email);
    const [row] = await db().select().from(sessions);
    expect(JSON.stringify(row)).not.toContain(token);
  });
  it("süresi dolan oturumu reddeder", async () => {
    const { token } = await signIn((await makeUser()).email);
    await db()
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await resolveSession(token)).toBeNull();
  });
  it("başkasının oturumu kapatılamaz", async () => {
    const victim = await signIn((await makeUser()).email);
    const attacker = await actorWith();
    await expectCode(revokeOwnSession(attacker, victim.actor.sessionId), "NOT_FOUND");
    expect(await resolveSession(victim.token)).not.toBeNull();
  });
  it("parola değişince diğer oturumlar kapanır, bu oturum sürer", async () => {
    const user = await makeUser();
    const other = await signIn(user.email),
      current = await signIn(user.email);
    await changePassword(current.actor, { current: PASSWORD, password: NEW, passwordAgain: NEW });
    expect(await resolveSession(other.token)).toBeNull();
    expect(await resolveSession(current.token)).not.toBeNull();
    expect(await listSessions(current.actor)).toHaveLength(1);
  });
});

describe("komut satırından yönetici", () => {
  const tokenOf = (link: string) => new URL(link).searchParams.get("token")!;

  it("yeni e-postayla hesap açar; kişi parolasını belirleyip yönetici olarak girer", async () => {
    const link = await bootstrapAdmin({ name: "Yeni Yönetici", email: "Yeni.Yonetici@okul.test" });
    await setPasswordWithToken({ token: tokenOf(link), password: NEW, passwordAgain: NEW });
    const { actor } = await signIn("yeni.yonetici@okul.test", NEW);
    expect(actor.roles).toEqual([{ role: "admin", eventId: null }]);
  });
  it("var olan hesabı yönetici yapar; parola, bağlantı kullanılana kadar değişmez", async () => {
    const user = await makeUser();
    await bootstrapAdmin({ name: "Başka Ad", email: user.email });
    await bootstrapAdmin({ name: "Başka Ad", email: user.email });
    const { actor } = await signIn(user.email);
    expect(actor).toMatchObject({ id: user.id, name: user.name, roles: [{ role: "admin", eventId: null }] });
  });
});

describe("tek kullanımlık bağlantılar", () => {
  it("etkinleştirme bağlantısı yalnızca bir kez çalışır", async () => {
    await createUser(await actorWith(["admin", null]), { name: "Yeni Kişi", email: "yeni@jam.test" });
    const input = { token: await tokenFromMail(), password: NEW, passwordAgain: NEW };
    await setPasswordWithToken(input);
    await expectCode(setPasswordWithToken(input), "INVALID");
    expect((await signIn("yeni@jam.test", NEW)).actor.name).toBe("Yeni Kişi");
  });
  it("eş zamanlı iki kullanımdan yalnızca biri başarılı olur", async () => {
    const user = await makeUser();
    await requestPasswordReset({ email: user.email }, null);
    const input = { token: await tokenFromMail(), password: NEW, passwordAgain: NEW };
    const results = await Promise.allSettled([setPasswordWithToken(input), setPasswordWithToken(input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("süresi dolan bağlantı reddedilir", async () => {
    const user = await makeUser();
    await requestPasswordReset({ email: user.email }, null);
    await db()
      .update(oneTimeTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    await expectCode(
      setPasswordWithToken({ token: await tokenFromMail(), password: NEW, passwordAgain: NEW }),
      "INVALID",
    );
  });
  it("olmayan hesap için sessizce biter ve e-posta üretmez", async () => {
    await requestPasswordReset({ email: "yok@jam.test" }, null);
    expect(await db().select().from(emailOutbox)).toHaveLength(0);
  });
});

describe("kullanıcı yönetimi", () => {
  it("yönetici olmayan hesap açamaz", async () =>
    expectCode(createUser(await actorWith(), { name: "Deneme", email: "x@jam.test" }), "FORBIDDEN"));
  it("eş zamanlı iki kayıttan biri veritabanınca reddedilir", async () => {
    const admin = await actorWith(["admin", null]);
    const add = (email: string) => createUser(admin, { name: "Aynı Kişi", email });
    const results = await Promise.allSettled([add("ayni@jam.test"), add("AYNI@jam.test")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("kapatılan hesabın açık oturumu düşer", async () => {
    const admin = await actorWith(["admin", null]);
    const user = await makeUser(),
      session = await signIn(user.email);
    await setUserActive(admin, user.id, false);
    expect(await resolveSession(session.token)).toBeNull();
    await expectCode(signIn(user.email), "INVALID");
  });
  it("iki yönetici aynı anda birbirini kaldıramaz", async () => {
    const a = await actorWith(["admin", null]),
      b = await actorWith(["admin", null]);
    const results = await Promise.allSettled([setAdmin(a, b.id, false), setAdmin(b, a.id, false)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("denetim kaydı değiştirilemez", async () => {
    await actorWith();
    await expect(db().execute(sql`update audit_logs set action = 'x'`)).rejects.toThrow();
    await expect(db().execute(sql`delete from audit_logs`)).rejects.toThrow();
  });
  it("parola özeti Argon2id'dir", async () => {
    const user = await makeUser();
    const [row] = await db().select().from(users).where(eq(users.id, user.id));
    expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
  });
});

it("başarısız sorgunun hatası parametre değerlerini taşımaz", async () => {
  const insert = () =>
    db().execute(sql`insert into users (email, name) values (${"gizli.kisi@jam.test"}, ${"Gizli Kişi"})`);
  await insert();
  const error = await insert().catch((e: unknown) => e);
  expect(isUniqueViolation(error)).toBe(true);
  expect(inspect(error, { depth: 10 })).not.toMatch(/gizli|Gizli/);
});
