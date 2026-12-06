// 换行由插入位置负责，匹配标记时不依赖 LF 或 CRLF。
export const SPLIT_FLAG = '<ArticleSeparator />';

export const CDN_BASE_URL = 'https://static.swifthire.top';

// 与后端 server/internal/constant/upload.go 中的 MaxImageBytes 保持一致（10MB）。
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// 允许插入的图片 MIME 类型；bmp 会在前端转为 webp 后再上传。
export const ALLOWED_IMAGE_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/bmp',
]);

export const IMAGE_FILE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

// 与后端 server/internal/constant/upload.go 中的 MaxVideoBytes 保持一致（50MB）。
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);

export const VIDEO_FILE_ACCEPT = 'video/mp4,video/webm,.mp4,.webm';
