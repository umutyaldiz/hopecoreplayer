// Ayarlar menüsünün çizimi (ana liste, kalite, altyazı, eklenti alt menüleri) — ana pakete girmez.
import { createIcon } from '../../icons/Icon';
import { LOCK_SVG, type SettingsMenu, type SettingsSubmenuDef } from '../../controls/SettingsMenu';

function iconEl(cls: string): HTMLElement {
    const i = document.createElement('i');
    i.className = `hp-icon ${cls}`;
    return i;
}

export const checkIcon = (): HTMLElement => iconEl('hp-icon-check');

/** Sabit kilit SVG'sinden düğüm (yalnızca kendi sabitimiz ayrıştırılır). */
function lockIcon(): Node {
    const t = document.createElement('template');
    t.innerHTML = LOCK_SVG;
    return t.content.firstElementChild ?? document.createTextNode('');
}

/** Satır: metinler textContent ile (manifest / eklenti etiketleri HTML olarak çalışmasın); ikonlar düğüm olarak. */
export function row(label: string, value: string | Node | Array<string | Node>, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
        'hp:flex hp:items-center hp:justify-between hp:gap-4 hp:w-full hp:px-3 hp:py-2 hp:text-left hp:bg-transparent hp:border-0 hp:cursor-pointer hp:text-on-surface hp:hover:bg-on-surface/10 hp:active:bg-on-surface/15';
    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'hp:text-on-surface-muted hp:text-xs hp:flex hp:items-center hp:gap-1';
    valueEl.append(...(Array.isArray(value) ? value : [value]));
    btn.append(labelEl, valueEl);
    btn.addEventListener('click', onClick);
    return btn;
}

export function backRow(menu: SettingsMenu, title: string, onBack: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
        'hp:flex hp:items-center hp:gap-2 hp:w-full hp:px-3 hp:py-2 hp:text-left hp:bg-transparent hp:border-0 hp:cursor-pointer hp:text-on-surface hp:font-medium hp:hover:bg-on-surface/10 hp:active:bg-on-surface/15';
    btn.appendChild(createIcon('chevron-left', 'hp:text-sm'));
    const span = document.createElement('span');
    span.textContent = title;
    btn.appendChild(span);
    btn.addEventListener('click', () => {
        menu.navBack = true;
        onBack();
    });
    return btn;
}

export function renderMain(menu: SettingsMenu): void {
    const { panel, labels, video } = menu;
    menu.beginRender('main');
    menu.currentPanel = 'main';
    panel.innerHTML = '';
    // `playbackRates: []` → hız satırı yok.
    if (menu.playbackRates.length) {
        panel.appendChild(row(labels.playbackSpeed, video.playbackRate === 1 ? labels.normal : `${video.playbackRate}x`, () => menu.showPanel('speed')));
    }
    if (menu.qualities.length > 0) {
        panel.appendChild(
            row(labels.quality, menu.activeQualityLabel, () => {
                menu.currentPanel = 'quality';
                renderQuality(menu);
            })
        );
    }
    if (menu.captions.length > 0) {
        panel.appendChild(
            row(labels.captions, menu.activeCaptionLabel, () => {
                menu.currentPanel = 'captions';
                renderCaptions(menu);
            })
        );
    }
    for (const def of menu.submenus) {
        panel.appendChild(
            row(def.title, def.getValueLabel(), () => {
                menu.currentPanel = `custom:${def.key}`;
                renderSubmenu(menu, def);
            })
        );
    }
    // Aç / kapa satırları: menü kapanmadan durumu değiştirip yeniden çizer.
    for (const toggle of [...menu.toggles.values(), ...(menu.qrResumeToggle ? [menu.qrResumeToggle] : [])]) {
        panel.appendChild(
            row(toggle.label, toggle.getValueLabel(), () => {
                toggle.onToggle();
                renderMain(menu);
            })
        );
    }
}

export function renderSubmenu(menu: SettingsMenu, def: SettingsSubmenuDef, parents: SettingsSubmenuDef[] = []): void {
    const { panel } = menu;
    menu.beginRender(`custom:${def.key}:${parents.length}`);
    panel.innerHTML = '';
    panel.appendChild(
        backRow(menu, def.title, () => {
            const parent = parents[parents.length - 1];
            if (parent) renderSubmenu(menu, parent, parents.slice(0, -1));
            else renderMain(menu);
        })
    );
    for (const item of def.getItems()) {
        const value = item.children ? iconEl('hp-icon-chevron-left hp-chevron-forward') : item.active ? checkIcon() : '';
        const r = row(item.label, item.value !== undefined ? (item.children ? [item.value, value] : item.value) : value, () => {
            if (item.children) {
                renderSubmenu(menu, item.children(), [...parents, def]);
                return;
            }
            item.onSelect();
            if (item.keepOpen) renderSubmenu(menu, def, parents);
            else menu.close();
        });
        panel.appendChild(r);
    }
}

export function renderQuality(menu: SettingsMenu): void {
    const { panel } = menu;
    menu.beginRender('quality');
    panel.innerHTML = '';
    panel.appendChild(backRow(menu, menu.labels.quality, () => renderMain(menu)));
    for (const q of menu.qualities) {
        const active = q.label === menu.activeQualityLabel;
        const r = row(q.label, q.locked ? lockIcon() : active ? checkIcon() : '', () => {
            q.onSelect();
            menu.close();
        });
        if (q.locked) r.setAttribute('data-locked', '');
        panel.appendChild(r);
    }
}

