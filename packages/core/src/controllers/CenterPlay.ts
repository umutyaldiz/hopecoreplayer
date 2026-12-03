import { createIcon } from '../icons/Icon';
import { replayAnim } from '../utils/anim';

export interface CenterPlayContext {
    videoArea: HTMLElement;
    label: string;
    /** Tıklama; `onChip` = yuvarlak butonun kendisine mi (yoksa etrafındaki boş alana mı). */
    onClick(e: MouseEvent, onChip: boolean): void;
    /** Dar düzende yerleşim için ölçülen kontrol çubuğu parçaları. */
    seekBar(): HTMLElement;
    bottomRow(): HTMLElement;
    topBar(): HTMLElement;
}

/** Ortadaki büyük oynat butonu + oynatınca beliren ikon. */
export class CenterPlay {
    readonly el: HTMLButtonElement;
    private readonly flashEl: HTMLDivElement;
    private readonly observer: ResizeObserver;

    constructor(private readonly ctx: CenterPlayContext) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('part', 'center-play-button');
        btn.setAttribute('aria-label', ctx.label);
        // Tıklama alanı tüm video alanı; görsel olarak yalnızca ortadaki yuvarlak buton.
        btn.className =
            'hp-center-play hp:absolute hp:inset-0 hp:flex hp:items-center hp:justify-center hp:bg-transparent hp:border-0 hp:cursor-pointer hp:text-on-surface hp:transition-opacity';
        const chip = document.createElement('span');
        chip.className = 'hp-chip hp:flex hp:items-center hp:justify-center hp:w-16 hp:h-16';
        // .hp-chip'in --hp-chip-radius'u rounded-full'u ezer — tam daire için inline.
        chip.style.borderRadius = '9999px';
        chip.appendChild(createIcon('play', 'hp:text-2xl'));
        btn.appendChild(chip);
        btn.addEventListener('click', (e) => ctx.onClick(e, e.composedPath().includes(chip)));
        ctx.videoArea.appendChild(btn);
        this.el = btn;

        // İzleyici oynatınca ortada büyüyüp sönen ikon (duraklatınca buton zaten "pop" ile gelir).
        this.flashEl = document.createElement('div');
        this.flashEl.className = 'hp-flash';
        this.flashEl.setAttribute('part', 'play-flash');
        this.flashEl.setAttribute('aria-hidden', 'true');
        const flashChip = document.createElement('span');
        flashChip.className = 'hp-chip';
        flashChip.appendChild(createIcon('play'));
        this.flashEl.appendChild(flashChip);
        ctx.videoArea.appendChild(this.flashEl);

        // Kompakt düzen ControlBar'ın kendi ResizeObserver'ında değişiyor — bir kare sonra ölç.
        this.observer = new ResizeObserver(() => requestAnimationFrame(() => this.layout()));
        this.observer.observe(ctx.videoArea);
    }

    /** Göster / gizle; `pop` ile gelirken animasyon oynar. */
    setShown(shown: boolean, pop = false): void {
        this.el.style.opacity = shown ? '1' : '0';
        this.el.style.pointerEvents = shown ? 'auto' : 'none';
        if (shown && pop) replayAnim(this.el);
    }

    flash(): void {
        replayAnim(this.flashEl);
    }

    setLabel(label: string): void {
        this.el.setAttribute('aria-label', label);
    }

    /** Boyutu değişince yerleşimi yeniden hesaplanacak öğe. */
    observe(el: Element): void {
        this.observer.observe(el);
    }

    disconnect(): void {
        this.observer.disconnect();
    }

    /**
     * Dar player'da seek bar ortadaki butonun içinden geçiyordu — buton seek bar'ın üstündeki boş
     * alanın ortasına alınır, sığmazsa küçülür (en az 40px).
     */
    layout(): void {
        const { ctx } = this;
        const area = ctx.videoArea;
        const areaRect = area.getBoundingClientRect();
        const seekRect = ctx.seekBar().getBoundingClientRect();
        const reset = (): void => {
            area.removeAttribute('data-center-play-shifted');
            area.style.removeProperty('--hp-center-play-size');
            area.style.removeProperty('--hp-center-play-shift');
            area.style.removeProperty('--hp-center-play-shift-x');
        };
        if (!areaRect.height || !seekRect.height || !area.hasAttribute('data-compact')) return reset();
        const pos = centerPlayLayout(
            areaRect,
            ctx.bottomRow().getBoundingClientRect().top - areaRect.top - 8,
            ctx.topBar().getBoundingClientRect()
        );
        if (!pos) return reset();
        area.setAttribute('data-center-play-shifted', '');
        area.style.setProperty('--hp-center-play-shift-x', `${pos.shiftX}px`);
        area.style.setProperty('--hp-center-play-size', `${pos.size}px`);
        area.style.setProperty('--hp-center-play-shift', `${pos.shift}px`);
    }
}

type Rect = Pick<DOMRect, 'top' | 'left' | 'width' | 'height' | 'bottom'>;

/** Dar düzende butonun boyutu ve kayması; ortada sığıyorsa null. `freeBottom` = buton satırının üstü (alana göre). */
export function centerPlayLayout(area: Rect, freeBottom: number, top: Rect): { size: number; shift: number; shiftX: number } | null {
    const fullSize = 64;
    if (area.height / 2 + fullSize / 2 <= freeBottom) return null;
    const size = Math.max(40, Math.min(56, freeBottom - 12));
    // Seek bar'ın hemen üstü — görsel merkeze olabildiğince yakın.
    const centerY = Math.max(size / 2 + 6, freeBottom - size / 2);
    const shift = Math.round(centerY - area.height / 2);
    // En dar ekranda buton üst bara değebiliyor — o zaman üst barın soluna kaydır.
    let shiftX = 0;
    if (top.width > 0 && centerY - size / 2 < top.bottom - area.top) {
        const maxCenterX = top.left - area.left - 8 - size / 2;
        if (area.width / 2 > maxCenterX) shiftX = Math.round(Math.max(size / 2 + 8, maxCenterX) - area.width / 2);
    }
    return { size, shift, shiftX };
}
