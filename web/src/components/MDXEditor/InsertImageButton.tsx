import { useRef, type ChangeEventHandler } from 'react';
import { IMAGE_FILE_ACCEPT } from '@/constants/articles';
import SiteIcon from '../SiteIcon/SiteIcon';
import style from './MDXToolbar.module.scss';

interface Props {
    disabled: boolean;
    uploading: boolean;
    onSelectFiles: (files: File[]) => Promise<void>;
}

/** 工具栏"插入图片"按钮，从本地选择图片后复用与粘贴一致的处理流程 */
export default function InsertImageButton({ disabled, uploading, onSelectFiles }: Props) {
    const inputRef = useRef<HTMLInputElement>(null);

    const handleChange: ChangeEventHandler<HTMLInputElement> = (event) => {
        const files = Array.from(event.target.files ?? []);

        // 立即清空 value，确保用户连续两次选择同一张图片也能再次触发 change 事件。
        event.target.value = '';

        if (files.length === 0) {
            return;
        }

        void onSelectFiles(files);
    };

    return (
        <>
            {/* 用隐藏的原生 file input 调起系统文件选择框，支持一次多选 */}
            <input
                ref={inputRef}
                type="file"
                accept={IMAGE_FILE_ACCEPT}
                multiple
                hidden
                onChange={handleChange}
            />
            <button
                type="button"
                className={style.toolButton}
                disabled={disabled || uploading}
                // 阻止 mousedown 抢占焦点，保留 CodeMirror 编辑区当前的光标选区位置。
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => inputRef.current?.click()}
                title="从本地选择图片插入到当前光标处（支持 PNG / JPG / WebP / GIF，单张最大 10MB）"
            >
                <SiteIcon name="image" />
                <span>{uploading ? '处理中…' : '插入图片'}</span>
            </button>
        </>
    );
}
