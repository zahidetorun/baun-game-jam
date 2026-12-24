"use client";
import { useState } from "react";
import { ImageUpload } from "./upload";

/** Her yüklemede yeni bir alan açar; en fazla `max` görsel. */
export function ShotUploads({ max }: { max: number }) {
  const [count, setCount] = useState(1);
  return (
    <>
      {Array.from({ length: Math.min(count, max) }, (_, i) => (
        <ImageUpload
          key={i}
          label={`Ekran görüntüsü ekle${i ? ` (${i + 1})` : ""}`}
          name="shots"
          onUploaded={() => setCount((c) => Math.max(c, i + 2))}
        />
      ))}
    </>
  );
}
