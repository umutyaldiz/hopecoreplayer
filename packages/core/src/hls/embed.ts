/** YouTube adresi mi (ayrıntılı çözüm plugins/embed/parse.ts'te, tembel). */
export function embedProvider(src: string, type?: string): 'youtube' | null {
    const t = type?.toLowerCase();
    if (t === 'video/youtube' || /^(?:https?:)?\/\/(?:[\w-]+\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)/i.test(src)) return 'youtube';
    return null;
}
