import React from "react";

// One stroke-icon set for the app chrome (top bar, rail), so no button relies on
// a text glyph that renders differently per platform.
const paths = {
  canvases: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  thread: "M4 6.5h11M9 12h11M4 17.5h11",
  library: "M4 5h16v14H4zM8.5 10.2h.01M20 16l-4.5-4.5L8 19",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8M12 17h.01",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6",
  undo: "M9 14 4 9l5-5M4 9h9a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5M20 9h-9a6 6 0 0 0 0 12h3",
  fit: "M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4",
  arrange: "M5 4h6v5H5zM13 15h6v5h-6zM5 15h6v5H5zM8 9v3h8v3",
  map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14",
  focus: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  group: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM7.5 8h4M7.5 12h4v4h-4ZM13.5 11h3v3h-3Z",
  export: "M12 4v11M8 8l4-4 4 4M5 15v4h14v-4",
  chat: "M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H10l-4.2 3.4c-.35.28-.8.03-.8-.42V15A2.5 2.5 0 0 1 5 12.5v-6ZM8.5 8.5h7M8.5 11.5h4.5",
  vault: "M5 4.5A1.5 1.5 0 0 1 6.5 3H18a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A1.5 1.5 0 0 1 5 19.5v-15ZM5 17.5h14M9 8h6M9 11.5h4",
};

export function AppIcon({ name }) {
  return (
    <svg className="app-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
