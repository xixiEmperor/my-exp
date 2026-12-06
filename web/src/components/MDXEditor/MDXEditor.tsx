import '@mdxeditor/editor/style.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorView } from '@codemirror/view';
import MarkdownToc from '../MarkdownToc/MarkdownToc';
import { extractToc } from '@/utils/markdownToc';
import { normalizeArticleSeparator } from './ArticleSeparator';
import MarkdownSourceEditor, { type MarkdownSourceMethods } from './MarkdownSourceEditor';
import {
    articleSeparatorExtensions,
    insertArticleSeparator,
} from './InsertArticleSeparator';
import InsertMenu from './InsertMenu';
import { imagePasteExtension } from './imageInputExtensions';
import ConfirmDialog from '../ConfirmDialog/ConfirmDialog';
import ArticleMeta from '../ArticleMeta/ArticleMeta';
import { toast } from '@/utils/toast';
import type { Article } from '@/types/articles';
import MDXPreview from './MDXPreview';
import MDXToolbar from './MDXToolbar';
import { useDraft } from './useDraft';
import { useArticlePreview } from '@/hooks/useArticlePreview';
import { useArticles } from '@/hooks/useArticles';
import { useImageInsert } from '@/hooks/useImageInsert';
import { useVideoInsert } from '@/hooks/useVideoInsert';
import { useArticlesStore } from '@/stores/articles';
import { initDB, getByArticleId } from '@/utils/idb';
import { resolveArticleSyncStatus } from '@/utils/articleStatus';
import style from './MDXEditor.module.scss';

/** 保存动作的类型：草稿只有自己可见，正文对所有人可见 */
type SaveStatus = 'draft' | 'published';

interface Props {
    // 文章实体，正文、id 和右侧展示的详情信息都从这一份数据里取
    article: Article;
}

