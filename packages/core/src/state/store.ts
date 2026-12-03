/** Küçük durum deposu: `set` yalnızca değişen alanlarda abonelere haber verir. */
export interface Store<S extends object> {
    get(): Readonly<S>;
    set(patch: Partial<S>): void;
    /** `pick(state)` değişince `fn` çağrılır (Object.is); `signal` iptal edince abonelik biter. */
    select<T>(pick: (s: Readonly<S>) => T, fn: (value: T, prev: T) => void, signal?: AbortSignal): void;
}

export function createStore<S extends object>(init: S): Store<S> {
    let state: S = init;
    const subs = new Set<() => void>();
    return {
        get: () => state,
        set(patch) {
            let changed = false;
            for (const k in patch) {
                if (!Object.is(patch[k], state[k])) {
                    changed = true;
                    break;
                }
            }
            if (!changed) return;
            state = { ...state, ...patch };
            for (const fn of Array.from(subs)) fn();
        },
        select(pick, fn, signal) {
            let last = pick(state);
            const run = (): void => {
                const v = pick(state);
                if (Object.is(v, last)) return;
                const prev = last;
                last = v;
                fn(v, prev);
            };
            subs.add(run);
            signal?.addEventListener('abort', () => subs.delete(run), { once: true });
        },
    };
}
