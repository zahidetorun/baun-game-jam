/** Tutarlar kuruş olarak saklanır; ondalık yuvarlama hatası olmaz. */
export const formatMoney = (kurus: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(kurus / 100);
export const formatMinutes = (m: number) => `${Math.floor(m / 60)} sa${m % 60 ? ` ${m % 60} dk` : ""}`;
