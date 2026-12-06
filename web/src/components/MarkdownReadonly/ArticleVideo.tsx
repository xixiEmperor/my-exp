import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import styles from './MarkdownReadonly.module.scss';

interface Props {
    src: string;
}

// 未自带 hash 时补上极短时间片，让移动端 / Safari 在尚未播放时也能渲染首帧而非黑屏。
function withFirstFrameHint(url: string): string {
    return url.includes('#') ? url : `${url}#t=0.001`;
}

/**
 * 阅读页无声示意视频播放器：
 * 1. 默认静音循环并保留原生控制条，支持随时暂停和拖动进度；
 * 2. 滚入视口自动播放、滚出自动暂停，遵循系统减弱动效偏好并尊重用户的手动暂停。
 */
export default function ArticleVideo({ src }: Props) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const userPausedRef = useRef(false);
    const autoPausingRef = useRef(false);
    const reducedMotion = useReducedMotion();

    useEffect(() => {
        const video = videoRef.current;

        if (!video || reducedMotion || typeof IntersectionObserver === 'undefined') {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];

                if (!entry) {
                    return;
                }

                if (entry.isIntersecting) {
                    if (!userPausedRef.current && video.paused) {
                        void video.play().catch(() => {});
                    }

                    return;
                }

                if (!video.paused) {
                    autoPausingRef.current = true;
                    video.pause();
                }
            },
            { threshold: 0.35 },
        );

        observer.observe(video);

        return () => {
            observer.disconnect();
        };
    }, [reducedMotion]);

    const handlePlay = () => {
        userPausedRef.current = false;
    };

    const handlePause = () => {
        // 区分视口滚出触发的自动暂停与用户主动暂停。
        if (autoPausingRef.current) {
            autoPausingRef.current = false;

            return;
        }

        const video = videoRef.current;

        if (video && !video.ended) {
            userPausedRef.current = true;
        }
    };

    return (
        <div className={styles.videoWrap}>
            <video
                ref={videoRef}
                className={styles.video}
                src={withFirstFrameHint(src)}
                controls
                muted
                loop
                preload="metadata"
                playsInline
                onPlay={handlePlay}
                onPause={handlePause}
            />
        </div>
    );
}
