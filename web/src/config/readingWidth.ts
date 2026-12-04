// PC 端阅读页正文宽度的常量与本地持久化工具。

export const DEFAULT_READING_WIDTH = 720;

export const MIN_READING_WIDTH = 520;

export const MAX_READING_WIDTH = 1200;

export const READING_WIDTH_STEP = 40;

export const READING_WIDTH_STORAGE_KEY = 'xixi-reading-width';

export function clampReadingWidth(width: number, maxWidth = MAX_READING_WIDTH): number {
    const upper = Math.max(MIN_READING_WIDTH, Math.min(MAX_READING_WIDTH, Math.round(maxWidth)));

    if (!Number.isFinite(width)) {
        return DEFAULT_READING_WIDTH;
    }

    return Math.min(upper, Math.max(MIN_READING_WIDTH, Math.round(width)));
}

export function readStoredReadingWidth(): number {
    try {
        const raw = localStorage.getItem(READING_WIDTH_STORAGE_KEY);

        if (!raw) {
            return DEFAULT_READING_WIDTH;
        }

        const parsed = Number(raw);

        return Number.isFinite(parsed) ? clampReadingWidth(parsed) : DEFAULT_READING_WIDTH;
    } catch {
        return DEFAULT_READING_WIDTH;
    }
}

export function saveReadingWidth(width: number): void {
    try {
        localStorage.setItem(READING_WIDTH_STORAGE_KEY, String(clampReadingWidth(width)));
    } catch {
        // 隐私模式无法写入时只在当前会话生效。
    }
}
