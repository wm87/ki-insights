import { List, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { DetailsDialog } from "./DetailsDialog";

interface Chapter {
  readonly label: string;
  readonly title: string;
  readonly hint?: string;
}
interface Props {
  readonly title: string;
  readonly items: readonly Chapter[];
  readonly index: number;
  readonly onChoose: (index: number) => void;
  readonly onOpen?: () => void;
}

export function ChapterMenu({ title, items, index, onChoose, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="chapter-index"
        aria-haspopup="dialog"
        type="button"
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      >
        <List aria-hidden size={18} />
        <span>{title}</span>{" "}
        <b>
          {String(index + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
        </b>
      </button>
      <DetailsDialog
        isOpen={open}
        title={title}
        onClose={() => {
          setOpen(false);
        }}
      >
        <ol className="chapter-directory">
          {items.map(({ label, title: heading, hint }, i) => (
            <li key={heading}>
              <button
                type="button"
                aria-current={index === i ? "step" : undefined}
                onClick={() => {
                  setOpen(false);
                  onChoose(i);
                }}
              >
                <span>{label}</span>
                <strong>
                  {heading.startsWith(label + ": ") ? heading.slice(label.length + 2) : heading}
                  {hint && <small>{hint}</small>}
                </strong>
                <ArrowUpRight aria-hidden size={17} />
              </button>
            </li>
          ))}
        </ol>
      </DetailsDialog>
    </>
  );
}
