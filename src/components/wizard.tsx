"use client";
import { Children, useContext, useEffect, useId, useRef, useState } from "react";
import { FormContext, Submit } from "./form";

/**
 * Uzun formu adımlara böler. Bütün alanlar hep formdadır; geçiş yaparken yazılanlar kaybolmaz.
 * Sunucu bir alanı reddederse o alanın adımı kendiliğinden açılır.
 */
export function Wizard({ steps, submit, children }: { steps: string[]; submit: string; children: React.ReactNode }) {
  const [step, setStep] = useState(0),
    [missing, setMissing] = useState(""),
    box = useRef<HTMLDivElement>(null),
    { state } = useContext(FormContext),
    panes = Children.toArray(children),
    last = steps.length - 1;
  useEffect(() => {
    if (!state || state.ok) return;
    const bad = box.current?.querySelector<HTMLElement>("[aria-invalid=true]"),
      pane = bad?.closest<HTMLElement>("[data-pane]");
    if (pane) {
      setStep(Number(pane.dataset.pane));
      requestAnimationFrame(() => bad!.focus());
    }
  }, [state]);
  function go(target: number) {
    if (target > step) {
      const empty = [
        ...box.current!.querySelectorAll<HTMLInputElement>(`[data-pane="${step}"] :is(input, select, textarea)`),
      ].find((e) => e.required && !e.checkValidity() && (e.type !== "file" || !e.files?.length));
      if (empty) {
        setMissing(
          `${empty.closest("fieldset")?.querySelector("legend")?.textContent ?? empty.labels?.[0]?.textContent ?? "Bir alan"}: doldurun.`,
        );
        empty.focus();
        return;
      }
    }
    setMissing("");
    setStep(target);
    box.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  return (
    <div ref={box} className="scroll-mt-20">
      <ol className="grid gap-2 mb-7" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined}>
            <button type="button" className="w-full text-left min-h-11" disabled={i > step} onClick={() => go(i)}>
              <span aria-hidden="true" className={`block h-2 mb-2 ${i <= step ? "bg-brand" : "bg-line"}`} />
              <span className={`text-sm font-semibold ${i === step ? "text-ink" : "text-muted"}`}>
                <span className="max-sm:sr-only">{i + 1}. </span>
                {s}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {panes.map((pane, i) => (
        <div key={i} data-pane={i} hidden={i !== step}>
          {pane}
        </div>
      ))}
      <p role="alert" className="mt-4 font-semibold text-danger empty:hidden">
        {missing}
      </p>
      <div className="mt-6 flex justify-between gap-3">
        {step > 0 ? (
          <button type="button" className="btn btn-plain" onClick={() => go(step - 1)}>
            Geri
          </button>
        ) : (
          <span />
        )}
        {step < last ? (
          <button key="next" type="button" className="btn btn-primary" onClick={() => go(step + 1)}>
            Devam et
          </button>
        ) : (
          <Submit key="send">{submit}</Submit>
        )}
      </div>
    </div>
  );
}

/** Son adımda formdaki değerleri gönderilmeden önce gösterir. */
export function Review({ fields }: { fields: Record<string, string> }) {
  const ref = useRef<HTMLDListElement>(null),
    [values, setValues] = useState<[string, string][]>([]);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () =>
      setValues(
        Object.entries(fields).map(([name, label]) => {
          const el = form.elements.namedItem(name);
          const text =
            el instanceof HTMLSelectElement
              ? el.selectedOptions[0]?.value
                ? el.selectedOptions[0].text
                : ""
              : el instanceof RadioNodeList
                ? (form.querySelector<HTMLInputElement>(`[name="${name}"]:checked`)?.dataset.label ?? "")
                : el instanceof HTMLInputElement
                  ? el.type === "file"
                    ? (el.files?.[0]?.name ?? "Yüklü dosya")
                    : el.value
                  : "";
          return [label, text || "Boş"];
        }),
      );
    read();
    form.addEventListener("change", read);
    form.addEventListener("input", read);
    return () => {
      form.removeEventListener("change", read);
      form.removeEventListener("input", read);
    };
  }, [fields]);
  return (
    <dl ref={ref} className="grid gap-x-8 gap-y-3 sm:grid-cols-2 rounded-lg border border-line p-4">
      {values.map(([k, v]) => (
        <div key={k}>
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="font-medium break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Choice({
  label,
  name,
  options,
  defaultValue,
}: {
  label: string;
  name: string;
  options: Record<string, [string, string]>;
  defaultValue?: string;
}) {
  const id = useId(),
    error = useContext(FormContext).state?.fields?.[name];
  return (
    <fieldset>
      <legend className="font-semibold mb-2">{label}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(options).map(([value, [title, note]]) => (
          <label
            key={value}
            className="flex gap-3 rounded-lg border border-field p-4 cursor-pointer hover:bg-raised has-checked:border-brand has-checked:bg-tint has-focus-visible:outline-2 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name={name}
              value={value}
              data-label={title}
              defaultChecked={defaultValue === value}
              required
              aria-invalid={!!error}
              aria-describedby={error && id}
              className="mt-1 accent-[var(--brand)]"
            />
            <span>
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm text-muted">{note}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={id} className="mt-1 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
