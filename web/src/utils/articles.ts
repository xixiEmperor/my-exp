import imageCompression from 'browser-image-compression';
import { CDN_BASE_URL } from '@/constants/articles';
import { getByImageId } from '@/utils/idb';

export async function toWebp(file: File): Promise<File> {
    return imageCompression(file, {
        fileType: 'image/webp',
        maxSizeMB: 1, // 压缩目标体积
        maxWidthOrHeight: 2048,
        initialQuality: 0.8,
        useWebWorker: true, // 放到 Worker，不阻塞主线程
    });
}

/** 通过 RIFF/WEBP/VP8X 文件头判断 WebP 是否包含动画帧，避免 canvas 压缩丢帧 */
export async function isAnimatedWebp(file: Blob): Promise<boolean> {
    // 只需要前 21 字节即可读到 VP8X 块的标志位，无需把整张图读进内存。
    const buffer = await file.slice(0, 21).arrayBuffer();

    if (buffer.byteLength < 21) {
        return false;
    }

    const bytes = new Uint8Array(buffer);
    // 校验 4 字节 FourCC 标识（0..3: RIFF，8..11: WEBP，12..15: VP8X）。
    const matchesFourCC = (offset: number, fourCC: string) =>
        bytes[offset] === fourCC.charCodeAt(0) &&
        bytes[offset + 1] === fourCC.charCodeAt(1) &&
        bytes[offset + 2] === fourCC.charCodeAt(2) &&
        bytes[offset + 3] === fourCC.charCodeAt(3);

    if (!matchesFourCC(0, 'RIFF') || !matchesFourCC(8, 'WEBP') || !matchesFourCC(12, 'VP8X')) {
        return false;
    }

    // 偏移 20 为 VP8X 标志字节，第 1 位（值为 2）为 1 时表示动画 WebP。
    return Math.floor(bytes[20] / 2) % 2 === 1;
}

/** 静态图压缩转 webp，GIF 和动画 WebP 保持原样以保留帧动画 */
export async function prepareImage(file: File): Promise<{ blob: Blob; ext: 'webp' | 'gif' }> {
    // GIF 经 canvas 重绘只保留第一帧，直接原样返回并保留 .gif 后缀。
    if (file.type === 'image/gif') {
        return { blob: file, ext: 'gif' };
    }

    // 动画 WebP 同样不能走 canvas 压缩，原样保留 .webp 后缀。
    if (file.type === 'image/webp' && (await isAnimatedWebp(file))) {
        return { blob: file, ext: 'webp' };
    }

    // 其余静态图片统一压缩转为 webp。
    const webpFile = await toWebp(file);

    return { blob: webpFile, ext: 'webp' };
}

export const subUrls = (markdown: string) => {
    const reg = /!\[[^\]]*\]\(([^)]+)\)/g;

    return [...markdown.matchAll(reg)].map((match) => match[1]);
};

/** 单张图片探测：CDN 能打开就保留原地址，失败时回退到 IndexedDB 里的本地 blob，返回处理后的预览正文 */
function probePreviewImage(url: string, content: string) {
    return new Promise<string>((resolve) => {
        const image = new Image();

        image.onload = () => {
            resolve(content);
        };

        image.onerror = async () => {
            try {
                // 从 URL 里取出图片 id，再到 IndexedDB 找对应的本地文件
                const res = new URL(url);
                const imageId = res.pathname.split('/')[3].split('.')[0];
                const tar = await getByImageId(imageId);

                if (tar) {
                    const previewUrl = URL.createObjectURL(tar.imageData);
                    resolve(content.replaceAll(url, previewUrl));

                    return;
                }

                resolve(content);
            } catch (e) {
                console.error('处理图片失败:', url, e);
                resolve(content);
            }
        };

        // 带独立查询参数探测，避免尚未上传时的 404 污染真实 URL 的 CDN 缓存
        const probeURL = url.startsWith(`${CDN_BASE_URL}/`) ? `${url}?preview=1` : url;
        image.src = probeURL;
    });
}

/**
 * 按顺序检查正文里的图片，返回替换过降级地址的正文。
 * 关闭预览后由调用方通过 isCancelled 跳过剩余探测。
 */
export function resolvePreviewContent(content: string, isCancelled: () => boolean) {
    return subUrls(content).reduce(async (pendingContent, url) => {
        const currentContent = await pendingContent;

        if (isCancelled()) {
            return currentContent;
        }

        return probePreviewImage(url, currentContent);
    }, Promise.resolve(content));
}
