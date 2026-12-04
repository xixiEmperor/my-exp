import { request } from './request';
import type {
    FolderResp,
    GetFolderChildrenResp,
    MoveFolderReq,
    RenameFolderReq,
    SetFolderStatusReq,
    SortFolderChildrenReq,
} from '@/types/folders';

// 调整单个父目录下文件夹与文章的组内排序。
export const sortFolderChildren = (body: SortFolderChildrenReq, signal?: AbortSignal) => {
    return request<null>({
        method: 'POST',
        path: '/folder/sort',
        body,
        credentials: 'include',
        signal,
    });
};

// 移动文件夹，返回后端实际保存的信息并向调用方传递失败原因。
export const moveFolder = async (body: MoveFolderReq, signal?: AbortSignal) => {
    return await request<FolderResp>({
        method: 'POST',
        path: '/folder/move',
        body,
        credentials: 'include',
        signal,
    });
};

export const getFolderChildren = async (id: string, signal?: AbortSignal) => {
    return await request<GetFolderChildrenResp>({
        path: '/folder/children',
        params: { id },
        credentials: 'include',
        signal,
    });
};

export const createFolder = async (parentId: string, signal?: AbortSignal) => {
    return await request<FolderResp>({
        method: 'POST',
        path: '/folder/create',
        body: { parent_id: parentId },
        credentials: 'include',
        signal,
    });
};

export const renameFolder = async (body: RenameFolderReq, signal?: AbortSignal) => {
    return await request<FolderResp>({
        method: 'POST',
        path: '/folder/rename',
        body,
        credentials: 'include',
        signal,
    });
};

/** 设置文件夹可见性状态（published / private / vip） */
export const setFolderStatus = async (body: SetFolderStatusReq, signal?: AbortSignal) => {
    return await request<null>({
        method: 'POST',
        path: '/folder/status',
        body,
        credentials: 'include',
        signal,
    });
};

/** 删除文件夹，后端会级联删除其中的全部子文件夹和文章 */
export const deleteFolder = async (id: string, signal?: AbortSignal) => {
    return await request<null>({
        method: 'DELETE',
        path: `/folder/${id}`,
        credentials: 'include',
        signal,
    });
};
