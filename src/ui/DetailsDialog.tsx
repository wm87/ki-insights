import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

interface DetailsDialogProps {
  readonly title: string;
  readonly isOpen: boolean;
  /** Called however it was closed: with Escape, with the button or with a click beside it. */
  readonly onClose: () => void;
  /** Paragraphs, lists, tables. Only there while the dialog is open. */
  readonly children: ReactNode;
}

/**
 * A sheet to read in front of the night. It follows the light or dark mode that the visitor has
 * chosen, unlike the stage behind it. The browser keeps the focus inside and gives it back at the
 * end, so the element has to stay in the page while it closes. For tests, see `stubDialogs`.
 */
export function DetailsDialog({ title, isOpen, onClose, children }: DetailsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return undefined;
    dialog.showModal();
    // What fills the dialog is a child of it, so only the area around it is the dialog itself.
    const closeBeside = ({ target }: MouseEvent) => {
      if (target === dialog) dialog.close();
    };
    dialog.addEventListener("click", closeBeside);
    return () => {
      dialog.removeEventListener("click", closeBeside);
      dialog.close();
    };
  }, [isOpen]);

  return (
    <dialog aria-labelledby={titleId} className="details-dialog" onClose={onClose} ref={dialogRef}>
      {isOpen && (
        <div className="details-sheet">
          <header>
            <h3 id={titleId}>{title}</h3>
            <button
              aria-label="Schließen"
              className="icon-button"
              onClick={() => {
                dialogRef.current?.close();
              }}
              type="button"
            >
              <X aria-hidden size={20} />
            </button>
          </header>
          <div className="details-text">{children}</div>
        </div>
      )}
    </dialog>
  );
}
