export interface P2LPlayerInstance {
    clips: string[];
    expressions: string[];
    hitAreas: string[];
    view: { zoom: number; x: number; y: number };
    play: (id: string | null) => void;
    expression: (id: string | null) => void;
    lookAt: (x: number, y: number) => void;
    hitTest: (clientX: number, clientY: number) => string | null;
    setParameter: (id: string, value: number) => void;
    stop: () => void;
}

export declare class P2LPlayer {
    static create(
        canvas: HTMLCanvasElement,
        wasmUrl: string,
        rigUrl: string,
    ): Promise<P2LPlayerInstance>;
}
