/** jsdom knows the element, but not how a dialog opens, closes and hands the focus back. */
export function stubDialogs(): void {
  let before: Element | null = null;
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      before = document.activeElement;
      this.setAttribute("open", "");
      this.querySelector<HTMLElement>("button, a, input")?.focus();
    },
    close(this: HTMLDialogElement) {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      if (before instanceof HTMLElement) before.focus();
      this.dispatchEvent(new Event("close"));
    },
  });
}
