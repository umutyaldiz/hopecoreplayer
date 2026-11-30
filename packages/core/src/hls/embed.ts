/** YouTube / Vimeo adresi mi (ayrıntılı çözüm plugins/embed/parse.ts'te, tembel). */
export function embedProvider(src: string, type?: string): 'youtube' | 'vimeo' | null {
    const t = type?.toLowerCase();
    if (t === 'video/youtube' || /^(?:https?:)?\/\/(?:[\w-]+\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)/i.test(src)) return 'youtube';
    if (t === 'video/vimeo' || /^(?:https?:)?\/\/(?:player\.)?vimeo\.com\/(?:video\/)?\d/i.test(src)) return 'vimeo';
    return null;
}
