import type { TreeNode } from './article-tree';

/** 未缓存 | 加载中 | 加载完成（包括空文件夹） | 加载失败 */
export type FolderStatus = 'idle' | 'loading' | 'loaded' | 'error';

/** 文件夹可见性状态，vip 态目前仅预留 */
export type FolderVisibility = 'published' | 'private' | 'vip';

export interface Folder {
    /** 文件夹 id */
    id: string;
    /** 文件夹名称 */
    folderName: string;
    /** 文件夹所属文件夹 id */
    parentId: string | null;
    /** 文件夹下子节点，这里不直接存Folder或Article，而是根据子节点的type和id从zustand里面现查，简化数据模型 */
    children: Array<TreeNode>;
    /** 文件夹状态 */
    status: FolderStatus;
}

// 文件夹资源响应不包含展示类型。
export interface FolderResp {
    id: string;
    name: string;
    parentId: string | null;
    status: FolderVisibility;
}

export interface CreateFolderReq {
    parent_id: string;
}

/** 重命名文件夹请求体，响应复用 FolderResp */
export interface RenameFolderReq {
    id: string;
    name: string;
}

/** 设置文件夹状态请求体 */
export interface SetFolderStatusReq {
    id: string;
    status: FolderVisibility;
}

export type GetFolderChildrenResp = FolderResp[];

// 移动文件夹时，parent_id 使用 root 表示根目录。
export interface MoveFolderReq {
    id: string;
    parent_id: string;
}

// 调整单个父目录下子文件夹和文章的组内顺序，parent_id 使用 root 表示根目录。
export interface SortFolderChildrenReq {
    parent_id: string;
    folder_ids: string[];
    article_ids: string[];
}
