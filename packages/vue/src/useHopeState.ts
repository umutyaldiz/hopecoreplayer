import { shallowRef, toValue, watch } from 'vue';
import type { MaybeRefOrGetter, ShallowRef } from 'vue';
import type { HopePlayerElement, HopePlayerState } from '@hopeplayer/core';

type Exposed = { getElement(): HopePlayerElement | null };

/** `<HopePlayer ref>` (bileşen), `<hope-player>` elementi ya da bunları veren bir getter. */
export type HopeStateTarget = MaybeRefOrGetter<Exposed | HopePlayerElement | null | undefined>;

const elementOf = (x: Exposed | HopePlayerElement | null | undefined): HopePlayerElement | null => (x && 'getElement' in x ? x.getElement() : (x ?? null));

/**
 * `player.state`'ten okur; seçilen değer değişince ref güncellenir. Player hazır olana kadar `undefined`.
 * Nesne döndüren seçicide `isEqual` verin, yoksa her durum değişiminde güncellenir.
 */
export function useHopeState(target: HopeStateTarget): ShallowRef<Readonly<HopePlayerState> | undefined>;
export function useHopeState<T>(target: HopeStateTarget, select: (state: Readonly<HopePlayerState>) => T, isEqual?: (a: T, b: T) => boolean): ShallowRef<T | undefined>;
export function useHopeState<T>(
    target: HopeStateTarget,
    select: (state: Readonly<HopePlayerState>) => T = (s) => s as T,
    isEqual: (a: T, b: T) => boolean = Object.is
): ShallowRef<T | undefined> {
    const value = shallowRef<T | undefined>();
    watch(
        () => elementOf(toValue(target)),
        (el, _old, onCleanup) => {
            if (!el) return;
            let off: (() => void) | undefined;
            let cancelled = false;
            onCleanup(() => {
                cancelled = true;
                off?.();
            });
            // Core tembel yükleniyor (SSR): element upgrade olunca abone ol.
            import('@hopeplayer/core').then(() => {
                const store = el.state;
                if (cancelled || !store) return;
                let last = select(store.get());
                value.value = last;
                off = store.subscribe((s) => {
                    const next = select(s);
                    if (isEqual(last, next)) return;
                    last = next;
                    value.value = next;
                });
            });
        },
        { immediate: true, flush: 'post' }
    );
    return value;
}
