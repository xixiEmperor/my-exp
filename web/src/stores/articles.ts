import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { devtools } from 'zustand/middleware';
import type { Article } from '@/types/articles';
import type { Folder, FolderStatus, FolderVisibility } from '@/types/folders';
import type { NodeType, TreeNode } from '@/types/article-tree';

interface Options {
    status?: FolderStatus;
    folderName?: string;
}

export interface RenamingTarget {
    id: string;
    type: NodeType;
}

interface ArticlesStoreState {
    /** 文章实体映射，某个 id 有实体就说明详情已经缓存过 */
    articles: Record<string, Article>;
    /** 文件夹实体映射 */
    folders: Record<string, Folder>;
    /** 目录树中当前处于重命名状态的节点，同一时间只允许一个节点重命名 */
    renamingTarget: RenamingTarget | null;

    /** 设置当前处于重命名状态的节点 */
    setRenamingTarget: (target: RenamingTarget | null) => void;
    /** 仅当目标仍是指定节点时退出重命名，避免误清刚切换过去的新目标 */
    clearRenamingTarget: (id: string, type: NodeType) => void;
    /** 文章详情写入缓存 */
    setArticle: (id: string, article: Article) => void;
    /** 文件夹映射更新 */
    setFolderStatus: (id: string, options: Options) => void;
    /** 文件夹子节点追加 */
    appendFolderNodes: (id: string, nodes: TreeNode[]) => void;
    /** 追加新创建的节点，父目录还没有缓存时先补一个空实体 */
    appendCreatedNode: (parentId: string, node: TreeNode) => void;
    /** 完整目录查询替换子节点，不改变加载状态 */
    setFolderNodes: (id: string, nodes: TreeNode[]) => void;
    /** 文件夹初始化 */
    initFolder: (id: string, name: string, parentId: string | null) => void;
    /** 重命名成功后同步文章实体和目录树里的标题 */
    renameArticleNode: (id: string, title: string) => void;
    /** 重命名成功后同步文件夹实体和目录树里的名称 */
    renameFolderNode: (id: string, name: string) => void;
    /** 状态切换成功后同步目录树里的文件夹可见性 */
    updateFolderVisibility: (id: string, status: FolderVisibility) => void;
    /** 删除成功后把文章实体和目录树里的节点一起移除 */
    removeArticleNode: (id: string) => void;
    /** 删除成功后把文件夹实体、其所有后代缓存和目录树里的节点一起移除 */
    removeFolderNode: (id: string) => void;
    /** 移动文件夹节点 */
    moveFolderNode: (node: TreeNode, tar: TreeNode) => void;
}

