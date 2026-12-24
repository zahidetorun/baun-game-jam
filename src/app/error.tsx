"use client";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="m-auto p-8 text-center">
      <h1 className="mb-3">Sayfa yüklenemedi</h1>
      <p className="mb-5">Yeniden deneyin. Sürerse yöneticinize şu kodu iletin: {error.digest ?? "yok"}</p>
      <button className="btn btn-primary" onClick={reset}>
        Yeniden dene
      </button>
    </div>
  );
}
