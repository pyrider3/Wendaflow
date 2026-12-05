// Normalizes LaTeX math delimiters emitted by LLMs (\[...\] and \(...\)) into
// remark-math delimiters ($$...$$ and $...$) while strictly skipping fenced
// code blocks and inline code spans.

export function normalizeMathDelimiters(input) {
  if (!input || typeof input !== "string") return "";
  if (!input.includes("\\[") && !input.includes("\\(")) return input;

  // Split around fenced code blocks (``` or ~~~) so code is never touched.
  const fenceRegex = /(^|\n)([ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?\n[ \t]*(?:```|~~~)[ \t]*(?=\n|$)|[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*$)/g;
  let out = "";
  let last = 0;
  for (const match of input.matchAll(fenceRegex)) {
    const start = match.index + match[1].length;
    if (start > last) out += normalizeOutsideFences(input.slice(last, start));
    out += match[2];
    last = match.index + match[0].length;
  }
  if (last < input.length) out += normalizeOutsideFences(input.slice(last));
  return out;
}

function normalizeOutsideFences(chunk) {
  // Split around inline code spans (`...` / ``...``).
  const inlineCodeRegex = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g;
  let out = "";
  let last = 0;
  for (const match of chunk.matchAll(inlineCodeRegex)) {
    if (match.index > last) out += replaceMathTokens(chunk.slice(last, match.index));
    out += match[0];
    last = match.index + match[0].length;
  }
  if (last < chunk.length) out += replaceMathTokens(chunk.slice(last));
  return out;
}

function replaceMathTokens(text) {
  // Display math: \[ ... \] -> $$\n...\n$$
  const withDisplay = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, body) => {
    const trimmed = body.trim();
    return trimmed ? `\n$$\n${trimmed}\n$$\n` : "";
  });
  // Inline math: \( ... \) -> $...$
  return withDisplay.replace(/\\\((.+?)\\\)/g, (_, body) => {
    const trimmed = body.trim();
    return trimmed ? `$${trimmed}$` : "";
  });
}
