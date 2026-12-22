/** Move to the selected detail only when the layout puts it below the list. */
export function focusStackedDetail(panel: HTMLElement): void {
  const list = panel.previousElementSibling;
  if (!list || panel.getBoundingClientRect().top < list.getBoundingClientRect().bottom) return;
  if (!panel.getClientRects().length) return;
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'start' });
}
