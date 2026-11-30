import { useEffect } from 'react';
import { useWeather } from '../../hooks/useWeather';
import { useHomeVisibility, useHomeDocumentHidden } from '../../hooks/useHomeExperience';
import { useHomeInteraction } from '../../stores/homeInteraction';
import WeatherArt, { type WeatherKind } from './WeatherArt';

function weatherKind(code?: number): WeatherKind {
    if (code === undefined) return 'unknown';

    if (code === 0) return 'sun';

    if (code === 1 || code === 2) return 'partly';

    if (code === 45 || code === 48) return 'fog';

    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';

    if (code >= 95) return 'storm';

    return code >= 51 ? 'rain' : 'cloud';
}

function buddyWeather(code: number) {
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 3;

    if (code >= 51) return 2;

    return code <= 1 ? 0 : 1;
}

export function HomeWeatherHanger() {
    const { reading, status, isLoading, hasError, load } = useWeather();
    const code = reading?.weatherCode;
    const visibility = useHomeVisibility<HTMLElement>();
    const pageHidden = useHomeDocumentHidden();
    useEffect(() => useHomeInteraction.getState().registerAction('weather', load), [load]);

    useEffect(() => {
        if (code === undefined) return;

        // 实况图形与左下角奶龙看板娘共用天气状态，未定位时不预设晴天。
        useHomeInteraction.getState().setWeatherIndex(buddyWeather(code));

        useHomeInteraction
            .getState()
            .react(['sunny', 'cloudy', 'rainy', 'snowy'][buddyWeather(code)]);
    }, [code]);

    useEffect(() => {
        if (!hasError) return;

        useHomeInteraction.getState().announce(status);
    }, [hasError, status]);

    const kind = weatherKind(code);
    let actionLabel = '获取天气';
    let actionIcon = '↗';

    if (isLoading) {
        actionLabel = '查询中';
        actionIcon = '↻';
    } else if (hasError) {
        actionLabel = '重试';
        actionIcon = '↻';
    } else if (reading) {
        actionLabel = '刷新';
        actionIcon = '↻';
    }

    return (
        <aside
            ref={visibility.ref}
            className={`weather-dock shell${pageHidden ? ' is-page-hidden' : ''}${visibility.visible ? ' is-in-view' : ''}${isLoading ? ' is-loading' : ''}${hasError ? ' is-error' : ''}`}
            data-weather-dock
            data-weather-kind={kind}
            data-loop
            aria-label="当地天气"
        >
            <button
                type="button"
                className="weather-widget"
                id="weather-toggle"
                disabled={isLoading}
                aria-busy={isLoading}
                onClick={load}
                aria-label={
                    reading
                        ? `${reading.location || reading.coordinates}，${reading.description}，${reading.temperature}摄氏度，点击刷新天气`
                        : '获取当前位置的天气'
                }
            >
                <span className="weather-pin" aria-hidden="true" />
                {/* 矢量原稿由项目提供，服务数据只选择图形，不参与 HTML 渲染。 */}
                <span className="weather-art" aria-hidden="true">
                    <WeatherArt kind={kind} />
                </span>
                <span className="weather-widget-copy">
                    <span className="weather-location">
                        {reading ? reading.location || reading.coordinates : '当前位置 · 尚未定位'}
                    </span>
                    <span className="weather-reading">
                        <span className="weather-desc">
                            {reading ? reading.description : '看看当地天气'}
                        </span>
                        {reading ? (
                            <span className="weather-temp">{`${reading.temperature}°C`}</span>
                        ) : null}
                    </span>
                </span>
                <small className="weather-action">
                    <span>{actionLabel}</span>
                    <span className="weather-action-icon" aria-hidden="true">
                        {actionIcon}
                    </span>
                </small>
            </button>
            <p className="weather-status">{status}</p>
        </aside>
    );
}
