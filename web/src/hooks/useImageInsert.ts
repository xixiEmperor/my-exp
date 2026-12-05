import { useCallback, useRef, useState, type RefObject } from 'react';
import { EditorView } from '@codemirror/view';
import { nanoid } from 'nanoid';
import { ALLOWED_IMAGE_TYPES, CDN_BASE_URL, MAX_IMAGE_BYTES } from '@/constants/articles';
import { prepareImage } from '@/utils/articles';
import { addCache, getByArticleHash, type DBValue } from '@/utils/idb';
import { toast } from '@/utils/toast';

interface Options {
    viewRef: RefObject<EditorView | null>;
    articleId: string;
}

/** 计算二进制内容的 SHA-256 十六进制摘要，用于同文章内图片去重 */
async function hashBlob(blob: Blob) {
    const buffer = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);

    return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

/** 创建上传后对应的 CDN URL，静态图固定 .webp，GIF 动图保留 .gif */
function buildImageCdnUrl(articleId: string, imageId: string, ext: 'webp' | 'gif') {
    return `${CDN_BASE_URL}/my-exp/${articleId}/${imageId}.${ext}`;
}

/** 处理单张图片：校验格式 -> 按文章+hash 去重 -> 静图转 webp / 动图原样 -> 校验体积 -> 写入 DB */
async function processImageFile(file: File, articleId: string): Promise<string | null> {
    // 非白名单图片（如 SVG 等）直接跳过并提示，与后端上传校验保持一致。
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        toast.warning(`不支持的图片格式：${file.name || file.type || '未知类型'}`);

        return null;
    }

    try {
        // 先基于原文件计算 hash 查缓存，当前文章已存在相同图片时直接复用 URL，省去重复压缩。
        const hash = await hashBlob(file);
        const cached = await getByArticleHash(articleId, hash);

        if (cached) {
            return cached.cdnURL;
        }

        // 静态图压缩为 webp，GIF 和动画 WebP 跳过压缩以保留帧动画。
        const { blob, ext } = await prepareImage(file);

        // 压缩后再检查体积上限（10MB），避免大图在压缩前被误拒，同时与后端 MaxImageBytes 对齐。
        if (blob.size > MAX_IMAGE_BYTES) {
            toast.error(`图片超过 10MB 上限：${file.name || '剪贴板图片'}`);

            return null;
        }

        // 如果 DB 中没有当前文章的该 hash，生成新图片 id 并缓存到 DB。
        const imageId = nanoid();
        const cdnURL = buildImageCdnUrl(articleId, imageId, ext);

        // File 不会自动继承 Blob 的类型，需要显式传入图片类型。
        const mimeType = blob.type || (ext === 'gif' ? 'image/gif' : 'image/webp');
        const imageFile = new File([blob], `${imageId}.${ext}`, { type: mimeType });

        const value: DBValue = {
            id: `${articleId}:${imageId}`,
            imageId,
            imageData: imageFile,
            hash,
            cdnURL,
        };

        // 等待 IndexedDB 落盘完成后再返回 URL，避免预览降级读取时查不到刚插入的图片。
        await addCache(value);

        return cdnURL;
    } catch (error) {
        // 捕获读取或压缩图片时的异常，避免出现未处理的 Promise 拒绝。
        console.error('处理图片失败', error);
        toast.error(`图片处理失败：${file.name || '剪贴板图片'}`);

        return null;
    }
}

/** 统一处理粘贴和本地选图：校验、静图转 webp / 动图原样保留、按文章去重缓存，并插入光标处 */
export function useImageInsert({ viewRef, articleId }: Options) {
    const [uploading, setUploading] = useState(false);
    // 用计数而非布尔值跟踪并发插入任务，避免前一次任务结束把后一次任务的 loading 状态提前关掉。
    const activeTasksRef = useRef(0);

    const insertImages = useCallback(
        async (files: File[]) => {
            if (files.length === 0) {
                return;
            }

            // 没有编辑器实例或正在保存（只读）时不执行插入。
            const initialView = viewRef.current;

            if (!initialView || initialView.state.readOnly) {
                return;
            }

            activeTasksRef.current += 1;
            setUploading(true);

            try {
                // 顺序处理每张图，保证同批次选入相同图片时，后者也能命中前者刚写入 DB 的缓存。
                const insertedUrls = await files.reduce<Promise<string[]>>(
                    async (pendingUrls, file) => {
                        const urls = await pendingUrls;
                        const url = await processImageFile(file, articleId);

                        if (url) {
                            urls.push(url);
                        }

                        return urls;
                    },
                    Promise.resolve([]),
                );

                if (insertedUrls.length === 0) {
                    return;
                }

                // 异步处理期间编辑器可能卸载或进入只读状态，落笔前再次确认。
                const view = viewRef.current;

                if (!view || view.state.readOnly) {
                    return;
                }

                const insertText = insertedUrls.map((url) => `![图片](${url})`).join('\n');
                const pos = view.state.selection.main.head;

                // 多张图片合并在同一次事务中插入，撤销时一起撤回。
                view.dispatch({
                    changes: { from: pos, insert: insertText },
                    selection: { anchor: pos + insertText.length }, // 光标落到插入内容之后
                    scrollIntoView: true,
                });

                view.focus();
            } finally {
                activeTasksRef.current -= 1;

                if (activeTasksRef.current === 0) {
                    setUploading(false);
                }
            }
        },
        [articleId, viewRef],
    );

    return { insertImages, uploading };
}
