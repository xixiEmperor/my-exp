import { Composition } from 'remotion';
import { HtmlDomParsing } from './compositions/HtmlDomParsing';
import { HtmlDomParsingCanvas } from './compositions/HtmlDomParsingCanvas';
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
        </>
    );
};
