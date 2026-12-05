import { useCallback, useEffect, useRef, useState, type PointerEventHandler } from 'react';
import { createPortal } from 'react-dom';
import SiteIcon from '../SiteIcon/SiteIcon';
import styles from './ImageLightbox.module.scss';

interface Props {
    src: string;
    alt?: string;
    onClose: () => void;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 4;
const BUTTON_STEP = 0.25;
const WHEEL_STEP = 0.15;

/** 把缩放比例限制在允许区间内，并保留两位小数避免浮点误差 */
function clampScale(next: number) {
    return Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, next)) * 100) / 100;
}

/** 阅读页图片预览模态框：支持按钮/滚轮缩放、放大后拖拽平移、双击切换与快捷键关闭 */
export default function ImageLightbox({ src, alt, onClose }: Props) {
    const [scale, setScale] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);

    const overlayRef = useRef<HTMLDivElement>(null);
    // 记录拖拽起点与初始偏移量，拖动过程中不依赖 React 状态闭包。
    const dragStartRef = useRef<{
        pointerId: number;
        startX: number;
        startY: number;
        originX: number;
        originY: number;
    } | null>(null);

    const updateScale = useCallback((updater: (prev: number) => number) => {
        setScale((prev) => {
            const next = clampScale(updater(prev));

            // 缩放回到 1x 及以下时自动归位，避免图片偏移在视野外。
            if (next <= 1) {
                setOffset({ x: 0, y: 0 });
            }

            return next;
        });
    }, []);

    const handleZoomIn = useCallback(() => {
        updateScale((prev) => prev + BUTTON_STEP);
    }, [updateScale]);

    const handleZoomOut = useCallback(() => {
        updateScale((prev) => prev - BUTTON_STEP);
    }, [updateScale]);

    const handleReset = useCallback(() => {
        setScale(1);
        setOffset({ x: 0, y: 0 });
    }, []);

    // 打开时锁定页面滚动，并在捕获阶段拦截快捷键，避免 Esc 同时关掉底层的文章预览弹窗。
    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopImmediatePropagation();
                onClose();

                return;
            }

            if (event.key === '+' || event.key === '=') {
                event.preventDefault();
                handleZoomIn();
            } else if (event.key === '-' || event.key === '_') {
                event.preventDefault();
                handleZoomOut();
            } else if (event.key === '0') {
                event.preventDefault();
                handleReset();
            }
        };

        document.addEventListener('keydown', handleKeyDown, true);

        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [handleReset, handleZoomIn, handleZoomOut, onClose]);

    // 原生 wheel 监听设为 passive: false，确保滚轮缩放时能阻止背景页面滚动。
    useEffect(() => {
        const overlay = overlayRef.current;

        if (!overlay) {
            return;
        }

        const handleWheel = (event: WheelEvent) => {
            event.preventDefault();
            const delta = event.deltaY < 0 ? WHEEL_STEP : -WHEEL_STEP;
            updateScale((prev) => prev + delta);
        };

        overlay.addEventListener('wheel', handleWheel, { passive: false });

        return () => {
            overlay.removeEventListener('wheel', handleWheel);
        };
    }, [updateScale]);

    const handlePointerDown: PointerEventHandler<HTMLImageElement> = (event) => {
        // 仅在放大状态且按下主键时允许拖拽平移。
        if (scale <= 1 || event.button !== 0) {
            return;
        }

        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);

        dragStartRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: offset.x,
            originY: offset.y,
        };

        setDragging(true);
    };

    const handlePointerMove: PointerEventHandler<HTMLImageElement> = (event) => {
        const drag = dragStartRef.current;

        if (!drag || drag.pointerId !== event.pointerId) {
            return;
        }

        setOffset({
            x: drag.originX + (event.clientX - drag.startX),
            y: drag.originY + (event.clientY - drag.startY),
        });
    };

    const handlePointerEnd: PointerEventHandler<HTMLImageElement> = (event) => {
        const drag = dragStartRef.current;

        if (!drag || drag.pointerId !== event.pointerId) {
            return;
        }

        dragStartRef.current = null;
        setDragging(false);
    };

    const handleDoubleClick = () => {
        // 双击在 1x 与 2x 之间快速切换。
        if (scale > 1) {
            handleReset();
        } else {
            setScale(2);
        }
    };

    const caption = alt && alt !== '图片' ? alt : '';

    // 通过 Portal 挂载到 body，避免受正文容器 overflow 或祖先 transform 的层级限制。
    return createPortal(
        <div
            ref={overlayRef}
            className={styles.overlay}
            role="dialog"
            aria-modal="true"
            aria-label={caption || '图片预览'}
            onClick={(event) => {
                // 仅点击空白遮罩本身时关闭，点击图片或工具条不关闭。
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            <div
                className={styles.stage}
                onClick={(event) => event.target === event.currentTarget && onClose()}
            >
                <img
                    src={src}
                    alt={alt ?? ''}
                    draggable={false}
                    className={styles.image}
                    data-zoomed={scale > 1}
                    data-dragging={dragging}
                    style={{
                        transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                    }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    onDoubleClick={handleDoubleClick}
                />
            </div>

            {caption && <div className={styles.caption}>{caption}</div>}

            <div className={styles.toolbar} role="toolbar" aria-label="图片缩放控制">
                <button
                    type="button"
                    className={styles.toolButton}
                    disabled={scale <= MIN_SCALE}
                    onClick={handleZoomOut}
                    title="缩小（-）"
                    aria-label="缩小"
                >
                    <SiteIcon name="zoomOut" />
                </button>
                <button
                    type="button"
                    className={styles.scaleLabel}
                    onClick={handleReset}
                    title="点击重置为 100%（0）"
                >
                    {Math.round(scale * 100)}%
                </button>
                <button
                    type="button"
                    className={styles.toolButton}
                    disabled={scale >= MAX_SCALE}
                    onClick={handleZoomIn}
                    title="放大（+）"
                    aria-label="放大"
                >
                    <SiteIcon name="zoomIn" />
                </button>
                <span className={styles.divider} aria-hidden="true" />
                <button
                    type="button"
                    className={styles.toolButton}
                    disabled={scale === 1 && offset.x === 0 && offset.y === 0}
                    onClick={handleReset}
                    title="重置视图（0）"
                    aria-label="重置视图"
                >
                    <SiteIcon name="reset" />
                </button>
                <button
                    type="button"
                    className={styles.toolButton}
                    onClick={onClose}
                    title="关闭（Esc）"
                    aria-label="关闭预览"
                >
                    <SiteIcon name="close" />
                </button>
            </div>
        </div>,
        document.body,
    );
}
