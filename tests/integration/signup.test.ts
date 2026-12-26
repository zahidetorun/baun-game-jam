import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { emailOutbox, signups, users } from "@/server/db/schema";
import { purgeSignups, resendCode, startSignup, verifySignup } from "@/server/modules/signup";
import { createUser } from "@/server/modules/users";
import { actorWith, expectCode, PASSWORD, resetDb, signIn } from "../helpers";

beforeEach(resetDb);
const EMAIL = "202300000777@ogr.balikesir.edu.tr";
const form = (over = {}) => ({
  name: "Yeni Öğrenci",
  email: EMAIL,
  password: PASSWORD,
  passwordAgain: PASSWORD,
  ...over,
});
const lastMail = async () => {
  const [mail] = await db()
    .select()
    .from(emailOutbox)
    .orderBy(sql`created_at desc`)
    .limit(1);
  return mail!;
};
const lastCode = async () => (await lastMail()).body!.match(/\b\d{6}\b/)![0];
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

describe("okul e-postasıyla kayıt", () => {
  it("kod doğrulanınca hesap açılır; kişi giriş yapar ve hiçbir rolü olmaz", async () => {
    const token = await startSignup(form({ email: EMAIL.toUpperCase() }), null);
    await expectCode(signIn(EMAIL), "INVALID"); // doğrulamadan önce hesap yok
    expect((await lastMail()).recipient).toBe(EMAIL);
    const code = await lastCode();
    await verifySignup(token, { code: `${code.slice(0, 3)} ${code.slice(3)}` });
    const { actor } = await signIn(EMAIL);
    expect(actor).toMatchObject({ name: "Yeni Öğrenci", roles: [] });
    await expectCode(verifySignup(token, { code }), "INVALID");
  });
  it("okul dışı ve okulu taklit eden adresleri kabul etmez", async () => {
    for (const email of ["a@gmail.com", "a@balikesir.edu.tr.kotu.com", "a@kotubalikesir.edu.tr"])
      await expect(startSignup(form({ email }), null)).rejects.toThrow(/Okul e-postanızı/);
    expect(await db().select().from(emailOutbox)).toHaveLength(0);
  });
  it("5 hatalı denemeden sonra doğru kod da geçmez; yeni kod geçer", async () => {
    const token = await startSignup(form(), null),
      code = await lastCode();
    await Promise.all(
      Array.from({ length: 5 }, () => expectCode(verifySignup(token, { code: wrong(code) }), "INVALID")),
    );
    await expectCode(verifySignup(token, { code }), "INVALID");
    await resendCode(token);
    await verifySignup(token, { code: await lastCode() });
    expect((await signIn(EMAIL)).actor.email).toBe(EMAIL);
  });
  it("süresi dolan kod geçmez ve kayıt silinir", async () => {
    const token = await startSignup(form(), null);
    await db()
      .update(signups)
      .set({ expiresAt: new Date(Date.now() - 2 * 3600_000) });
    await expectCode(verifySignup(token, { code: await lastCode() }), "INVALID");
    expect(await purgeSignups()).toBe(1);
  });
  it("kod, kaydı başlatan tarayıcı dışında işe yaramaz", async () => {
    const attacker = await startSignup(
      form({ password: "saldirganin-parolasi-1", passwordAgain: "saldirganin-parolasi-1" }),
      null,
    );
    const owner = await startSignup(form(), null),
      code = await lastCode();
    await expectCode(verifySignup(undefined, { code }), "INVALID");
    await verifySignup(owner, { code });
    expect((await signIn(EMAIL)).actor.email).toBe(EMAIL);
    expect(await db().select().from(signups)).toHaveLength(1);
    expect(attacker).not.toBe(owner);
  });
  it("kayıtlı adres yanıttan anlaşılmaz, parola değişmez; sahibine bilgi gider", async () => {
    await verifySignup(await startSignup(form(), null), { code: await lastCode() });
    const token = await startSignup(
      form({ password: "baska-bir-parola-55", passwordAgain: "baska-bir-parola-55" }),
      null,
    );
    expect(token).toBeTruthy();
    expect((await lastMail()).subject).toBe("Bu e-postayla bir hesabınız var");
    await expectCode(verifySignup(token, { code: "123456" }), "INVALID");
    expect((await signIn(EMAIL)).actor.email).toBe(EMAIL);
  });
  it("yöneticinin açtığı etkinleşmemiş hesabı tamamlar, ikinci hesap açmaz", async () => {
    const id = await createUser(await actorWith(["admin", null]), { name: "Önceki Ad", email: EMAIL });
    await verifySignup(await startSignup(form(), null), { code: await lastCode() });
    expect((await signIn(EMAIL)).actor).toMatchObject({ id, name: "Önceki Ad" });
    expect(await db().select().from(users).where(eq(users.email, EMAIL))).toHaveLength(1);
  });
  it("aynı adrese art arda kod istemeyi sınırlar; kod ve parola açık saklanmaz", async () => {
    for (let i = 0; i < 5; i++) await startSignup(form(), null);
    await expectCode(startSignup(form(), null), "RATE_LIMITED");
    const rows = JSON.stringify(await db().select().from(signups));
    expect(rows).not.toContain(await lastCode());
    expect(rows).not.toContain(PASSWORD);
  });
});
