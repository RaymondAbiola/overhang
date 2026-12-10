import { createContext, useContext, useState } from "react";
import type { ComponentProps } from "react";
import { viewHash } from "./view-state";
import type { ViewState } from "./view-state";

export const ViewContext = createContext<{
  state: ViewState;
  path: string;
  update: (patch: Partial<ViewState>) => void;
} | null>(null);

export function useViewState() {
  const value = useContext(ViewContext);
  if (!value) throw new Error("View state is required.");
  return value;
}

export function ViewLink({ href, ...props }: ComponentProps<"a">) {
  const { state } = useViewState();
  return (
    <a
      {...props}
      href={href?.startsWith("#/") ? viewHash(href.slice(1), state) : href}
    />
  );
}

export function CopyLink({ day }: { day?: number }) {
  const { state, path, update } = useViewState();
  const [result, setResult] = useState<{ url: string; copied: boolean } | null>(
    null,
  );
  const hash = viewHash(path, day == null ? state : { ...state, day });
  const url = new URL(window.location.href);
  url.hash = hash;
  const link = url.href;
  const current = result?.url === link ? result : null;
  const copy = async () => {
    if (day != null) update({ day });
    try {
      await navigator.clipboard.writeText(link);
      setResult({ url: link, copied: true });
    } catch {
      setResult({ url: link, copied: false });
    }
  };
  return (
    <div className="copy-view-link">
      <button
        className="button secondary"
        type="button"
        onClick={() => void copy()}
      >
        Copy link
      </button>
      <span className="copy-link-status" role="status">
        {current
          ? current.copied
            ? "Link copied"
            : "Couldn’t copy. Select the link below."
          : ""}
      </span>
      {current && !current.copied && (
        <input
          aria-label="Link to this view"
          readOnly
          value={link}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
