import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DEFAULT_STATE } from "../../app/appState";
import { MODELS } from "../../domain/models";
import ModelsView from "./ModelsView";

it("orders models by compute and name and focuses the selected details", () => {
  const update = vi.fn();
  const { container } = render(
    <ModelsView state={{ ...DEFAULT_STATE, period: "all" }} update={update} />,
  );
  const sorting = screen.getByLabelText("Sortierung");
  const names = () =>
    Array.from(container.querySelectorAll(".model-list strong"), (item) => item.textContent);
  fireEvent.change(sorting, { target: { value: "compute" } });
  const max = Math.max(...MODELS.map((model) => model.compute ?? 0));
  expect(MODELS.filter((model) => model.compute === max).map((model) => model.name)).toContain(
    names()[0],
  );
  fireEvent.change(sorting, { target: { value: "name" } });
  const sorted = names();
  expect(sorted).toEqual([...sorted].sort((a, b) => a.localeCompare(b, "de", { numeric: true })));
  const details = container.querySelector<HTMLElement>("#model-selection");
  const list = container.querySelector<HTMLElement>(".model-list");
  if (!details || !list) throw new Error("Missing model directory");
  const scroll = vi.fn();
  details.scrollIntoView = scroll;
  const first = within(list).getAllByRole("button")[0];
  if (!first) throw new Error("Missing model");
  fireEvent.click(first);
  expect(update).toHaveBeenLastCalledWith({ model: sorted[0] });
  expect(details).toHaveFocus();
  expect(scroll).toHaveBeenCalledWith({ block: "center" });
});

it("changes the period and clears both the query and the URL filters", () => {
  const update = vi.fn();
  render(<ModelsView state={{ ...DEFAULT_STATE, period: "all" }} update={update} />);
  fireEvent.click(screen.getByText("Seit 2010"));
  expect(update).toHaveBeenCalledWith({ period: "recent" });
  const search = screen.getByPlaceholderText("Modell oder Firma suchen");
  fireEvent.change(search, { target: { value: "missing-model-xyz" } });
  expect(screen.getByText(/Kein Modell gefunden/)).toBeVisible();
  fireEvent.click(screen.getByText("Alle Filter zurücksetzen"));
  expect(search).toHaveValue("");
  expect(update).toHaveBeenLastCalledWith({ area: null, period: "all" });
});
