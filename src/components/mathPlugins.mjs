import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

export const mathRemarkPlugins = [remarkMath];
export const mathRehypePlugins = [[rehypeKatex, { strict: false, throwOnError: false, trust: false }]];
