/**
 * 1 Figma pixel, scaled to the rendered stage. Each stage defines `--u` as
 * `calc(100cqw / <design width>)`, so everything placed with `px()` keeps the
 * design's proportions at any width.
 */
export const px = (n: number) => `calc(var(--u) * ${n})`;
