import { EditorView } from '@codemirror/view';
import type { RefObject } from 'react';

type InsertImagesFn = (files: File[]) => Promise<void>;

/** 在 paste 事件同步阶段提取图片文件，同时兼容截图位图与资源管理器复制的文件 */
function extractClipboardImages(clipboardData: DataTransfer | null): File[] {
    if (!clipboardData) {
        return [];
    }

    // 优先读取 clipboardData.files：截图工具（位图）和资源管理器复制文件都会出现在这里。
    const fromFiles = Array.from(clipboardData.files).filter((file) =>
        file.type.startsWith('image/'),
    );

    if (fromFiles.length > 0) {
        return fromFiles;
    }

    // 部分浏览器"复制图片"可能只填充 items 而不填充 files，这里遍历 items 做兜底。
    const fromItems: File[] = [];

    for (const item of Array.from(clipboardData.items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
            const file = item.getAsFile();

            if (file) {
                fromItems.push(file);
            }
        }
    }

    return fromItems;
}

/** 拦截编辑器内的图片粘贴；纯文本等非图片粘贴返回 false，交给 CodeMirror 正常处理 */
export function imagePasteExtension(insertImagesRef: RefObject<InsertImagesFn>) {
    // domEventHandlers 会在 CodeMirror 内置粘贴逻辑之前执行，避免冒泡拦截过晚。
    return EditorView.domEventHandlers({
        paste(event, view) {
            // 只读状态（例如正在保存文章）不接管粘贴。
            if (view.state.readOnly) {
                return false;
            }

            // clipboardData 在事件循环结束后会被浏览器清空，必须在同步阶段取出 File 对象。
            const images = extractClipboardImages(event.clipboardData);

            // 如果不是图片，不做其他特殊处理，返回 false 交给 CodeMirror 走正常文本粘贴。
            if (images.length === 0) {
                return false;
            }

            // 确认是图片后再阻止默认粘贴，并把文件交给异步管线压缩、缓存与插入。
            event.preventDefault();
            void insertImagesRef.current(images);

            return true;
        },
    });
}
