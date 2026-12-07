import { Composition } from 'remotion';
import { HtmlDomParsing } from './compositions/HtmlDomParsing';
import { HtmlDomParsingCanvas } from './compositions/HtmlDomParsingCanvas';
import { ScriptLoadingTimeline } from './compositions/ScriptLoadingTimeline';
import { ShadowDomEvents } from './compositions/ShadowDomEvents';
import { StreamingSsrFlow } from './compositions/StreamingSsrFlow';
import { TrustedTypesXss } from './compositions/TrustedTypesXss';
import { VirtualScrollWindow } from './compositions/VirtualScrollWindow';
import { theme } from './theme';

export const RemotionRoot = () => {
    return (
        <>
            <Composition
                id="HtmlDomParsing"
                component={HtmlDomParsing}
                durationInFrames={18 * theme.canvas.fps}
                fps={theme.canvas.fps}
                width={theme.canvas.width}
                height={theme.canvas.height}
            />
            <Composition
                id="HtmlDomParsingCanvas"
                component={HtmlDomParsingCanvas}
                durationInFrames={18 * theme.canvas.fps}
                fps={theme.canvas.fps}
                width={theme.canvas.width}
                height={theme.canvas.height}
            />
            <Composition
                id="ScriptLoadingTimeline"
                component={ScriptLoadingTimeline}
                durationInFrames={16 * theme.canvas.fps}
                fps={theme.canvas.fps}
                width={theme.canvas.width}
                height={theme.canvas.height}
            />
            <Composition
                id="ShadowDomEvents"
                component={ShadowDomEvents}
                durationInFrames={15 * theme.canvas.fps}
                fps={theme.canvas.fps}
                width={theme.canvas.width}
                height={theme.canvas.height}
            />
            <Composition
                id="VirtualScrollWindow"
                component={VirtualScrollWindow}
                durationInFrames={15 * theme.canvas.fps}
                fps={theme.canvas.fps}
                width={theme.canvas.width}
                height={theme.canvas.height}
            />
            <Composition
                id="TrustedTypesXss"
                component={TrustedTypesXss}
                durationInFrames={15 * theme.canvas.fps}
                fps={theme.canvas.fps}
                width={theme.canvas.width}
                height={theme.canvas.height}
            />
            <Composition
                id="StreamingSsrFlow"
                component={StreamingSsrFlow}
                durationInFrames={16 * theme.canvas.fps}
                fps={theme.canvas.fps}
                width={theme.canvas.width}
                height={theme.canvas.height}
            />
        </>
    );
};
