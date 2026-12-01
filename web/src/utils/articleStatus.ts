import { normalizeArticleSeparator } from '@/components/MDXEditor/ArticleSeparator';
import type { Article } from '@/types/articles';

/**
 * 后台文章的五种同步状态：
 * 1. unpublished: 刚创建、尚未保存过正文到数据库
 * 2. draft-synced: 已更新到数据库草稿且本地无新改动
 * 3. draft-dirty: 数据库为草稿，但本地有未同步改动
 * 4. published-synced: 已发布到正文且本地无新改动
 * 5. published-dirty: 数据库已发布为正文，但本地有未同步改动
 */
export type ArticleSyncStatus =
    | 'unpublished'
    | 'draft-synced'
    | 'draft-dirty'
    | 'published-synced'
    | 'published-dirty';

export interface ArticleStatusMeta {
    code: ArticleSyncStatus;
    /** 简短状态文案，同时用于工具栏和右侧文章信息 */
    label: string;
    /** 悬停提示文案，补充说明数据库状态和本地草稿差异 */
    description: string;
}

interface ResolveArticleStatusOptions {
    status: Article['status'];
    createdAt: Date | string;
    lastModifiedAt: Date | string;
    /** 数据库中当前保存的正文 */
    serverContent: string;
    /** 编辑器当前正在编辑的正文 */
    currentContent: string;
}

const STATUS_META_MAP: Record<ArticleSyncStatus, ArticleStatusMeta> = {
    unpublished: {
        code: 'unpublished',
        label: '未发布到数据库',
        description: '文章尚未保存正文到数据库，点击「保存为草稿」或「发布为正文」后入库',
    },
    'draft-synced': {
        code: 'draft-synced',
        label: '数据库草稿 · 无更新',
        description: '已保存到数据库草稿，当前编辑器内容与数据库一致',
    },
    'draft-dirty': {
        code: 'draft-dirty',
        label: '数据库草稿 · 有更新',
        description: '数据库当前为草稿，本地有尚未同步到数据库的改动',
    },
    'published-synced': {
        code: 'published-synced',
        label: '已发布正文 · 无更新',
        description: '已发布为正文，当前编辑器内容与线上正文一致',
    },
    'published-dirty': {
        code: 'published-dirty',
        label: '已发布正文 · 有更新',
        description: '数据库已发布为正文，本地有尚未同步到数据库的改动',
    },
};

/** 根据数据库文章信息与当前编辑器内容，推导文章的五种同步状态 */
export function resolveArticleSyncStatus({
    status,
    createdAt,
    lastModifiedAt,
    serverContent,
    currentContent,
}: ResolveArticleStatusOptions): ArticleStatusMeta {
    const normalizedServer = normalizeArticleSeparator(serverContent ?? '');
    const normalizedCurrent = normalizeArticleSeparator(currentContent ?? '');
    const hasLocalChanges = normalizedCurrent !== normalizedServer;

    const createdTime = new Date(createdAt).getTime();
    const modifiedTime = new Date(lastModifiedAt).getTime();

    // 刚创建的文章 status 为 draft 且 created_at === last_modified_at；
    // 如果创建后立刻重命名，后端 GORM autoUpdateTime 会推进 last_modified_at，
    // 此时数据库里的正文仍为空字符串，一并归为“未发布到数据库”。
    const isUnpublishedToDb =
        status === 'draft' &&
        ((Number.isFinite(createdTime) && createdTime === modifiedTime) ||
            normalizedServer === '');

    if (isUnpublishedToDb) {
        return STATUS_META_MAP.unpublished;
    }

    if (status === 'published') {
        return hasLocalChanges
            ? STATUS_META_MAP['published-dirty']
            : STATUS_META_MAP['published-synced'];
    }

    return hasLocalChanges ? STATUS_META_MAP['draft-dirty'] : STATUS_META_MAP['draft-synced'];
}
