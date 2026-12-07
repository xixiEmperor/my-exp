import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent as ReactPointerEvent,
    type RefObject,
} from 'react';
import {
    clampSidebarWidth,
    DEFAULT_SIDEBAR_WIDTH,
    getMaxSidebarWidth,
    SIDEBAR_WIDTH_STEP,
} from '@/config/sidebarWidth';
import { useUIStore } from '@/stores/ui';

interface DragState {
    startX: number;
    startWidth: number;
    maxWidth: number;
}

/** 统一管理 PC 端左侧边栏宽度的拖拽调节、键盘调节与双击重置 */
export function useSidebarWidth(sidebarRef?: RefObject<HTMLElement | null>) {
    const sidebarWidth = useUIStore((state) => state.sidebarWidth);
    const setSidebarWidth = useUIStore((state) => state.setSidebarWidth);
    const [resizing, setResizing] = useState(false);
    const dragStateRef = useRef<DragState | null>(null);

    const resetWidth = useCallback(() => {
        setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
    }, [setSidebarWidth]);

    // 拖拽期间锁住全局光标准心与文字选中，卸载或结束拖拽时还原。
    useEffect(() => {
        if (!resizing) {
            return;
        }

        const previousCursor = document.body.style.cursor;
        const previousUserSelect = document.body.style.userSelect;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        return () => {
            document.body.style.cursor = previousCursor;
            document.body.style.userSelect = previousUserSelect;
        };
    }, [resizing]);

    const handleResizePointerDown = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            if (event.button !== 0) {
                return;
            }

            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);

            // 从侧栏实际渲染宽度起步，避免窄视口 CSS 截断后首次拖拽出现跳动。
            const element = sidebarRef?.current;
            const currentWidth = element ? element.getBoundingClientRect().width : sidebarWidth;
            const maxWidth = getMaxSidebarWidth(window.innerWidth);

            dragStateRef.current = {
                startX: event.clientX,
                startWidth: clampSidebarWidth(currentWidth, maxWidth),
                maxWidth,
            };

            setResizing(true);
        },
        [sidebarRef, sidebarWidth],
    );

    const handleResizePointerMove = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            const drag = dragStateRef.current;

            if (!drag) {
                return;
            }

            const nextWidth = clampSidebarWidth(
                drag.startWidth + (event.clientX - drag.startX),
                drag.maxWidth,
            );

            setSidebarWidth(nextWidth);
        },
        [setSidebarWidth],
    );

    const handleResizePointerEnd = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }

        dragStateRef.current = null;
        setResizing(false);
    }, []);

    const handleResizeKeyDown = useCallback(
        (event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();

                const maxWidth = getMaxSidebarWidth(window.innerWidth);
                const delta = event.key === 'ArrowRight' ? SIDEBAR_WIDTH_STEP : -SIDEBAR_WIDTH_STEP;

                setSidebarWidth(clampSidebarWidth(sidebarWidth + delta, maxWidth));
            } else if (event.key === 'Home') {
                event.preventDefault();
                resetWidth();
            }
        },
        [resetWidth, setSidebarWidth, sidebarWidth],
    );

    return {
        sidebarWidth,
        resizing,
        resetWidth,
        handleResizePointerDown,
        handleResizePointerMove,
        handleResizePointerEnd,
        handleResizeKeyDown,
    };
}
