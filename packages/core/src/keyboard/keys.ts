/** Kısayol tanımı: "k", "Shift+ArrowRight", "Ctrl+Alt+p", "Space". */
export interface KeySpec {
    key: string;
    shift: boolean | null;
    alt: boolean;
    ctrl: boolean;
    meta: boolean;
}

export function parseKey(spec: string): KeySpec {
    const parts = spec.split('+');
    // "Shift++" gibi: son parça boşsa tuş "+".
    let key = (parts.pop() || '+').toLowerCase();
    if (key === 'space' || key === 'spacebar') key = ' ';
    const mods = parts.map((p) => p.toLowerCase());
    const letter = /^[a-z]$/.test(key);
    return { key, shift: mods.includes('shift') ? true : letter ? false : null, alt: mods.includes('alt'), ctrl: mods.includes('ctrl') || mods.includes('control'), meta: mods.includes('meta') || mods.includes('cmd') };
}

export function matchesKey(spec: KeySpec, e: KeyboardEvent): boolean {
    return (
        e.key.toLowerCase() === spec.key &&
        e.altKey === spec.alt &&
        e.ctrlKey === spec.ctrl &&
        e.metaKey === spec.meta &&
        (spec.shift === null || e.shiftKey === spec.shift)
    );
}

const NAMES: Record<string, string> = { ' ': 'Space', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', home: 'Home', end: 'End' };

/** Ekranda gösterilecek ad: "k" → "K", " " → "Space", "ArrowLeft" → "←". */
export function keyLabel(spec: string): string {
    const parts = spec.split('+');
    const key = parts.pop() || '+';
    const lower = key.toLowerCase();
    const name = NAMES[lower === 'spacebar' || lower === 'space' ? ' ' : lower] ?? (key.length === 1 ? key.toUpperCase() : key);
    return [...parts, name].join('+');
}

/** aria-keyshortcuts değeri: "k" → "K", " " → "Space", "Shift+ArrowRight" aynen. */
export function ariaKey(spec: string): string {
    const parts = spec.split('+');
    const key = parts.pop() || '+';
    const name = key === ' ' || /^space(bar)?$/i.test(key) ? 'Space' : key.length === 1 ? key.toUpperCase() : key;
    return [...parts.map((p) => p[0]!.toUpperCase() + p.slice(1).toLowerCase()), name].join('+');
}

/** Butona tooltip pill'i (harf tercih edilir) ve aria-keyshortcuts yazar; tuş yoksa ikisini de kaldırır. */
export function applyShortcut(btn: HTMLElement, keys: string[]): void {
    if (!keys.length) {
        delete btn.dataset.shortcut;
        btn.removeAttribute('aria-keyshortcuts');
        return;
    }
    btn.dataset.shortcut = keyLabel(keys.find((k) => /^[a-z]$/i.test(k)) ?? keys[0]!);
    btn.setAttribute('aria-keyshortcuts', keys.map(ariaKey).join(' '));
}
