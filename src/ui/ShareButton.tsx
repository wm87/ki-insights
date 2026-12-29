import { Check, Share2 } from "lucide-react";
import { useEffect, useState } from "react";

const COPIED_MS = 2500;

/** Uses the share menu of the device, or copies the link where there is none. */
export function ShareButton() {
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return undefined;
    const timer = setTimeout(() => {
      setIsCopied(false);
    }, COPIED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isCopied]);

  const share = async () => {
    const url = window.location.href;
    try {
      if ("share" in navigator && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: document.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setIsCopied(true);
    } catch {
      // Somebody closed the menu or forbids the clipboard. The address bar still has the link.
    }
  };

  return (
    <button
      className="button"
      onClick={() => {
        void share();
      }}
      type="button"
    >
      {isCopied ? <Check aria-hidden size={16} /> : <Share2 aria-hidden size={16} />}
      <span aria-live="polite">{isCopied ? "Link kopiert" : "Teilen"}</span>
    </button>
  );
}
