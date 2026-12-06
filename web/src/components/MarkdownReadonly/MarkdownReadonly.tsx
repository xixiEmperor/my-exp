import { useCallback, useMemo, useState, type ComponentProps } from 'react';
import { useUIStore } from '@/stores/ui';
import Markdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSlug from 'rehype-slug';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/github-dark.css';
import styles from './MarkdownReadonly.module.scss';
import ImageLightbox from './ImageLightbox';
import MermaidDiagram from './MermaidDiagram';
import { remarkArticleSeparator, urlTransform } from '../../utils/markdown-plugin';

interface Props {
    isPreview?: boolean;
    content: string;
}

interface PreviewImage {
    src: string;
    alt?: string;
}

// 直接从组件类型里取插件字段的类型，不用额外依赖 unified 的类型包
type MarkdownProps = ComponentProps<typeof Markdown>;

// 插件数组放在模块作用域，保证每次渲染传进去的都是同一个引用，避免无意义的重新处理
const remarkPlugins: MarkdownProps['remarkPlugins'] = [remarkGfm, remarkArticleSeparator];

// rehype-slug 给标题补 id，右侧目录里的锚点链接才能跳到对应位置
const rehypePlugins: MarkdownProps['rehypePlugins'] = [
    rehypeSlug,
    [rehypeHighlight, { ignore: ['mermaid', 'video'] }],
];

// 仅放行 http(s) 与站内相对路径，拦截非法协议或协议相对地址。
function resolveVideoUrl(source: string): string | null {
    const trimmed = source.trim();

    if (!trimmed) {
        return null;
    }

    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
        return trimmed;
    }

    try {
        const parsed = new URL(trimmed);

        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.toString();
        }
    } catch {
        return null;
    }

    return null;
}

// 分隔提示使用站点已有的登录入口，按钮支持键盘操作。
const baseMarkdownComponents: MarkdownProps['components'] = {
    // 从原始代码节点读取文本，避免代码高亮影响图表解析。
    pre: ({ node, children, ...props }) => {
        const code = node?.children[0];
        const classNames =
            code?.type === 'element' &&
            code.tagName === 'code' &&
            Array.isArray(code.properties.className)
                ? code.properties.className
                : [];
        const languageClass = classNames.find(
            (name): name is string => typeof name === 'string' && name.startsWith('language-'),
        );
        const language = languageClass?.slice('language-'.length);

        if (code?.type === 'element' && code.tagName === 'code' && language === 'mermaid') {
            const source = code.children
                .map((child) => (child.type === 'text' ? child.value : ''))
                .join('');

            return <MermaidDiagram source={source} />;
        }

        if (code?.type === 'element' && code.tagName === 'code' && language === 'video') {
            const source = code.children
                .map((child) => (child.type === 'text' ? child.value : ''))
                .join('');
            const src = resolveVideoUrl(source);

            if (!src) {
                return <pre {...props}>{children}</pre>;
            }

            return (
                <div className={styles.videoWrap}>
                    <video
                        className={styles.video}
                        src={src}
                        controls
                        preload="metadata"
                        playsInline
                    />
                </div>
            );
        }

        if (language) {
            return (
                <div className={styles.codeBlock}>
                    <span className={styles.codeLanguage}>{language}</span>
                    <pre {...props}>{children}</pre>
                </div>
            );
        }

        return <pre {...props}>{children}</pre>;
    },
    div: ({ className, children }) => {
        if (className !== styles.separator) {
            return <div className={className}>{children}</div>;
        }

        return (
            <div className={styles.separator}>
                <span>
                    <button
                        type="button"
                        className={styles.login}
                        onClick={() => useUIStore.getState().openLogin()}
                    >
                        登录
                    </button>
                    后继续查看完整内容
                </span>
            </div>
        );
    },
};

export default function MarkdownReadonly({ content, isPreview = false }: Props) {
    const [previewImage, setPreviewImage] = useState<PreviewImage | null>(null);

    const openImagePreview = useCallback((src: string, alt?: string) => {
        setPreviewImage({ src, alt });
    }, []);

    const closeImagePreview = useCallback(() => {
        setPreviewImage(null);
    }, []);

    // 仅依赖稳定的 openImagePreview 回调，确保开关预览弹窗时不触发整篇 Markdown 和 Mermaid 重渲染。
    const components = useMemo<MarkdownProps['components']>(
        () => ({
            ...baseMarkdownComponents,
            img: ({ className, src, alt, ...props }) => {
                const mergedClassName = className
                    ? `${styles.previewImage} ${className}`
                    : styles.previewImage;

                return (
                    <img
                        {...props}
                        src={src}
                        alt={alt}
                        loading="lazy"
                        className={mergedClassName}
                        onClick={(event) => {
                            // 包在链接里的图片（如徽章）优先走链接跳转，不弹出图片预览。
                            if (!src || event.currentTarget.closest('a')) {
                                return;
                            }

                            openImagePreview(src, alt);
                        }}
                    />
                );
            },
        }),
        [openImagePreview],
    );

    return (
        <>
            <Markdown
                remarkPlugins={remarkPlugins}
                rehypePlugins={rehypePlugins}
                components={components}
                urlTransform={isPreview ? urlTransform : defaultUrlTransform}
            >
                {content}
            </Markdown>
            {previewImage && (
                <ImageLightbox
                    src={previewImage.src}
                    alt={previewImage.alt}
                    onClose={closeImagePreview}
                />
            )}
        </>
    );
}
