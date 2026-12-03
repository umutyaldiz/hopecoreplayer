import css from './ad-overlays.css?inline';
import { adoptStyle } from '../../utils/plugin-style';

/** Doğrusal reklam başladı / bitti: host'a `data-ad` — reklamın üstünde yalnızca kontrol çubuğu kalır. */
export function markLinearAd(hostEl: HTMLElement, shadowEl: Node, active: boolean): void {
    // adoptStyle ana parçada (player da kullanıyor) — reklam parçasına ayrı istek eklemez.
    if (active && 'host' in shadowEl.getRootNode()) adoptStyle(shadowEl, 'ad-overlays', css);
    hostEl.toggleAttribute('data-ad', active);
}
