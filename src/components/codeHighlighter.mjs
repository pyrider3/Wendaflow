import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import python from "highlight.js/lib/languages/python";
import bash from "highlight.js/lib/languages/bash";
import shell from "highlight.js/lib/languages/shell";
import json from "highlight.js/lib/languages/json";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import scss from "highlight.js/lib/languages/scss";
import sql from "highlight.js/lib/languages/sql";
import go from "highlight.js/lib/languages/go";
import rust from "highlight.js/lib/languages/rust";
import java from "highlight.js/lib/languages/java";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import yaml from "highlight.js/lib/languages/yaml";
import markdown from "highlight.js/lib/languages/markdown";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import php from "highlight.js/lib/languages/php";
import ruby from "highlight.js/lib/languages/ruby";
import swift from "highlight.js/lib/languages/swift";
import kotlin from "highlight.js/lib/languages/kotlin";
import lua from "highlight.js/lib/languages/lua";
import ini from "highlight.js/lib/languages/ini";
import plaintext from "highlight.js/lib/languages/plaintext";

const LANGUAGES = {
  javascript, js: javascript, jsx: javascript, mjs: javascript, cjs: javascript,
  typescript, ts: typescript, tsx: typescript,
  python, py: python,
  bash, sh: bash, zsh: bash,
  shell, console: shell,
  json, jsonc: json,
  xml, html: xml, svg: xml, vue: xml,
  css, scss,
  sql,
  go, golang: go,
  rust, rs: rust,
  java,
  c, h: c,
  cpp, "c++": cpp, cc: cpp, hpp: cpp,
  csharp, cs: csharp,
  yaml, yml: yaml,
  markdown, md: markdown,
  diff, patch: diff,
  dockerfile, docker: dockerfile,
  php,
  ruby, rb: ruby,
  swift,
  kotlin, kt: kotlin,
  lua,
  ini, toml: ini,
  plaintext, text: plaintext, txt: plaintext,
};

for (const [name, def] of Object.entries(LANGUAGES)) {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, def);
}

export function highlightCode(raw, language) {
  const code = raw.replace(/\n$/, "");
  const lang = (language || "").toLowerCase().trim();
  try {
    if (lang && hljs.getLanguage(lang)) {
      return { html: hljs.highlight(code, { language: lang, ignoreIllegals: true }).value, lang };
    }
    if (code.length <= 12000 && code.includes("\n")) {
      const auto = hljs.highlightAuto(code);
      if (auto.relevance >= 5) return { html: auto.value, lang: auto.language || lang };
    }
  } catch {}
  return { html: null, lang };
}
