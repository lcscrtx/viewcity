declare module '@mapbox/tiny-sdf' {
  export default class TinySDF {
    constructor(opts: { fontSize?: number; buffer?: number; radius?: number; cutoff?: number; fontFamily?: string; fontWeight?: string | number; fontStyle?: string });
    draw(char: string): {
      data: Uint8ClampedArray;
      width: number;
      height: number;
      glyphWidth: number;
      glyphHeight: number;
      glyphTop: number;
      glyphLeft: number;
      glyphAdvance: number;
    };
  }
}