export function renderCaptions(menu: SettingsMenu): void {
    const { panel, labels } = menu;
    menu.beginRender('captions');
    panel.innerHTML = '';
    panel.appendChild(backRow(menu, labels.captions, () => renderMain(menu)));
    for (const c of menu.captions) {
        const active = c.label === menu.activeCaptionLabel;
        panel.appendChild(
            row(c.label, active ? checkIcon() : '', () => {
                c.onSelect();
                menu.close();
            })
        );
    }
    // Görünüm ayarları ayrı bir (3.) panelde — dil listesi sade kalsın. Altyazı KAPALIYKEN anlamsız, gizli.
    if (menu.captionAppearance && menu.activeCaptionLabel !== labels.captionsOff) {
        const divider = document.createElement('div');
        divider.className = 'hp:my-1 hp:border-t hp:border-on-surface/10';
        divider.setAttribute('role', 'separator');
        panel.appendChild(divider);
        panel.appendChild(row(labels.captionSettings, '', () => menu.showPanel('captions-settings')));
    }
}

/** Menü ile buton arası boşluk ve player kenarına bırakılan pay (px). */
const MENU_GAP_PX = 8;
const MENU_EDGE_PX = 8;
/** Panel yüksekliği: buton yanında bundan az yer varsa menü player kenarından açılır; üst sınır eski max-h-64. */
const MENU_MIN_HEIGHT_PX = 100;
const MENU_MAX_HEIGHT_PX = 256;

/**
 * Yön + yükseklik player'a göre: kompakt düzende (buton üst bardaysa) aşağı açılır; her iki yönde de
 * yükseklik player içinde kalan alanla sınırlı — küçük player'da menü dışarı taşmaz, kendi içinde kayar.
 */
export function fit(menu: SettingsMenu): void {
    const { el, panel, button } = menu;
    const area = el.closest('.video-area');
    if (!area) return;
    // İnce ses çubuğu (~80 px): menü player'ın içine sığmaz — sayfaya taşarak açılır (yukarı, yer yoksa aşağı).
    if ((el.getRootNode() as ShadowRoot).host?.hasAttribute('data-audio-compact')) {
        fitToViewport(menu);
        return;
    }
    const a = area.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const anchor = el.getBoundingClientRect();
    const drop = !!el.closest('.hp-top-bar');
    panel.toggleAttribute('data-drop', drop);
    // Düğme player'ın sol yarısındaysa (sağdan sola dil) panel sola hizalı açılır — dışarı taşmasın.
    panel.toggleAttribute('data-start', b.left + b.width / 2 < a.left + a.width / 2);
    Object.assign(panel.style, { top: '', bottom: '', marginTop: '', marginBottom: '' });
    fitX(menu, a.left, a.right);

    const content = panel.scrollHeight;
    const room = (drop ? a.bottom - b.bottom : b.top - a.top) - MENU_GAP_PX - MENU_EDGE_PX;
    if (content <= room || room >= MENU_MIN_HEIGHT_PX) {
        panel.style.maxHeight = `${Math.min(MENU_MAX_HEIGHT_PX, room)}px`;
        return;
    }
    // Butonun yanında yer yok (küçük player) — menü player'ın kenarından başlayıp tüm yüksekliği kullanır.
    panel.style.maxHeight = `${Math.min(MENU_MAX_HEIGHT_PX, a.height - 2 * MENU_EDGE_PX)}px`;
    if (drop) Object.assign(panel.style, { top: offset(panel, 'top', a.top + MENU_EDGE_PX - anchor.top), marginTop: '0' });
    else Object.assign(panel.style, { bottom: offset(panel, 'bottom', anchor.bottom - (a.bottom - MENU_EDGE_PX)), marginBottom: '0' });
}

/** Ayarlar kutusuna göre kenar uzaklığı; en üst katmanda (popover) anchor() ile aynı yer. */
const offset = (panel: HTMLElement, side: 'top' | 'bottom' | 'left' | 'right', px: number): string =>
    panel.popover ? `calc(anchor(${side}) + ${px}px)` : `${px}px`;

/** Yatay: panel sınırlara (player ya da ekran) sığmazsa içeri kayar; genişliği de sınırlı. */
function fitX(menu: SettingsMenu, min: number, max: number): void {
    const { panel } = menu;
    const anchor = menu.el.getBoundingClientRect();
    Object.assign(panel.style, { left: '', right: '', maxWidth: `min(18rem, ${max - min - 2 * MENU_EDGE_PX}px)` });
    // offsetWidth: açılış animasyonundaki scale'den etkilenmez.
    const w = panel.offsetWidth;
    if (panel.hasAttribute('data-start')) {
        const over = anchor.left + w - (max - MENU_EDGE_PX);
        if (over > 0) panel.style.left = offset(panel, 'left', -over);
    } else {
        const over = min + MENU_EDGE_PX - (anchor.right - w);
        if (over > 0) panel.style.right = offset(panel, 'right', -over);
    }
}

function fitToViewport(menu: SettingsMenu): void {
    const { panel } = menu;
    const b = menu.button.getBoundingClientRect();
    Object.assign(panel.style, { top: '', bottom: '', marginTop: '', marginBottom: '' });
    fitX(menu, 0, document.documentElement.clientWidth);
    const content = panel.scrollHeight;
    const up = b.top - MENU_GAP_PX - MENU_EDGE_PX;
    const down = window.innerHeight - b.bottom - MENU_GAP_PX - MENU_EDGE_PX;
    const drop = up < Math.min(content, MENU_MAX_HEIGHT_PX) && down > up;
    panel.toggleAttribute('data-drop', drop);
    panel.style.maxHeight = `${Math.max(MENU_MIN_HEIGHT_PX, Math.min(MENU_MAX_HEIGHT_PX, drop ? down : up))}px`;
}
