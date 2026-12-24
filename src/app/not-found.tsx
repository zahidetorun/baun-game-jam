import Link from "next/link";
export default function NotFound() {
  return (
    <div className="m-auto p-8 text-center">
      <h1 className="mb-3">Bu sayfa bulunamadı</h1>
      <p className="mb-5">Adres yanlış olabilir veya bu sayfayı görme yetkiniz olmayabilir.</p>
      <Link className="link" href="/">
        Ana sayfaya dön
      </Link>
    </div>
  );
}
