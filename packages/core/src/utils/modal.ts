/**
 * Modal diyalog açıkken player'ın geri kalanı `inert` olur (odak / tık / ekran okuyucu arkaya geçmez).
 * Diyalog DOM'dan çıkınca kendiliğinden geri alınır; dönen fonksiyon da erken geri alır.
 */
export function makeModal(dialog: HTMLElement): () => void {
    const marked: Element[] = [];
    let node: Element = dialog;
    while (node.parentElement) {
        for (const sib of node.parentElement.children) {
            if (sib === node || sib.hasAttribute('inert') || sib.localName === 'style') continue;
            sib.setAttribute('inert', '');
            marked.push(sib);
        }
        node = node.parentElement;
    }
    const root = dialog.getRootNode();
    let observer: MutationObserver | null = null;
    const release = (): void => {
        observer?.disconnect();
        observer = null;
        for (const el of marked.splice(0)) el.removeAttribute('inert');
    };
    observer = new MutationObserver(() => {
        if (!dialog.isConnected) release();
    });
    observer.observe(root, { childList: true, subtree: true });
    return release;
}
