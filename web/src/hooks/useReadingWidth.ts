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
    clampReadingWidth,
    DEFAULT_READING_WIDTH,
    MAX_READING_WIDTH,
    MIN_READING_WIDTH,
    READING_WIDTH_STEP,
} from '@/config/readingWidth';
import { useUIStore } from '@/stores/ui';

export type ResizeSide = 'left' | 'right';

interface DragState {
    side: ResizeSide;
    startX: number;
    startWidth: number;
    maxWidth: number;
}

/** 统一管理 PC 端阅读页正文宽度的增减、重置与左右边缘拖拽回调 */
export function useReadingWidth(containerRef?: RefObject<HTMLDivElement | null>) {
    const readingWidth = useUIStore((state) => state.readingWidth);
    const setReadingWidth = useUIStore((state) => state.setReadingWidth);
    const [resizingSide, setResizingSide] = useState<ResizeSide | null>(null);
    const dragStateRef = useRef<DragState | null>(null);

    const decreaseWidth = useCallback(() => {
        setReadingWidth(Math.max(MIN_READING_WIDTH, readingWidth - READING_WIDTH_STEP));
    }, [readingWidth, setReadingWidth]);

    const increaseWidth = useCallback(() => {
        setReadingWidth(Math.min(MAX_READING_WIDTH, readingWidth + READING_WIDTH_STEP));
    }, [readingWidth, setReadingWidth]);

    const resetWidth = useCallback(() => {
        setReadingWidth(DEFAULT_READING_WIDTH);
    }, [setReadingWidth]);

    // 拖拽期间锁住全局光标准心与文字选中，卸载或结束拖拽时还原。
    useEffect(() => {
        if (!resizingSide) {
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
    }, [resizingSide]);

    const handleResizePointerDown = useCallback(
        (side: ResizeSide) => (event: ReactPointerEvent<HTMLDivElement>) => {
            if (event.button !== 0) {
                return;
            }

            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);

            // 从容器实际渲染宽度里扣掉左右内边距，得到当前正文内容区的真实宽度。
            const element = containerRef?.current;
            let currentWidth = readingWidth;

            if (element) {
                const computed = window.getComputedStyle(element);
                const paddingX =
                    Number.parseFloat(computed.paddingLeft) +
                    Number.parseFloat(computed.paddingRight);

                currentWidth = Math.max(
                    MIN_READING_WIDTH,
                    element.getBoundingClientRect().width - paddingX,
                );
            }

            // 扣除左右两栏、内边距与外边距后算出当前视口允许的最大正文宽度。
            const chromeWidth = window.innerWidth <= 1100 ? 636 : 724;
            const maxWidth = Math.min(
                MAX_READING_WIDTH,
                Math.max(MIN_READING_WIDTH, window.innerWidth - chromeWidth),
            );

            dragStateRef.current = {
                side,
                startX: event.clientX,
                startWidth: currentWidth,
                maxWidth,
            };

            setResizingSide(side);
        },
        [containerRef, readingWidth],
    );

    const handleResizePointerMove = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            const drag = dragStateRef.current;

            if (!drag) {
                return;
            }

            // 外层容器水平居中，拖拽单侧手柄时按 2 倍位移更新总宽，让边框与指针保持同步。
            const deltaX = event.clientX - drag.startX;
            const signedDelta = drag.side === 'right' ? deltaX : -deltaX;
            const nextWidth = clampReadingWidth(drag.startWidth + signedDelta * 2, drag.maxWidth);

            setReadingWidth(nextWidth);
        },
        [setReadingWidth],
    );

    const handleResizePointerEnd = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }

        dragStateRef.current = null;
        setResizingSide(null);
    }, []);

    const handleResizeKeyDown = useCallback(
        (side: ResizeSide) => (event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();

                const expand =
                    (side === 'right' && event.key === 'ArrowRight') ||
                    (side === 'left' && event.key === 'ArrowLeft');

                setReadingWidth(readingWidth + (expand ? READING_WIDTH_STEP : -READING_WIDTH_STEP));
            } else if (event.key === 'Home') {
                event.preventDefault();
                resetWidth();
            }
        },
        [readingWidth, resetWidth, setReadingWidth],
    );

    return {
        readingWidth,
        resizingSide,
        canDecrease: readingWidth > MIN_READING_WIDTH,
        canIncrease: readingWidth < MAX_READING_WIDTH,
        isDefaultWidth: readingWidth === DEFAULT_READING_WIDTH,
        decreaseWidth,
        increaseWidth,
        resetWidth,
        handleResizePointerDown,
        handleResizePointerMove,
        handleResizePointerEnd,
        handleResizeKeyDown,
    };
}
