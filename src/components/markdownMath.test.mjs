import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMathDelimiters } from "./markdownMath.mjs";

test("normalizeMathDelimiters converts LLM display and inline LaTeX delimiters", () => {
  const input = "Euler: \\(e^{i\\pi} + 1 = 0\\) and display:\n\\[\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}\\]";
  const out = normalizeMathDelimiters(input);
  assert.match(out, /\$e\^\{i\\pi\} \+ 1 = 0\$/);
  assert.match(out, /\$\$\n\\int_0\^\\infty e\^\{-x\^2\} dx = \\frac\{\\sqrt\{\\pi\}\}\{2\}\n\$\$/);
});

test("normalizeMathDelimiters leaves fenced code blocks and inline code untouched", () => {
  const input = [
    "Math \\(a+b\\) and code `\\(not_math\\)`.",
    "```tex",
    "\\[x^2 + y^2 = z^2\\]",
    "```",
    "After \\(c+d\\).",
  ].join("\n");
  const out = normalizeMathDelimiters(input);
  assert.ok(out.includes("Math $a+b$"), "converts inline math before code");
  assert.ok(out.includes("`\\(not_math\\)`"), "preserves inline code span");
  assert.ok(out.includes("```tex\n\\[x^2 + y^2 = z^2\\]\n```"), "preserves fenced code block");
  assert.ok(out.includes("After $c+d$."), "converts inline math after code fence");
});

test("normalizeMathDelimiters handles empty and plain strings safely", () => {
  assert.equal(normalizeMathDelimiters(""), "");
  assert.equal(normalizeMathDelimiters(null), "");
  assert.equal(normalizeMathDelimiters("Plain text with $x$ already."), "Plain text with $x$ already.");
});
