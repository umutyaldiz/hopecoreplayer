/** YouTube adresi — gömülü oynatıcıyla, player'ın kontrolleriyle çalınır (plugins/embed). */
export interface EmbedSource {
    provider: 'youtube';
    id: string;
    /** Başlangıç saniyesi (`t=90` / `#t=1m30s`). */
    start?: number;
    url: string;
}

function startOf(u: URL): number | undefined {
    const raw = u.searchParams.get('t') ?? u.searchParams.get('start') ?? /(?:^|&)t=([^&]+)/.exec(u.hash.slice(1))?.[1];
    if (!raw) return undefined;
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(raw);
    if (!m) return undefined;
    const s = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
    return s > 0 ? s : undefined;
}

export function parseEmbed(src: string, type?: string): EmbedSource | null {
    let u: URL;
    try {
        u = new URL(src, typeof location === 'undefined' ? 'https://localhost' : location.href);
    } catch {
        return null;
    }
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const t = type?.toLowerCase();
    if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com' || t === 'video/youtube') {
        const id = host === 'youtu.be' ? u.pathname.slice(1) : (u.searchParams.get('v') ?? /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname)?.[1]);
        return id && /^[\w-]{6,}$/.test(id) ? { provider: 'youtube', id, start: startOf(u), url: src } : null;
    }
    return null;
}
