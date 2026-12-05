import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { HopePlayerElement, HopePlayerState } from '@hopeplayer/core';
import type { HopePlayerHandle } from './HopePlayer';

/** `<HopePlayer ref>` ya da doğrudan `<hope-player>` elementi. */
export type HopeStateTarget = RefObject<HopePlayerHandle | HopePlayerElement | null>;

const elementOf = (x: HopePlayerHandle | HopePlayerElement | null): HopePlayerElement | null => (x && 'getElement' in x ? x.getElement() : x);

/**
 * `player.state`'ten okur; seçilen değer değişince yeniden çizer. Player hazır olana kadar `undefined`.
 * Nesne döndüren seçicide `isEqual` verin (ör. sığ karşılaştırma), yoksa her durum değişiminde çizer.
 */
export function useHopeState(target: HopeStateTarget): Readonly<HopePlayerState> | undefined;
export function useHopeState<T>(target: HopeStateTarget, select: (state: Readonly<HopePlayerState>) => T, isEqual?: (a: T, b: T) => boolean): T | undefined;
export function useHopeState<T>(
    target: HopeStateTarget,
    select: (state: Readonly<HopePlayerState>) => T = (s) => s as T,
    isEqual: (a: T, b: T) => boolean = Object.is
): T | undefined {
    const selectRef = useRef(select);
    selectRef.current = select;
    const equalRef = useRef(isEqual);
    equalRef.current = isEqual;
    const [value, setValue] = useState<T | undefined>(undefined);

    useEffect(() => {
        let off: (() => void) | undefined;
        let cancelled = false;
        // Core tembel yükleniyor (SSR): element upgrade olunca abone ol.
        import('@hopeplayer/core').then(() => {
            const store = elementOf(target.current)?.state;
            if (cancelled || !store) return;
            let last = selectRef.current(store.get());
            setValue(() => last);
            off = store.subscribe((s) => {
                const next = selectRef.current(s);
                if (equalRef.current(last, next)) return;
                last = next;
                setValue(() => next);
            });
        });
        return () => {
            cancelled = true;
            off?.();
        };
    }, [target]);

    return value;
}
