/**
 * Shadow root stilleri. Ana sayfada her CSS bir kez ayrıştırılıp tüm player'larda paylaşılır (adoptedStyleSheets):
 * WebKit aynı `<style>` metnini her shadow root'ta yeniden ayrıştırıyor (40 player: ~195 → ~17 ms). Başka pencerede
 * (Document PiP) ya da desteklemeyen tarayıcıda `<style>` kullanılır. Sıra korunur: ana stil önce, eklentiler ardından.
 */

/** id → CSS metni (PiP penceresine kopyalamak için). */
const cssById = new Map<string, string>();
/** id → paylaşılan sayfa (yalnızca ana pencere). */
const sheets = new Map<string, CSSStyleSheet>();
/** Kökte paylaşılan sayfayla eklenmiş id'ler. */
const adopted = new WeakMap<Node, Set<string>>();

function canAdopt(root: ShadowRoot): boolean {
    return root.ownerDocument === document && 'adoptedStyleSheets' in root && typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype;
}

function sharedSheet(id: string, css: string): CSSStyleSheet {
    let sheet = sheets.get(id);
    if (!sheet) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        sheets.set(id, sheet);
    }
    return sheet;
}

function hasStyle(parent: ParentNode, id: string): boolean {
    return !!adopted.get(parent as Node)?.has(id) || !!parent.querySelector(`style[data-hp-style="${id}"]`);
}

/** `css`'i `parent`'a (shadow root ya da `<head>`) bir kez ekler. */
function addStyle(parent: ParentNode, id: string, css: string): void {
    cssById.set(id, css);
    if (hasStyle(parent, id)) return;
    if ('host' in parent && canAdopt(parent as ShadowRoot)) {
        try {
            const root = parent as ShadowRoot;
            root.adoptedStyleSheets = [...root.adoptedStyleSheets, sharedSheet(id, css)];
            const ids = adopted.get(root) ?? new Set<string>();
            ids.add(id);
            adopted.set(root, ids);
            return;
        } catch {
            /* ör. eleman başka belgeye taşındı — <style>'a düş */
        }
    }
    const style = ((parent as Node).ownerDocument ?? document).createElement('style');
    style.setAttribute('data-hp-style', id);
    style.textContent = css;
    parent.appendChild(style);
}

/** Player'ın ana stilini shadow root'a ekler. */
export function adoptRootStyle(root: ShadowRoot, css: string): void {
    addStyle(root, 'hp-root', css);
}

/** Eklenti CSS'ini elemanın kökündeki shadow root'a bir kez ekler — stiller ana pakete girmez. */
export function adoptStyle(el: Node, id: string, css: string): void {
    const root = el.getRootNode() as ShadowRoot | Document;
    // instanceof ShadowRoot başka pencerede (Document PiP) yanlış döner — host ile ayırt edilir.
    const parent: ParentNode | null = 'host' in root ? root : (root as Document).head;
    if (parent) addStyle(parent, id, css);
}

/** `from` kökündeki eklenti stillerinden `to`'da olmayanları kopyalar (Document PiP penceresine gidiş / dönüş). */
export function copyAdoptedStyles(from: ParentNode, to: ParentNode): void {
    const ids = new Set(adopted.get(from as Node));
    for (const style of Array.from(from.querySelectorAll('style[data-hp-style]'))) ids.add(style.getAttribute('data-hp-style')!);
    // Ana stil PiP'e ayrıca veriliyor (DocumentPip `css`).
    ids.delete('hp-root');
    for (const id of ids) {
        const css = cssById.get(id);
        if (css !== undefined) addStyle(to, id, css);
    }
}
