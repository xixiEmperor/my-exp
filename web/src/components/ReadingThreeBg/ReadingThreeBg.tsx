import { useCallback, useEffect, useRef, useState } from 'react';
import { mountReadingThreeBg } from '@/utils/readingThreeBg';
import { useUIStore } from '@/stores/ui';
import { useHomeInteraction } from '@/stores/homeInteraction';
import { usePrefersDark } from '@/hooks/usePrefersDark';
import styles from './ReadingThreeBg.module.scss';

// 测量正文列在视口中的归一化横向区间，供 Shader 对正文背后做柔和遮罩避让。
function measureSafeZoneX(): [number, number] {
    const viewportWidth = Math.max(globalThis.innerWidth, 1);
    const articleEl = document.querySelector<HTMLElement>('.reader-article');

    if (articleEl) {
        const rect = articleEl.getBoundingClientRect();
        if (rect.width > 0) {
            return [
                Math.max(0, Math.min(1, rect.left / viewportWidth)),
                Math.max(0, Math.min(1, rect.right / viewportWidth)),
            ];
        }
    }

    return [0.24, 0.78];
}

// 与阅读页单列断点（900px）保持一致，移动端保留原纯纸色背景。
const MOBILE_READING_QUERY = '(max-width: 900px)';

// 将首页天气索引（-1 微风, 0 晴, 1 阴, 2 雨, 3 雪）归一化为阅读页光影天气（0~3）。
function normalizeWeatherIndex(index: number) {
    return index >= 0 && index <= 3 ? index : 0;
}

// 阅读页全屏 Three.js 窗影光影层，仅桌面端启用，自动跟随明暗主题与首页实况天气。
export default function ReadingThreeBg() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const engineRef = useRef<ReturnType<typeof mountReadingThreeBg>>(null);
    const [supported, setSupported] = useState(true);
    const [isMobile, setIsMobile] = useState(() =>
        typeof globalThis.matchMedia === 'function'
            ? globalThis.matchMedia(MOBILE_READING_QUERY).matches
            : false,
    );

    const themePref = useUIStore((state) => state.theme);
    const sidebarWidth = useUIStore((state) => state.sidebarWidth);
    const homeWeatherIndex = useHomeInteraction((state) => state.weatherIndex);
    const prefersDark = usePrefersDark();

    const resolvedTheme =
        themePref === 'dark' || (themePref === 'auto' && prefersDark) ? 'dark' : 'light';
    const resolvedWeatherIndex = normalizeWeatherIndex(homeWeatherIndex);

    useEffect(() => {
        if (typeof globalThis.matchMedia !== 'function') {
            return;
        }

        const media = globalThis.matchMedia(MOBILE_READING_QUERY);
        const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
        setIsMobile(media.matches);
        media.addEventListener('change', onChange);

        return () => {
            media.removeEventListener('change', onChange);
        };
    }, []);

    const syncEngine = useCallback(() => {
        engineRef.current?.updateState({
            theme: resolvedTheme,
            weatherIndex: resolvedWeatherIndex,
            safeZoneX: measureSafeZoneX(),
        });
    }, [resolvedTheme, resolvedWeatherIndex]);

    useEffect(() => {
        if (isMobile) {
            return;
        }

        const canvas = canvasRef.current;
        if (!canvas) {
            return;
        }

        const uiState = useUIStore.getState();
        const initialTheme =
            uiState.theme === 'dark' ||
            (uiState.theme === 'auto' &&
                globalThis.matchMedia('(prefers-color-scheme: dark)').matches)
                ? 'dark'
                : 'light';

        const instance = mountReadingThreeBg(canvas, {
            theme: initialTheme,
            weatherIndex: normalizeWeatherIndex(useHomeInteraction.getState().weatherIndex),
            safeZoneX: measureSafeZoneX(),
        });

        if (!instance) {
            setSupported(false);
            return;
        }

        engineRef.current = instance;

        return () => {
            instance.dispose();
            engineRef.current = null;
        };
    }, [isMobile]);

    useEffect(() => {
        if (isMobile) {
            return;
        }

        const frameId = globalThis.requestAnimationFrame(syncEngine);
        globalThis.addEventListener('resize', syncEngine, { passive: true });

        return () => {
            globalThis.cancelAnimationFrame(frameId);
            globalThis.removeEventListener('resize', syncEngine);
        };
    }, [syncEngine, sidebarWidth, isMobile]);

    if (!supported || isMobile) {
        return null;
    }

    return (
        <div className={styles.canvasWrap} aria-hidden="true">
            <canvas ref={canvasRef} className={styles.canvas} />
        </div>
    );
}
