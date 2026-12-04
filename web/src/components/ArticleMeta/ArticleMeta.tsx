import SiteIcon, { type IconName } from '../SiteIcon/SiteIcon';
import { formatDate } from '@/utils/date';
import type { ArticleStatusMeta } from '@/utils/articleStatus';
import styles from './ArticleMeta.module.scss';

interface Props {
    /** 文章创建时间，接口返回的是 ISO 字符串，组件内部兼容 Date */
    createdAt: Date | string;
    /** 文章最后修改时间 */
    lastModifiedAt: Date | string;
    /** 文章浏览量 */
    views: number;
    /** 是否展示创建时间，后台编辑页默认展示，前台阅读页可以隐藏 */
    showCreatedAt?: boolean;
    // 正文底部可以补充排版类名，编辑页的窄侧栏继续使用默认样式。
    className?: string;
    // 后台传入状态，前台不展示此项。
    status?: 'published' | 'draft';
    // 后台传入的五种文章同步状态，优先于旧的 status 展示
    syncStatus?: ArticleStatusMeta;
}

const countFormatter = new Intl.NumberFormat('zh-CN');

// 文章详情页右侧的元信息，展示创建时间、最后修改时间和浏览量。
export default function ArticleMeta({
    createdAt,
    lastModifiedAt,
    views,
    showCreatedAt = true,
    className,
    status,
    syncStatus,
}: Props) {
    // 结构相同的几行数据交给数组驱动，后续增加字段只需要补一条记录
    const items: Array<{
        label: string;
        icon: IconName;
        value: string;
        stateCode?: ArticleStatusMeta['code'];
        title?: string;
    }> = [
        ...(showCreatedAt ? [{ label: '创建时间', icon: 'clock' as IconName, value: formatDate(createdAt) }] : []),
        { label: '最后修改', icon: 'renameFile', value: formatDate(lastModifiedAt) },
        {
            label: '浏览量',
            icon: 'gauge',
            value: countFormatter.format(Number.isFinite(views) ? views : 0),
        },
    ];

    if (syncStatus) {
        items.unshift({
            label: '文章状态',
            icon: 'renameFile',
            value: syncStatus.label,
            stateCode: syncStatus.code,
            title: syncStatus.description,
        });
    } else if (status) {
        // 兼容仅传 status 的调用方，使用原始时间判断正文是否已经保存到数据库。
        const createdTime = new Date(createdAt).getTime();
        const modifiedTime = new Date(lastModifiedAt).getTime();

        let stateLabel = status === 'published' ? '已发布正文 · 无更新' : '数据库草稿 · 无更新';

        if (Number.isFinite(createdTime) && createdTime === modifiedTime) {
            stateLabel = '未发布到数据库';
        }

        items.unshift({
            label: '文章状态',
            icon: 'renameFile',
            value: stateLabel,
        });
    }

    return (
        <section
            className={[styles.meta, className].filter(Boolean).join(' ')}
            aria-label="文章信息"
        >
            <p className={styles.title}>文章信息</p>
            <dl className={styles.list}>
                {items.map((item) => (
                    <div className={styles.item} key={item.label}>
                        <dt className={styles.label}>
                            <SiteIcon name={item.icon} size={13} />
                            <span>{item.label}</span>
                        </dt>
                        <dd
                            className={item.stateCode ? `${styles.value} ${styles.statusValue}` : styles.value}
                            data-state={item.stateCode}
                            title={item.title}
                        >
                            {item.value}
                        </dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
