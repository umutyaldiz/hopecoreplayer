/** Köşeye yapışma / yerine dönme geçişi: eski yerden yeni yere kayarak ve ölçeklenerek (FLIP). */
const DURATION_MS = 320;
const EASING = 'cubic-bezier(.2,.8,.2,1)';

const inView = (r: DOMRect): boolean => r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;

/** Süren geçiş: iptal edilince inline stiller hemen geri yüklenir (cancel olayı geç gelir). */
const running = new WeakMap<HTMLElement, { anim: Animation; restore: () => void }>();

/** `from`: değişiklikten önceki dikdörtgen; çağrı değişiklikten hemen sonra yapılır. */
export function flyFrom(el: HTMLElement, from: DOMRect): void {
    const cur = running.get(el);
    if (cur) {
        running.delete(el);
        cur.restore();
        cur.anim.cancel();
    }
    if (typeof el.animate !== 'function') return;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = el.getBoundingClientRect();
    // Hedef ekranda değilse (ör. kapatıldı, yeri yukarıda kaldı) anında.
    if (!inView(to)) return;
    const frames: Keyframe[] = inView(from)
        ? [
              { transformOrigin: '0 0', translate: `${from.left - to.left}px ${from.top - to.top}px`, scale: `${from.width / to.width} ${from.height / to.height}` },
              { transformOrigin: '0 0', translate: '0 0', scale: '1' },
          ]
        : // Eski yer çoktan ekran dışında (hızlı kaydırma): ekranı boydan boya geçmesin, yerinde süzülerek belirir.
          [
              { opacity: 0, translate: '0 16px' },
              { opacity: 1, translate: '0 0' },
          ];
    // Akıştaki yerine dönerken sayfa içeriğinin altında kalmasın.
    const s = el.style;
    const prev: [string, string] = [s.position, s.zIndex];
    if (getComputedStyle(el).position === 'static') s.position = 'relative';
    if (!s.zIndex) s.zIndex = '2147483000';
    const anim = el.animate(frames, { duration: DURATION_MS, easing: EASING });
    const restore = (): void => {
        [s.position, s.zIndex] = prev;
    };
    running.set(el, { anim, restore });
    anim.addEventListener('finish', () => {
        if (running.get(el)?.anim !== anim) return;
        running.delete(el);
        restore();
    });
}
