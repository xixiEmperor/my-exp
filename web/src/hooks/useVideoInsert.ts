import { useCallback, useRef, useState, type RefObject } from 'react';
import { EditorView } from '@codemirror/view';
import { uploadArticleVideo } from '@/api/articles';
import { ALLOWED_VIDEO_TYPES, MAX_VIDEO_BYTES } from '@/constants/articles';
import { toast } from '@/utils/toast';

interface Options {
    viewRef: RefObject<EditorView | null>;
    articleId: string;
}

/** 结合 MIME 与扩展名做前置校验，避免部分系统未填充视频 MIME 时误判 */
function isSupportedVideoFile(file: File): boolean {
    if (file.type) {
        return ALLOWED_VIDEO_TYPES.has(file.type);
    }

    const lowerName = file.name.toLowerCase();

    return lowerName.endsWith('.mp4') || lowerName.endsWith('.webm');
}

/** 从本地选择视频后直传 R2，并将 video 代码块插入当前光标处 */
export function useVideoInsert({ viewRef, articleId }: Options) {
    const [uploading, setUploading] = useState(false);
    const activeTasksRef = useRef(0);

    const insertVideo = useCallback(
        async (file: File) => {
            const initialView = viewRef.current;

            if (!initialView || initialView.state.readOnly) {
                return;
            }

            if (!isSupportedVideoFile(file)) {
                toast.warning(`暂不支持的视频格式：${file.name || file.type || '未知类型'}（仅支持 MP4 / WebM）`);

                return;
            }

            if (file.size <= 0) {
                toast.warning('视频文件内容为空');

                return;
            }

            if (file.size > MAX_VIDEO_BYTES) {
                toast.error(`视频超过 50MB 上限：${file.name}`);

                return;
            }

            activeTasksRef.current += 1;
            setUploading(true);

            const loadingToastId = toast.loading('正在上传视频到云端，请稍候…');

            try {
                const { url } = await uploadArticleVideo(articleId, file);
                const view = viewRef.current;

                if (!view || view.state.readOnly) {
                    return;
                }

                const insertText = `\n\`\`\`video\n${url}\n\`\`\`\n`;
                const pos = view.state.selection.main.head;

                view.dispatch({
                    changes: { from: pos, insert: insertText },
                    selection: { anchor: pos + insertText.length },
                    scrollIntoView: true,
                });

                view.focus();
                toast.success('视频上传成功并已插入');
            } catch (error) {
                const message = error instanceof Error ? error.message : '视频上传失败，请稍后重试';
                toast.error(message);
            } finally {
                toast.dismiss(loadingToastId);
                activeTasksRef.current -= 1;

                if (activeTasksRef.current === 0) {
                    setUploading(false);
                }
            }
        },
        [articleId, viewRef],
    );

    return { insertVideo, uploading };
}
