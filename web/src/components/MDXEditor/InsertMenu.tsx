import { useEffect, useRef, useState, type ChangeEventHandler } from 'react';
import { IMAGE_FILE_ACCEPT, VIDEO_FILE_ACCEPT } from '@/constants/articles';
import SiteIcon from '../SiteIcon/SiteIcon';
import style from './MDXToolbar.module.scss';

interface Props {
    disabled: boolean;
    uploadingImage: boolean;
    uploadingVideo: boolean;
    onSelectImages: (files: File[]) => Promise<void>;
    onSelectVideo: (file: File) => Promise<void>;
    onInsertSeparator: () => void;
}

/** 编辑器“插入”下拉菜单：将图片、视频和阅读分隔符收纳到同一入口，避免工具栏过宽 */
export default function InsertMenu({
    disabled,
    uploadingImage,
    uploadingVideo,
    onSelectImages,
    onSelectVideo,
    onInsertSeparator,
}: Props) {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const videoInputRef = useRef<HTMLInputElement>(null);

    const busy = uploadingImage || uploadingVideo;
    let triggerLabel = '插入';

    if (uploadingVideo) {
        triggerLabel = '上传视频中…';
    } else if (uploadingImage) {
        triggerLabel = '处理图片中…';
    }

    // 点击外部或按 Esc 时收起菜单。
    useEffect(() => {
        if (!open) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    const handleImageChange: ChangeEventHandler<HTMLInputElement> = (event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';

        if (files.length === 0) {
            return;
        }

        void onSelectImages(files);
    };

    const handleVideoChange: ChangeEventHandler<HTMLInputElement> = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';

        if (!file) {
            return;
        }

        void onSelectVideo(file);
    };

    const handlePickImage = () => {
        setOpen(false);
        imageInputRef.current?.click();
    };

    const handlePickVideo = () => {
        setOpen(false);
        videoInputRef.current?.click();
    };

    const handleSeparator = () => {
        setOpen(false);
        onInsertSeparator();
    };

    return (
        <div ref={containerRef} className={style.insertMenu}>
            {/* 文件输入保持挂载在菜单面板之外，关闭弹层后仍可正常收到文件选择回调 */}
            <input
                ref={imageInputRef}
                type="file"
                accept={IMAGE_FILE_ACCEPT}
                multiple
                hidden
                onChange={handleImageChange}
            />
            <input
                ref={videoInputRef}
                type="file"
                accept={VIDEO_FILE_ACCEPT}
                hidden
                onChange={handleVideoChange}
            />

            <button
                type="button"
                className={style.insertTrigger}
                disabled={disabled || busy}
                aria-haspopup="menu"
                aria-expanded={open}
                // 阻止抢占焦点，保留 CodeMirror 编辑区当前光标位置。
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setOpen((prev) => !prev)}
                title="向当前光标处插入图片、视频或阅读分隔符"
            >
                <SiteIcon
                    name={busy ? 'loading' : 'plus'}
                    className={busy ? style.spinIcon : undefined}
                />
                <span>{triggerLabel}</span>
                {!busy && <SiteIcon name="chevronDown" className={style.insertCaret} />}
            </button>

            {open && (
                <div className={style.insertDropdown} role="menu" aria-label="插入内容">
                    <button
                        type="button"
                        role="menuitem"
                        className={style.insertItem}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={handlePickImage}
                    >
                        <span className={style.insertItemIcon}>
                            <SiteIcon name="image" />
                        </span>
                        <span className={style.insertItemText}>
                            <span className={style.insertItemTitle}>插入图片</span>
                            <span className={style.insertItemDesc}>
                                PNG / JPG / WebP / GIF，10MB 内
                            </span>
                        </span>
                    </button>

                    <button
                        type="button"
                        role="menuitem"
                        className={style.insertItem}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={handlePickVideo}
                    >
                        <span className={style.insertItemIcon}>
                            <SiteIcon name="video" />
                        </span>
                        <span className={style.insertItemText}>
                            <span className={style.insertItemTitle}>上传视频</span>
                            <span className={style.insertItemDesc}>
                                MP4 / WebM，50MB 内，直传 R2
                            </span>
                        </span>
                    </button>

                    <div className={style.insertDivider} role="separator" />

                    <button
                        type="button"
                        role="menuitem"
                        className={style.insertItem}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={handleSeparator}
                    >
                        <span className={style.insertItemIcon}>
                            <SiteIcon name="separator" />
                        </span>
                        <span className={style.insertItemText}>
                            <span className={style.insertItemTitle}>阅读分隔符</span>
                            <span className={style.insertItemDesc}>
                                游客仅预览上方，登录后看全文
                            </span>
                        </span>
                    </button>
                </div>
            )}
        </div>
    );
}
