export type FormState = { ok: boolean; message: string; fields?: Record<string, string> } | null;
export type FormAction = (state: FormState, data: FormData) => Promise<FormState>;
