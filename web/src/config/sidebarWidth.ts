// PC 端左侧边栏宽度的常量与本地持久化工具。

export const DEFAULT_SIDEBAR_WIDTH = 300;

export const MIN_SIDEBAR_WIDTH = 220;

export const MAX_SIDEBAR_WIDTH = 640;

export const SIDEBAR_WIDTH_STEP = 24;

export const SIDEBAR_WIDTH_STORAGE_KEY = 'xixi-sidebar-width';

export function getMaxSidebarWidth(viewportWidth = globalThis.innerWidth ?? 1440): number {
    return Math.min(
        MAX_SIDEBAR_WIDTH,
        Math.max(MIN_SIDEBAR_WIDTH, Math.floor(viewportWidth * 0.5)),
    );
}

export function clampSidebarWidth(width: number, maxWidth = MAX_SIDEBAR_WIDTH): number {
    const upper = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(maxWidth)));

    if (!Number.isFinite(width)) {
        return DEFAULT_SIDEBAR_WIDTH;
    }

    return Math.min(upper, Math.max(MIN_SIDEBAR_WIDTH, Math.round(width)));
}

export function readStoredSidebarWidth(): number {
    try {
        const raw = localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);

        if (!raw) {
            return DEFAULT_SIDEBAR_WIDTH;
        }

        const parsed = Number(raw);

        return Number.isFinite(parsed) ? clampSidebarWidth(parsed) : DEFAULT_SIDEBAR_WIDTH;
    } catch {
        return DEFAULT_SIDEBAR_WIDTH;
    }
}

export function saveSidebarWidth(width: number): void {
    try {
        localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(clampSidebarWidth(width)));
    } catch {
        // 隐私模式无法写入时只在当前会话生效。
    }
}
