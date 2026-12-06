import { request } from './request';
import type {
    Article,
    GetArticleDetailResp,
    GetArticlesByFolderIDResp,
    MoveArticleReq,
    MoveArticleResp,
    RenameArticleReq,
    UpdateArticleReq,
    UploadArticleVideoResp,
} from '@/types/articles';

// 移动文章，返回后端实际保存的信息并向调用方传递失败原因。
export const moveArticle = async (body: MoveArticleReq, signal?: AbortSignal) => {
    return await request<MoveArticleResp>({
        method: 'POST',
        path: '/articles/move',
        body,
        credentials: 'include',
        signal,
    });
};

/** 获取文章详情 */
export const getArticleDetail = (id: string, signal?: AbortSignal) => {
    return request<GetArticleDetailResp>({
        path: '/articles/content',
        params: { id },
        credentials: 'include',
        signal,
    });
};

/** 文章列表与子文件夹列表独立查询 */
export const getArticlesByFolderID = async (folderId: string, signal?: AbortSignal) => {
    return await request<GetArticlesByFolderIDResp>({
        path: '/articles/list',
        params: { folder_id: folderId },
        credentials: 'include',
        signal,
    });
};

/** 新建文章 */
export const createArticle = async (folderId: string, signal?: AbortSignal) => {
    return await request<Article>({
        method: 'POST',
        path: '/articles/create',
        body: { folder_id: folderId },
        credentials: 'include',
        signal,
    });
};

/** 重命名文章标题 */
export const renameArticle = async (body: RenameArticleReq, signal?: AbortSignal) => {
    return await request<RenameArticleReq>({
        method: 'POST',
        path: '/articles/rename',
        body,
        credentials: 'include',
        signal,
    });
};

/** 删除文章，后端按 id 做软删除 */
export const deleteArticle = async (id: string, signal?: AbortSignal) => {
    return await request<null>({
        method: 'DELETE',
        path: `/articles/${id}`,
        credentials: 'include',
        signal,
    });
};

/** 修改文章内容 */
export const updateArticle = async (body: UpdateArticleReq, signal?: AbortSignal) => {
    return await request<Article>({
        method: 'POST',
        path: '/articles/update',
        body,
        credentials: 'include',
        signal,
    });
};

/** 上传单条文章视频到 R2，返回可供正文引用的 CDN 地址 */
export const uploadArticleVideo = async (
    articleId: string,
    file: File,
    signal?: AbortSignal,
) => {
    const formData = new FormData();
    formData.append('article_id', articleId);
    formData.append('file', file);

    return await request<UploadArticleVideoResp>({
        method: 'POST',
        path: '/articles/video',
        body: formData,
        credentials: 'include',
        signal,
    });
};
