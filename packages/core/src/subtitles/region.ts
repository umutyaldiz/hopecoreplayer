// WebVTT REGION bloğu — ayrıştırıcı parçasında (vtt-parse.ts); çizim ayrı parçada (advanced.ts).

export interface VttRegion {
    id: string;
    /** Genişlik, video genişliğinin yüzdesi. */
    width: number;
    lines: number;
    regionAnchorX: number;
    regionAnchorY: number;
    viewportAnchorX: number;
    viewportAnchorY: number;
    scroll: '' | 'up';
}

const pct = (v: string | undefined): number | null => {
    if (!v || !/^\d+(?:\.\d+)?%$/.test(v.trim())) return null;
    const n = parseFloat(v);
    return n >= 0 && n <= 100 ? n : null;
};

/** REGION bloğu ("id:… width:… lines:… regionanchor:x%,y% viewportanchor:x%,y% scroll:up"). */
export function parseRegion(block: string): VttRegion | null {
    const r: VttRegion = { id: '', width: 100, lines: 3, regionAnchorX: 0, regionAnchorY: 100, viewportAnchorX: 0, viewportAnchorY: 100, scroll: '' };
    for (const token of block.split(/\s+/).slice(1)) {
        const i = token.indexOf(':');
        if (i <= 0) continue;
        const key = token.slice(0, i);
        const value = token.slice(i + 1);
        if (key === 'id') r.id = value;
        else if (key === 'width') r.width = pct(value) ?? r.width;
        else if (key === 'lines' && /^\d+$/.test(value)) r.lines = Math.min(20, parseInt(value, 10));
        else if (key === 'scroll' && value === 'up') r.scroll = 'up';
        else if (key === 'regionanchor' || key === 'viewportanchor') {
            const [x, y] = value.split(',');
            const px = pct(x);
            const py = pct(y);
            if (px === null || py === null) continue;
            if (key === 'regionanchor') [r.regionAnchorX, r.regionAnchorY] = [px, py];
            else [r.viewportAnchorX, r.viewportAnchorY] = [px, py];
        }
    }
    return r.id && !r.id.includes('-->') ? r : null;
}