export const useArticlesStore = create<ArticlesStoreState>()(
    devtools(
        immer((set) => ({
            articles: {},
            renamingTarget: null,
            // 根文件夹是个虚拟节点，页面一进来就能拿它发起第一层查询，不用等后端单独返回
            folders: {
                root: {
                    id: 'root',
                    folderName: '全部文章',
                    parentId: null,
                    children: [],
                    status: 'idle',
                },
            },

            setRenamingTarget: (target) => {
                set((state) => {
                    state.renamingTarget = target;
                });
            },

            clearRenamingTarget: (id, type) => {
                set((state) => {
                    if (state.renamingTarget?.id === id && state.renamingTarget?.type === type) {
                        state.renamingTarget = null;
                    }
                });
            },

            setArticle: (id, article) => {
                set((state) => {
                    // 详情整条写进缓存，后续再点这篇文章直接从这里取
                    state.articles[id] = article;
                });
            },

            setFolderStatus: (id, options) => {
                set((state) => {
                    const targetFolder = state.folders[id];
                    Object.assign(targetFolder, options);
                });
            },

            appendFolderNodes: (id, nodes) => {
                set((state) => {
                    const targetFolder = state.folders[id];

                    nodes.forEach((n) => {
                        if (
                            targetFolder.children.some(
                                (item) => item.id === n.id && item.type === n.type,
                            )
                        ) {
                            return;
                        }

                        // 直接整条塞进去，name、parentId 这些展示要用的字段不能丢
                        targetFolder.children.push(n);
                    });
                });
            },

            appendCreatedNode: (parentId, node) => {
                set((state) => {
                    // 父目录可能还没有展开过，没有实体时先补一个，名称和原来创建时的占位规则一致
                    if (!state.folders[parentId]) {
                        state.folders[parentId] = {
                            id: parentId,
                            folderName: parentId === 'root' ? '全部文章' : parentId,
                            parentId: null,
                            children: [],
                            status: 'idle',
                        };
                    }

                    state.folders[parentId].children.push(node);
                });
            },

            setFolderNodes: (id, nodes) => {
                set((state) => {
                    // 只有两类查询都成功时才替换完整目录。
                    state.folders[id].children = nodes;
                });
            },

            initFolder: (id, name, parentId) => {
                set((state) => {
                    state.folders[id] = {
                        id,
                        folderName: name,
                        parentId,
                        children: [],
                        status: 'idle',
                    };
                });
            },

            renameArticleNode: (id, title) => {
                set((state) => {
                    // 详情缓存里可能还没有这篇文章，有才更新
                    if (state.articles[id]) {
                        state.articles[id].title = title;
                    }

                    // 目录树里的节点是多处轻量引用，逐个文件夹找出同一个节点改掉
                    Object.values(state.folders).forEach((folder) => {
                        const node = folder.children.find(
                            (item) => item.type === 'article' && item.id === id,
                        );

                        if (node) {
                            node.name = title;
                        }
                    });
                });
            },

            renameFolderNode: (id, name) => {
                set((state) => {
                    // 文件夹实体只有展开或创建过才存在，存在才更新
                    if (state.folders[id]) {
                        state.folders[id].folderName = name;
                    }

                    // 目录树里的节点可能还没初始化实体，单独再扫一遍
                    Object.values(state.folders).forEach((folder) => {
                        const node = folder.children.find(
                            (item) => item.type === 'folder' && item.id === id,
                        );

                        if (node) {
                            node.name = name;
                        }
                    });
                });
            },

            updateFolderVisibility: (id, status) => {
                set((state) => {
                    Object.values(state.folders).forEach((folder) => {
                        const node = folder.children.find(
                            (item) => item.type === 'folder' && item.id === id,
                        );

                        if (node) {
                            node.status = status;
                        }
                    });
                });
            },

            removeArticleNode: (id) => {
                set((state) => {
                    const article = state.articles[id];

                    // 详情缓存里有就删掉，避免留下已经不存在的文章
                    delete state.articles[id];

                    if (
                        state.renamingTarget?.type === 'article' &&
                        state.renamingTarget.id === id
                    ) {
                        state.renamingTarget = null;
                    }

                    // 文章只属于一个文件夹，优先用实体上的 folder_id 反查父目录
                    let parentId: string | null;

                    if (article) {
                        parentId = article.folder_id ?? 'root';
                    } else {
                        // 实体没进过缓存时兜底扫一遍目录树，正常流程里创建文章都会写缓存
                        const hit = Object.values(state.folders).find((folder) =>
                            folder.children.some(
                                (item) => item.type === 'article' && item.id === id,
                            ),
                        );

                        parentId = hit?.id ?? null;
                    }

                    const parent = parentId ? state.folders[parentId] : undefined;

                    // 直接去父目录里移除这一个节点，不用全树过滤
                    if (parent) {
                        parent.children = parent.children.filter(
                            (item) => !(item.type === 'article' && item.id === id),
                        );
                    }
                });
            },

            removeFolderNode: (id) => {
                set((state) => {
                    const target = state.folders[id];

                    // 文件夹只属于一个父目录，用实体上的 parentId 反查，根目录用虚拟节点兜底
                    const parent = state.folders[target.parentId ?? 'root'];

                    // 顺着缓存关系收集全部子孙：文件夹实体里挂着子节点，
                    // 没展开过的文件夹 children 是空数组，遍历时自然跳过
                    const folderIds: string[] = [];
                    const articleIds: string[] = [];
                    const pending = [target.children];

                    while (pending.length > 0) {
                        const children = pending.pop() as TreeNode[];

                        children.forEach((item) => {
                            if (item.type === 'folder') {
                                folderIds.push(item.id);
                                pending.push(state.folders[item.id]?.children ?? []);
                            } else {
                                articleIds.push(item.id);
                            }
                        });
                    }

                    // 目标文件夹和子孙文件夹实体一起清掉
                    delete state.folders[id];

                    folderIds.forEach((folderId) => {
                        delete state.folders[folderId];
                    });

                    // 子孙文章的详情缓存一并清掉，没缓存的删除是空操作
                    articleIds.forEach((articleId) => {
                        delete state.articles[articleId];
                    });

                    // 如果正在重命名的节点恰好在被删子树里，同步退出重命名
                    if (
                        state.renamingTarget &&
                        ((state.renamingTarget.type === 'folder' &&
                            (state.renamingTarget.id === id ||
                                folderIds.includes(state.renamingTarget.id))) ||
                            (state.renamingTarget.type === 'article' &&
                                articleIds.includes(state.renamingTarget.id)))
                    ) {
                        state.renamingTarget = null;
                    }

                    // 最后去父目录里移除这个文件夹节点
                    parent.children = parent.children.filter(
                        (item) => !(item.type === 'folder' && item.id === id),
                    );
                });
            },

            moveFolderNode: (node, tar) => {
                set((state) => {
                    // 1. 找到拖拽节点的当前父文件夹
                    const curParent = state.folders[node.parentId ?? 'root'];

                    // 2. 在当前父文件夹中删除该拖拽节点
                    if (curParent) {
                        curParent.children = curParent.children.filter(
                            (item) => !(item.id === node.id && item.type === node.type),
                        );
                    }

                    // 3. 找到目标放置文件夹，并在其子节点数组里面加入当前拖拽节点
                    // 已经缓存过就不管，没缓存过就对目标文件夹进行初始化，status 保持 idle 使其后续请求能够正常发送
                    state.folders[tar.id] ??= {
                        id: tar.id,
                        folderName: tar.name,
                        parentId: tar.parentId,
                        children: [],
                        status: 'idle',
                    };

                    const nxtParent = state.folders[tar.id];
                    const parentId = tar.id === 'root' ? null : tar.id;

                    // 将移动后的节点直接追加到目标目录。
                    nxtParent.children.push({ ...node, parentId });

                    // 4. 如果是文件夹节点且已在 zustand 中有缓存，则应该同步修改该文件夹节点的父节点id
                    if (node.type === 'folder' && state.folders[node.id] !== undefined) {
                        state.folders[node.id].parentId = parentId;
                        state.folders[node.id].folderName = node.name;

                        return;
                    }

                    // 5. 如果是文件节点则去修改文章实体映射中的文件夹id
                    // 没有详情缓存时只移动树节点，不创建字段不完整的文章实体。
                    if (state.articles[node.id]) {
                        state.articles[node.id].folder_id = parentId;
                        state.articles[node.id].title = node.name;
                    }
                });
            },
        })),
    ),
);
