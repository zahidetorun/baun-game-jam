/** Büyük başlık: *yıldız* arasındaki bölüm vurgu renginde. Kaydırdıkça sözcükler sırayla aydınlanır (yalnızca CSS). */
export function Headline({
  id,
  text,
  as: Tag = "h2",
  className = "",
  reveal = true,
}: {
  id?: string;
  text: string;
  as?: "h1" | "h2";
  className?: string;
  reveal?: boolean;
}) {
  const words = text.split("*").flatMap((part, i) =>
    part
      .split(" ")
      .filter(Boolean)
      .map((word) => ({ word, accent: i % 2 === 1 })),
  );
  return (
    <Tag id={id} className={`headline ${className}`}>
      {words.map((w, i) => (
        <span key={i}>
          <span
            className={`${reveal ? "reveal" : ""} ${w.accent ? "text-brand" : ""}`}
            style={{ "--i": i } as React.CSSProperties}
          >
            {w.word}
          </span>
          {i < words.length - 1 && " "}
        </span>
      ))}
    </Tag>
  );
}
