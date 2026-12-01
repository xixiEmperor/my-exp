// 和后端 SplitFlag 保持一致，不包含换行，文章首尾也能正常分割。
import { SPLIT_FLAG } from '@/constants/articles';

// 编辑器需要不带首尾换行的标记，统一从文章常量取得。
export const ARTICLE_SEPARATOR = SPLIT_FLAG.trim();

// 统一换行符为 LF 并只保留最后一个分隔符，避免 FormData 产生的 CRLF 与 CodeMirror 内部 LF 不一致。
export function normalizeArticleSeparator(content: string) {
    const normalized = content.replace(/\r\n?/g, '\n');
    const last = normalized.lastIndexOf(ARTICLE_SEPARATOR);

    if (last < 0) return normalized;

    return normalized.slice(0, last).replaceAll(ARTICLE_SEPARATOR, '') + normalized.slice(last);
}
