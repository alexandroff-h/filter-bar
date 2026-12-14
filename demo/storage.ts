// localStorage with a memory of this visit, so a choice holds even where
// storage is blocked (private mode) or full. Shared by the mode and config stores.

const memory = new Map<string, string | null>();

export function stored(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function store(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or storage full: the choice still applies for this visit.
  }
}

/** Another tab changed a key (null: cleared everything): read it from storage again. */
export function forgetMemory(key: string | null) {
  if (key === null) memory.clear();
  else memory.delete(key);
}

/**
 * Every colour changes in the same frame. Without this, parts with a hover
 * or press transition would fade to the new colours while the rest snap.
 */
export function withoutTransitions(change: () => void) {
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(style);
  change();
  // Apply the new colours while transitions are off, then turn them back on.
  void window.getComputedStyle(document.body).color;
  setTimeout(() => style.remove(), 1);
}
