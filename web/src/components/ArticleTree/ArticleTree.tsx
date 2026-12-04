import styles from './ArticleTree.module.scss';
import ArticleTreeNode from './ArticleTreeNode';
import type { TreeNode } from '@/types/article-tree';
import DropItem from '../DndItems/DropItem';

/** 树的根数据，既可以是文件夹也可以是文件，节点里只有 id、type、name */
export type TreeData = Array<TreeNode>;

export interface ArticleTreeProps {
    /** 根层级的节点列表,这里初始数据需要在接入侧调用 find('root') 并传入 */
    data: TreeData;
    /** 当前文件列表是否是在后台渲染 */
    fromAdmin?: boolean;
    /** 需要自动展开的文件夹 id 列表（如当前阅读文章的祖先文件夹链路） */
    autoExpandIds?: string[];
    /** 当前路由选中的文章 id，切换文章时重新触发对应父目录的自动展开 */
    activeArticleId?: string;
    /** 文件夹展开时触发，由接入侧在里面调用 find(id) 并返回子节点 */
    onFolderClick?: (node: TreeNode) => Array<TreeNode>;
    /** 任意层级的文章被点击时触发 */
    onArticleClick?: (node: TreeNode) => void;
}

export default function ArticleTree({
    data,
    fromAdmin = false,
    autoExpandIds,
    activeArticleId,
    onFolderClick,
    onArticleClick,
}: ArticleTreeProps) {
    return (
        <DropItem id="root" data={{ id: 'root', type: 'folder', name: '全部文章', parentId: null }}>
            <ul className={styles.tree} role="tree">
                {data.map((node) => (
                    <ArticleTreeNode
                        key={node.type + node.id}
                        node={node}
                        fromAdmin={fromAdmin}
                        level={0}
                        autoExpandIds={autoExpandIds}
                        activeArticleId={activeArticleId}
                        onFolderClick={onFolderClick}
                        onArticleClick={onArticleClick}
                    />
                ))}
            </ul>
        </DropItem>
    );
}
