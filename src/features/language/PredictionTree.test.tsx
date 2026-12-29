import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OPENING } from "../../domain/language/claims";
import { PredictionTree } from "./PredictionTree";

it("connects the original words and the continuation to their model indices", () => {
  const opening = OPENING.find(({ era }) => era === "2017");
  if (!opening) throw new Error("Missing transformer example");
  const onEdit = vi.fn();
  const onPick = vi.fn();
  const { container } = render(
    <PredictionTree
      tree={opening.tree}
      influence={opening.influence}
      editable={[12, 13]}
      picked={-1}
      paused
      popup={null}
      onDismiss={vi.fn()}
      onEdit={onEdit}
      onPick={onPick}
    />,
  );
  expect(screen.getByText("im blauen Fass")).toBeInTheDocument();
  fireEvent.click(screen.getByText("blaue"));
  expect(onEdit).toHaveBeenCalledWith(12, 0, 0);
  const node = opening.tree.nodes.findIndex(({ word }) => word === "Sonne");
  const branch = container.querySelector('.prediction-targets [data-node="' + String(node) + '"]');
  if (!branch) throw new Error("Missing continuation");
  fireEvent.pointerOver(branch);
  expect(screen.getByText(/Am Morgen scheint die Sonne/)).toBeInTheDocument();
  fireEvent.click(branch);
  expect(onPick).toHaveBeenCalledWith(node);
});
