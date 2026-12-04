/** Seçenekten slot anahtarı: kapalıysa '' (kaldırır). */
export const featureKey = (o: unknown): string => (o ? JSON.stringify(o) : '');

/** `true` → varsayılan ayarlar. */
export const featureOptions = <T extends object>(o: T | boolean | undefined): T => (typeof o === 'object' ? o : ({} as T));

/** Seçenekle kurulan özellik: kaldırılabilir, dili yenilenebilir. */
export interface Feature {
    destroy(): void;
    refreshLabels?(): void;
}

/** Tembel yüklenen tek özellik: kur / güncelle / kaldır tek yoldan. */
export class FeatureSlot<T extends Feature> {
    instance: T | null = null;
    private key = '';
    private wanted = false;

    /** Anahtar değişince yeniden kurar, aynıysa `same` çağrılır; '' → kaldırır. */
    async keyed<M>(key: string, load: () => Promise<M>, create: (m: M) => T, same?: (t: T) => void): Promise<void> {
        if (key === this.key) {
            if (this.instance) same?.(this.instance);
            return;
        }
        this.drop();
        this.key = key;
        if (!key) return;
        const m = await load();
        // Parça inerken seçenek değişti / kaldırıldı.
        if (this.key !== key || this.instance) return;
        this.instance = create(m);
    }

    /** Açıkken bir kez kurar, sonra `update` ile günceller; kapanınca kaldırır. */
    async persistent<M>(on: boolean, load: () => Promise<M>, create: (m: M) => T, update: (t: T) => void): Promise<void> {
        if (!on) return this.destroy();
        this.wanted = true;
        if (this.instance) return update(this.instance);
        const m = await load();
        if (!this.wanted || this.instance) return;
        this.instance = create(m);
    }

    private drop(): void {
        this.instance?.destroy();
        this.instance = null;
    }

    /** Kaldırır; sonraki `keyed` / `persistent` baştan kurar. */
    destroy(): void {
        this.drop();
        this.key = '';
        this.wanted = false;
    }
}

/** Slotların kaydı: hepsi tek yerden kaldırılır ve dili yenilenir. */
export class FeatureRegistry {
    private readonly slots: { slot: FeatureSlot<Feature>; bar: boolean }[] = [];

    /** `bar`: kontrol çubuğuna bağlı — player sayfadan ayrılınca kaldırılır (çubuk yeniden çizilir). */
    slot<T extends Feature>(bar = false): FeatureSlot<T> {
        const s = new FeatureSlot<T>();
        this.slots.push({ slot: s as unknown as FeatureSlot<Feature>, bar });
        return s;
    }

    /** Sayfadan ayrılınca: çubuğa bağlı slotlar kalkar, yeniden bağlanınca seçeneklerle geri kurulur. */
    detachBar(): void {
        for (const { slot, bar } of this.slots) if (bar) slot.destroy();
    }

    refreshLabels(): void {
        for (const { slot } of this.slots) slot.instance?.refreshLabels?.();
    }

    destroy(): void {
        for (const { slot } of this.slots) slot.destroy();
    }
}
