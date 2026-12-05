export const DARK_THEMES = new Set([
  "contrast-black",
  "aurora",
  "dusk",
  "ocean",
  "obsidian",
  "blueprint",
  "terminal",
  "chalkboard",
  "coffee",
  "neon",
]);

export const BASE_THEMES = new Set(["contrast-light", "contrast-black"]);

export function resolveThemeAttributes(theme, customTone = "light") {
  const tone = theme === "custom"
    ? (customTone === "dark" ? "dark" : "light")
    : (DARK_THEMES.has(theme) ? "dark" : "light");
  const themeKind = BASE_THEMES.has(theme) ? "base" : "gallery";
  return { theme, tone, themeKind };
}
