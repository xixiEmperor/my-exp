import type { RefObject } from 'react';
import { MAX_READING_WIDTH, MIN_READING_WIDTH } from '@/config/readingWidth';
import { useReadingWidth } from '@/hooks/useReadingWidth';
import styles from './ReadingWidthHandles.module.scss';

interface Props {
    containerRef: RefObject<HTMLDivElement | null>;
}

// PC 端正文左右边缘拖拽手柄与拖拽时的像素宽度浮标。
export default function ReadingWidthHandles({ containerRef }: Props) {
    const {
        readingWidth,
        resizingSide,
        resetWidth,
        handleResizePointerDown,
        handleResizePointerMove,
        handleResizePointerEnd,
        handleResizeKeyDown,
    } = useReadingWidth(containerRef);

    return (
        <>
            <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="拖拽左侧边缘调节正文宽度"
                aria-valuemin={MIN_READING_WIDTH}
                aria-valuemax={MAX_READING_WIDTH}
                aria-valuenow={readingWidth}
                title="左右拖拽调节正文宽度，双击恢复默认"
                className={`${styles.handle} ${styles.left} ${
                    resizingSide === 'left' ? styles.resizing : ''
                }`}
                onPointerDown={handleResizePointerDown('left')}
                onPointerMove={handleResizePointerMove}
                onPointerUp={handleResizePointerEnd}
                onPointerCancel={handleResizePointerEnd}
                onDoubleClick={resetWidth}
                onKeyDown={handleResizeKeyDown('left')}
            />
            <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="拖拽右侧边缘调节正文宽度"
                aria-valuemin={MIN_READING_WIDTH}
                aria-valuemax={MAX_READING_WIDTH}
                aria-valuenow={readingWidth}
                title="左右拖拽调节正文宽度，双击恢复默认"
                className={`${styles.handle} ${styles.right} ${
                    resizingSide === 'right' ? styles.resizing : ''
                }`}
                onPointerDown={handleResizePointerDown('right')}
                onPointerMove={handleResizePointerMove}
                onPointerUp={handleResizePointerEnd}
                onPointerCancel={handleResizePointerEnd}
                onDoubleClick={resetWidth}
                onKeyDown={handleResizeKeyDown('right')}
            />
            {resizingSide && (
                <div className={styles.widthBadge} aria-live="polite">
                    正文宽度 {readingWidth} px
                </div>
            )}
        </>
    );
}
