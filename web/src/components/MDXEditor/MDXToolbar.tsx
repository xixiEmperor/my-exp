import SiteIcon from '../SiteIcon/SiteIcon';
import type { ReactNode } from 'react';
import type { ArticleStatusMeta } from '@/utils/articleStatus';
import style from './MDXToolbar.module.scss';

interface Props {
    // 当前文章的五种同步状态，展示在标题右侧
    syncStatus: ArticleStatusMeta;
    // 自定义按钮由编辑器提供，工具栏只负责摆放。
    imageButton: ReactNode;
    separatorButton: ReactNode;
    // 点预览，打开预览页
    onPreview: () => void;
    // 点保存为草稿
    onSaveDraft: () => void;
    // 点发布为正文
    onPublish: () => void;
}

/** 编辑器头部的状态栏。只负责展示和把点击事件抛给父组件，自身不持有任何状态 */
export default function MDXToolbar({
    syncStatus,
    onPreview,
    onSaveDraft,
    onPublish,
    imageButton,
    separatorButton,
}: Props) {
    return (
        // 这一栏吸顶，往下翻正文时预览和保存仍然点得到
        <div className={style.bar}>
            <div className={style.meta}>
                <span className={style.label}>Markdown 源码</span>
                {/* 文章同步状态跟着编辑与保存节奏实时更新，五种状态用颜色与文案区分 */}
                <span
                    className={style.saveState}
                    data-state={syncStatus.code}
                    title={syncStatus.description}
                    aria-live="polite"
                >
                    {syncStatus.label}
                </span>
            </div>
            <div className={style.toolbar}>
                <div className={style.toolGroup}>
                    {imageButton}
                    {separatorButton}
                </div>
                <span className={style.divider} aria-hidden="true" />
                <div className={style.actionGroup}>
                    <button type="button" className={style.previewButton} onClick={onPreview}>
                        <SiteIcon name="book" />
                        <span>预览</span>
                    </button>
                    <button type="button" className={style.draftButton} onClick={onSaveDraft}>
                        <SiteIcon name="save" />
                        <span>保存为草稿</span>
                    </button>
                    <button type="button" className={style.publishButton} onClick={onPublish}>
                        <SiteIcon name="publish" />
                        <span>发布为正文</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
