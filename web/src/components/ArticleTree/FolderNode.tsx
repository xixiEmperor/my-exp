import { useEffect, useState, type ReactNode } from 'react';
import styles from './ArticleTree.module.scss';
import TreeRow from './TreeRow';
import { useArticlesStore } from '@/stores/articles';
import { useArticleTree } from '@/hooks/useArticleTree';
import type { TreeNode as FolderNodeData } from '@/types/article-tree';
import DragItem from '../DndItems/DragItem';
import DropItem from '../DndItems/DropItem';

interface FolderNodeProps {
    /** 文件夹节点数据，只有 id、type、name 这些轻量信息 */
    node: FolderNodeData;
    /** 节点所在层级，从 0 开始，用来计算缩进 */
    level: number;
    /** 当前文件列表是否是在后台渲染 */
    fromAdmin: boolean;
    /** 需要自动展开的文件夹 id 列表 */
    autoExpandIds?: string[];
    /** 当前路由选中的文章 id */
    activeArticleId?: string;
    /** 子节点渲染函数，由 ArticleTreeNode 提供，只有展开时才会被调用 */
    renderChildren: () => ReactNode;
}

export default function FolderNode({
    node,
    level,
    fromAdmin,
    autoExpandIds,
    activeArticleId,
    renderChildren,
}: FolderNodeProps) {
    const status = useArticlesStore((state) => state.folders[node.id]?.status);
    const { folderChildrenRequest } = useArticleTree();

    // 展开状态由文件夹自己持有，文章节点完全不用关心
    const [open, setOpen] = useState(false);

    // 展开过一次之后就让子节点一直留在 DOM 里，收起时才能撑住高度做过渡动画
    const [mounted, setMounted] = useState(false);

    const shouldAutoExpand = Boolean(autoExpandIds?.includes(node.id));

    // 当前文件夹位于目标文章的祖先链路中时自动展开，展开后用户仍可手动折叠。
    useEffect(() => {
        if (shouldAutoExpand) {
            setOpen(true);
            setMounted(true);
        }
    }, [shouldAutoExpand, activeArticleId]);

    const toggle = () => {
        setOpen((prev) => !prev);
        setMounted(true);
    };

    const onOpenFolder = () => {
        setOpen(true);
        setMounted(true);
    };

    return (
        <DropItem enabled={fromAdmin} id={node.id} data={node}>
            <DragItem enabled={fromAdmin} id={node.id} data={node}>
                <TreeRow
                    level={level}
                    fromAdmin={fromAdmin}
                    hasArrow
                    open={open}
                    nodeId={node.id}
                    folderStatus={node.status}
                    onClick={toggle}
                    onOpenFolder={onOpenFolder}
                >
                    {node.name ?? ''}
                </TreeRow>

                {/* 外层 grid 从 0fr 过渡到 1fr，内层负责裁剪，做出高度动画 */}
                <div className={`${styles['tree-children-wrapper']} ${open ? styles.open : ''}`}>
                    <ul className={styles['tree-children']} role="group">
                        {/* 第一次展开之前不渲染，也就不会触发 find 请求；之后一直保留 */}
                        {mounted ? renderChildren() : null}
                        {/* 加载失败时通过明确操作重试，避免渲染过程中反复发送请求。 */}
                        {open && status === 'error' && (
                            <li>
                                <button
                                    onClick={() => {
                                        void folderChildrenRequest.run(node.id);
                                    }}
                                >
                                    重试加载目录
                                </button>
                            </li>
                        )}
                    </ul>
                </div>
            </DragItem>
        </DropItem>
    );
}
