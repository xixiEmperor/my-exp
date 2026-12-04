import { useReadingWidth } from '@/hooks/useReadingWidth';
import styles from './ReadingWidthToolbar.module.scss';

// PC 端正文宽度调节工具栏，所有按钮回调与状态统一由 useReadingWidth 管理。
export default function ReadingWidthToolbar() {
    const {
        readingWidth,
        canDecrease,
        canIncrease,
        isDefaultWidth,
        decreaseWidth,
        increaseWidth,
        resetWidth,
    } = useReadingWidth();

    return (
        <section className={styles.toolbar} aria-label="正文宽度设置">
            <div className={styles.heading}>
                <span>正文宽度</span>
                <button
                    type="button"
                    className={styles.reset}
                    onClick={resetWidth}
                    disabled={isDefaultWidth}
                >
                    默认
                </button>
            </div>
            <div className={styles.controls}>
                <button
                    type="button"
                    aria-label="收窄正文宽度"
                    onClick={decreaseWidth}
                    disabled={!canDecrease}
                >
                    −
                </button>
                <output aria-live="polite" aria-label="当前正文宽度">
                    {readingWidth} px
                </output>
                <button
                    type="button"
                    aria-label="加宽正文宽度"
                    onClick={increaseWidth}
                    disabled={!canIncrease}
                >
                    +
                </button>
            </div>
        </section>
    );
}
