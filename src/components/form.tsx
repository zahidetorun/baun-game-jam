"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef, useState } from "react";
import type { FormAction, FormState } from "@/lib/form-state";

export const FormContext = createContext<{ state: FormState; pending: boolean }>({ state: null, pending: false });

export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) form.current?.reset();
    if (state && !state.ok) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={form}
      action={dispatch}
      className={className}
      noValidate
      onSubmit={(e) => {
        // React, işlem sonunda formu sıfırlar; hata durumunda yazılanlar kaybolmasın diye gönderimi biz yaparız.
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => dispatch(data));
      }}
    >
      <FormContext value={{ state, pending }}>{children}</FormContext>
      <p role="status" className={`mt-3 font-semibold empty:hidden ${state?.ok ? "text-brand" : "text-danger"}`}>
        {state?.message}
      </p>
    </form>
  );
}

export function Submit({ children, className = "btn btn-primary" }: { children: React.ReactNode; className?: string }) {
  const { pending } = useContext(FormContext);
  return (
    <button className={className} disabled={pending}>
      {pending ? "Bekleyin…" : children}
    </button>
  );
}

type FieldProps = {
  label: string;
  name: string;
  hint?: string;
  options?: Record<string, string>;
  groups?: { label: string; options: Record<string, string> }[];
  rows?: number;
} & Omit<React.ComponentProps<"input">, "name">;

export function Field({ label, name, hint, options, groups, rows, className = "", ...rest }: FieldProps) {
  const id = useId();
  const error = useContext(FormContext).state?.fields?.[name];
  const described = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    name,
    required: rest.required,
    "aria-invalid": !!error,
    "aria-describedby": described,
    className: "input",
  };
  return (
    <div className={className}>
      <label htmlFor={id} className="block font-semibold mb-1">
        {label}
      </label>
      {options || groups ? (
        <select {...common} defaultValue={rest.defaultValue}>
          {Object.entries(options ?? {}).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
          {groups?.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {Object.entries(g.options).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      ) : rows ? (
        <textarea {...common} rows={rows} defaultValue={rest.defaultValue} />
      ) : (
        <input {...rest} {...common} className={rest.type === "color" ? "input p-1" : "input"} />
      )}
      {hint && (
        <p id={`${id}-h`} className="text-sm text-muted mt-1">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-e`} className="text-sm text-danger font-semibold mt-1">
          {error}
        </p>
      )}
    </div>
  );
}

export function Check({
  label,
  name,
  defaultChecked,
  value,
}: {
  label: React.ReactNode;
  name: string;
  defaultChecked?: boolean;
  value?: string;
}) {
  const id = useId();
  const error = useContext(FormContext).state?.fields?.[name];
  return (
    <div>
      <label className="flex items-start gap-3 py-2">
        <input
          type="checkbox"
          className="size-5 mt-0.5 shrink-0"
          name={name}
          value={value}
          defaultChecked={defaultChecked}
          aria-invalid={!!error}
          aria-describedby={error && id}
        />
        <span>{label}</span>
      </label>
      {error && (
        <p id={id} className="text-sm text-danger font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}

export function PdfField({
  label,
  name,
  hint,
  maxBytes,
  required,
}: {
  label: string;
  name: string;
  hint?: string;
  maxBytes: number;
  required?: boolean;
}) {
  const id = useId();
  const [problem, setProblem] = useState("");
  const serverError = useContext(FormContext).state?.fields?.[name];
  const error = problem || serverError;
  return (
    <div>
      <label htmlFor={id} className="block font-semibold mb-1">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type="file"
        required={required}
        accept="application/pdf,.pdf"
        className="input"
        aria-invalid={!!error}
        aria-describedby={`${id}-h ${id}-e`}
        onChange={(e) => {
          // Sunucu yeniden denetler; buradaki kontrol büyük dosyanın boşuna yüklenmesini önler.
          const tooBig = (e.target.files?.[0]?.size ?? 0) > maxBytes;
          setProblem(tooBig ? `Dosya çok büyük. En fazla ${maxBytes / 1024 / 1024} MB olabilir.` : "");
          if (tooBig) e.target.value = "";
        }}
      />
      <p id={`${id}-h`} className="text-sm text-muted mt-1">
        {hint}
      </p>
      <p id={`${id}-e`} className="text-sm text-danger font-semibold mt-1 empty:hidden">
        {error}
      </p>
    </div>
  );
}

/** Geri alınması zor işlemler için onay penceresi. */
export function ConfirmForm({
  action,
  trigger,
  title,
  text,
  confirm,
  danger,
  children,
}: {
  action: FormAction;
  trigger: string;
  title: string;
  text: string;
  confirm: string;
  danger?: boolean;
  children?: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        className={`btn ${danger ? "btn-danger" : "btn-plain"}`}
        onClick={() => dialog.current?.showModal()}
      >
        {trigger}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="sheet m-auto max-w-md text-ink text-left backdrop:bg-black/60"
      >
        <h2 id={titleId}>{title}</h2>
        <p className="my-3">{text}</p>
        <ActionForm action={action}>
          {children}
          <div className="flex flex-wrap gap-3">
            <Submit className={`btn ${danger ? "btn-danger" : "btn-primary"}`}>{confirm}</Submit>
            <button type="button" className="btn btn-plain" onClick={() => dialog.current?.close()}>
              Vazgeç
            </button>
          </div>
        </ActionForm>
      </dialog>
    </>
  );
}
