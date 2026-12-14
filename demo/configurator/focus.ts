// Tab order for the non-modal side panel. The panel is portalled to the end
// of the page, but it belongs right after the button that opened it, like a
// disclosure: Shift+Tab from its first control goes back to that button, and
// Tab past its last control goes on to whatever follows the button.

const CANDIDATES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]';

/**
 * An element's tab index. While focus is outside the panel, Base UI parks the
 * panel's controls at -1 (so the page's own Tab order skips the portal) and
 * keeps the real value in data-tabindex ("" for none).
 */
function tabIndexOf(el: HTMLElement): number {
  const parked = el.getAttribute("data-tabindex");
  if (parked === null) return el.tabIndex;
  return parked === "" ? 0 : Number(parked);
}

/** Elements Tab stops on inside `root`, in order. A radio group is one stop: its checked radio, or its first. */
export function tabbables(root: ParentNode, skip?: Element | null): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CANDIDATES)].filter((el) => {
    if (tabIndexOf(el) < 0 || skip?.contains(el)) return false;
    // Base UI's focus guards and anything inert or hidden.
    if (el.hasAttribute("data-base-ui-focus-guard") || el.closest("[inert], [hidden]")) return false;
    if (el.getClientRects().length === 0 || getComputedStyle(el).visibility === "hidden") return false;
    if (el instanceof HTMLInputElement && el.type === "radio" && el.name) {
      const group = [...el.ownerDocument.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(el.name)}"]`)];
      const checked = group.find((radio) => radio.checked);
      return (checked ?? group[0]) === el;
    }
    return true;
  });
}

/** The first stop after `anchor` in the page, outside `skip` (the panel). */
export function nextTabbableAfter(anchor: Element, skip: Element | null): HTMLElement | undefined {
  return tabbables(anchor.ownerDocument.body, skip).find(
    (el) => !anchor.contains(el) && Boolean(anchor.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
  );
}
