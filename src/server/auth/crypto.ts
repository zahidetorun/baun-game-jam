import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

// OWASP Password Storage Cheat Sheet: Argon2id, 19 MiB, 2 tur, 1 iş parçacığı.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, OPTIONS);

let dummy: Promise<string> | undefined;
/** Hesap yoksa da aynı süreyi harcar; yanıt süresinden e-posta tahmin edilemez. */
export async function verifyPassword(stored: string | null | undefined, password: string) {
  const target = stored ?? (await (dummy ??= hashPassword(randomBytes(16).toString("hex"))));
  const ok = await verify(target, password);
  return ok && !!stored;
}

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
