import { lazy, Suspense, useCallback, useEffect, useMemo, type CSSProperties } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router-dom';
import Sidebar from '@/components/Sidebar/Sidebar';
import ArticleTree from '@/components/ArticleTree/ArticleTree';
import { useArticles } from '@/hooks/useArticles';
import { useArticleTree } from '@/hooks/useArticleTree';
import { useArticlesStore } from '@/stores/articles';
import { useUIStore } from '@/stores/ui';
import type { TreeNode } from '@/types/article-tree';
import styles from './KnowledgeView.module.scss';

const ReadingThreeBg = lazy(() => import('@/components/ReadingThreeBg/ReadingThreeBg'));

// 知识库前台布局：左侧是文章目录树，右侧交给子路由渲染空状态或文章详情。
export default function KnowledgeView() {
    const { id: articleId } = useParams<{ id: string }>();
    const root = useArticlesStore((state) => state.folders.root);
    const activeArticle = useArticlesStore((state) =>
        articleId ? state.articles[articleId] : undefined,
    );
    const readingWidth = useUIStore((state) => state.readingWidth);

    // 目录和详情都复用已有的状态管理与 hook，这里只负责把两者串起来
    const { find, folderChildrenRequest } = useArticleTree();
    const { findArticle } = useArticles();
    const navigate = useNavigate();

    useEffect(() => {
        // 首次进入知识库时把根目录的请求发出去，状态停留在 idle 时也能补一次
        if (root.status === 'idle') {
            find('root', root.folderName, null);
        }
    }, [root.status, root.folderName, find]);

    // 派生列表放在 useMemo 里，避免每次渲染都生成新数组
    const rootNodes = useMemo(
        () => [
            ...root.children.filter((node) => node.type === 'folder'),
            ...root.children.filter((node) => node.type === 'article'),
        ],
        [root.children],
    );

    // 根据当前路由文章的祖先目录链路自动展开对应父文件夹，兼容仅有直接 folder_id 的缓存。
    const autoExpandIds = useMemo(() => {
        if (!activeArticle) {
            return [];
        }

        if (activeArticle.folder_path && activeArticle.folder_path.length > 0) {
            return activeArticle.folder_path;
        }

        return activeArticle.folder_id ? [activeArticle.folder_id] : [];
    }, [activeArticle]);

    // 点击文章先让 hook 预取详情，有缓存时不会重复发请求，再跳到前台详情路由
    const handleArticleClick = useCallback(
        (node: TreeNode) => {
            findArticle(node.id);
            navigate(`/knowledge/${node.id}`);
        },
        [findArticle, navigate],
    );

    return (
        <>
            <Suspense fallback={null}>
                <ReadingThreeBg />
            </Suspense>
            <Sidebar
                className={styles.layout}
                style={{ '--reading-width': `${readingWidth}px` } as CSSProperties}
                top={
                    <>
                        {/* 目录标识沿用阅读 demo，让真实文章入口更容易辨认。 */}
                        <Link to="/" className={styles.backLink}>
                            <span aria-hidden="true">←</span> 回到首页
                        </Link>
                        <div className={styles.heading}>
                            <span className={styles.mark} aria-hidden="true">
                                ▤
                            </span>
                            <div>
                                <h2>我的知识库</h2>
                            </div>
                        </div>
                    </>
                }
                bottom={
                    <>
                        {root.status === 'error' && (
                            <button
                                onClick={() => {
                                    void folderChildrenRequest.run('root');
                                }}
                            >
                                重试加载目录
                            </button>
                        )}
                        <ArticleTree
                            data={rootNodes}
                            autoExpandIds={autoExpandIds}
                            activeArticleId={articleId}
                            onFolderClick={(node) => find(node.id, node.name!, node.parentId)}
                            onArticleClick={handleArticleClick}
                        />
                    </>
                }
            >
                {/* 右侧内容区交给路由，/knowledge 显示空状态，/knowledge/:id 显示文章详情 */}
                <Outlet />
            </Sidebar>
        </>
    );
}