export default function MDWriteComponent({ article }: Props) {
    const articleId = article.id;
    const content = article.content ?? '';
    const mdRef = useRef<MarkdownSourceMethods>(null);

    // 每个编辑器各自保存源码实例，扩展只初始化一次。
    const sourceViewRef = useRef<EditorView | null>(null);
    const { insertImages, uploading: imageUploading } = useImageInsert({
        viewRef: sourceViewRef,
        articleId,
    });
    const { insertVideo, uploading: videoUploading } = useVideoInsert({
        viewRef: sourceViewRef,
        articleId,
    });
    // 通过 ref 持有最新插入回调，避免 articleId 变化时重算 sourceExtensions 导致销毁重建编辑器。
    const insertImagesRef = useRef(insertImages);

    useEffect(() => {
        insertImagesRef.current = insertImages;
    }, [insertImages]);

    const sourceExtensions = useMemo(
        () => [...articleSeparatorExtensions(sourceViewRef), imagePasteExtension(insertImagesRef)],
        [],
    );
    const normalizedContent = normalizeArticleSeparator(content);

    // 订阅数据库里的真实文章实体，用来对比本地草稿和数据库正文是否有差异
    const serverArticle = useArticlesStore((state) => state.articles[articleId]) ?? article;
    const normalizedServerContent = normalizeArticleSeparator(serverArticle.content ?? '');

    // 草稿状态和本地缓存读写都交给 hook，组件这边只关心预览和保存交互
    const { draft, handleChange, saveNow, syncSavedContent } = useDraft({
        articleId,
        content: normalizedContent,
        serverContent: normalizedServerContent,
        mdRef,
    });

    // 根据数据库状态与当前编辑内容实时推导五种文章状态
    const syncStatus = useMemo(
        () =>
            resolveArticleSyncStatus({
                status: serverArticle.status,
                createdAt: serverArticle.created_at,
                lastModifiedAt: serverArticle.last_modified_at,
                serverContent: normalizedServerContent,
                currentContent: draft,
            }),
        [
            serverArticle.status,
            serverArticle.created_at,
            serverArticle.last_modified_at,
            normalizedServerContent,
            draft,
        ],
    );
    const { updateArticleRequest } = useArticles();
    const { previewOpen, previewLoading, previewContent, openPreview, closePreview } =
        useArticlePreview();

    const [pendingSave, setPendingSave] = useState<SaveStatus | null>(null); // 待确认的保存类型。有值就代表确认框打开，两种保存共用同一个框

    // 目录从当前原文取行号，重复标题也能准确定位。
    const handleTocJump = (id: string) => {
        const view = sourceViewRef.current;

        if (!view) return;

        const heading = extractToc(view.state.doc.toString()).find((item) => item.id === id);

        if (!heading) return;

        const position = view.state.doc.line(heading.lineNumber).from;

        view.dispatch({
            selection: { anchor: position },
            effects: EditorView.scrollIntoView(position, { y: 'center' }),
        });

        view.focus();
    };

    // 组件初次加载时初始化 IndexedDB
    useEffect(() => {
        initDB().then(() => {
            console.log('IndexedDB 加载成功');
        });
    }, []);

    // 确认框点确认时执行。此时 pendingSave 还在，对话框会在回调结束后才关掉
    const handleConfirmSave = async () => {
        if (!pendingSave) {
            return;
        }

        // 更新接口可能还要把正文里的图片上传到 R2，先挂一条不会自动消失的 loading 提示，
        // 等请求真正结束（无论成功失败）再统一移除。
        const loadingToastId = toast.loading(
            pendingSave === 'published'
                ? '正在发布文章，图片上传可能需要一点时间…'
                : '正在保存草稿，图片上传可能需要一点时间…',
        );

        try {
            // 1. 保存动作跳过节流，点击之后立即落进本地缓存，并拿到编辑器最新原文
            const latestContent = saveNow();

            // 2. 构造请求的 FormData
            // 2.1 基础信息
            const formData = new FormData();
            formData.append('id', articleId);
            formData.append('content', latestContent);
            formData.append('status', pendingSave);

            // 2.2 图片数据
            const items = (await getByArticleId(articleId)) ?? [];

            for (const item of items) {
                formData.append(item.cdnURL, item.imageData); // 这里用 cdnURL 做键名是因为所有信息都可以从 url 反解出来
            }

            // 3. 调用接口更新数据库中的文章内容
            const savedArticle = await updateArticleRequest.run(formData);

            // 请求失败时 useRequest 已经弹过错误提示，这里不再覆盖成功提示
            if (!savedArticle) {
                return;
            }

            toast.success('保存成功');

            // 接口回填时统一规范换行符与分隔符，并直接同步草稿基准，不触发二次落盘
            syncSavedContent(
                normalizeArticleSeparator(
                    useArticlesStore.getState().articles[articleId]?.content ?? savedArticle.content,
                ),
            );
        } finally {
            // 成功、失败和提前返回都走这里，避免 loading 提示一直挂在页面上
            toast.dismiss(loadingToastId);
        }
    };

    // 编辑器固定源码模式，只编辑 markdown 原文，渲染效果交给预览页
    return (
        <div className={style.workspace}>
            <div className={style.wrap}>
                {/* 状态栏只管展示，具体动作回调给下面的保存流程 */}
                <MDXToolbar
                    syncStatus={syncStatus}
                    actionsDisabled={updateArticleRequest.loading || videoUploading}
                    insertMenu={
                        <InsertMenu
                            disabled={updateArticleRequest.loading}
                            uploadingImage={imageUploading}
                            uploadingVideo={videoUploading}
                            onSelectImages={insertImages}
                            onSelectVideo={insertVideo}
                            onInsertSeparator={() => insertArticleSeparator(sourceViewRef.current)}
                        />
                    }
                    onPreview={() => void openPreview(draft)}
                    onSaveDraft={() => setPendingSave('draft')}
                    onPublish={() => setPendingSave('published')}
                />

                {/* 编辑区只负责改 markdown 原文，排版效果交给预览页 */}
                <MarkdownSourceEditor
                    ref={mdRef}
                    viewRef={sourceViewRef}
                    className={style.editor}
                    markdown={normalizedContent}
                    extensions={sourceExtensions}
                    onChange={handleChange}
                    readOnly={updateArticleRequest.loading} // 调用接口更新数据库时，保证文章只读
                />

                {/* 预览页自己管打开状态下的滚动锁定、Esc 关闭和目录跳转 */}
                <MDXPreview
                    open={previewOpen}
                    content={previewContent}
                    loading={previewLoading}
                    onClose={closePreview}
                />

                {/* 草稿和发布共用一个确认框，标题和说明按待保存的类型切换 */}
                <ConfirmDialog
                    open={pendingSave !== null}
                    title={pendingSave === 'published' ? '发布为正文' : '保存为草稿'}
                    description={
                        pendingSave === 'published'
                            ? '发布之后这篇文章会在知识库里对所有人可见，确定现在发布吗？'
                            : '内容会保存成草稿，只有登录后的你自己能看到，确定保存吗？'
                    }
                    confirmText={pendingSave === 'published' ? '确认发布' : '保存草稿'}
                    onConfirm={handleConfirmSave}
                    onClose={() => setPendingSave(null)}
                />
            </div>

            {/* 编辑页不需要目录，只把文章信息固定在右侧 */}
            <aside className={style.side}>
                {/* 目录跟随当前编辑内容更新，下方展示数据库中的文章信息。 */}
                <MarkdownToc
                    content={draft}
                    onJump={handleTocJump}
                    footer={
                        <ArticleMeta
                            createdAt={serverArticle.created_at}
                            lastModifiedAt={serverArticle.last_modified_at}
                            views={serverArticle.views}
                            status={serverArticle.status}
                            syncStatus={syncStatus}
                        />
                    }
                />
            </aside>
        </div>
    );
}
