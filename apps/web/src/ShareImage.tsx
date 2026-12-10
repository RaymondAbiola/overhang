import { useState } from "react";
import type { ShareCard } from "./share-data";

export default function ShareImage({ card }: { card: ShareCard | null }) {
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "error">(
    "idle",
  );
  if (!card) return null;
  const save = async () => {
    setStatus("busy");
    try {
      const { downloadShare } = await import("./share-export");
      await downloadShare(card);
      setStatus("done");
    } catch {
      setStatus("error");
    }
  };
  return (
    <div className="share-image-action">
      <button
        type="button"
        className="button secondary"
        disabled={status === "busy"}
        onClick={() => void save()}
      >
        {status === "busy" ? "Preparing PNG…" : "Download share image"}
      </button>
      <span role="status">
        {status === "error"
          ? "Couldn’t create the image. Try again or reload the page. No file was downloaded."
          : status === "done"
            ? "PNG downloaded · 1200 × 630"
            : ""}
      </span>
    </div>
  );
}
