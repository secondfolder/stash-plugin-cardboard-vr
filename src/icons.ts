/** Shapes in a 24 by 24 square. Filled, or drawn as lines if they start with "~" */
export const ICONS = {
  play: "M7 4l13 8-13 8z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  next: "M5 4l10 8-10 8zM16 4h3v16h-3z",
  previous: "M19 4L9 12l10 8zM5 4h3v16H5z",
  timeline: "M2 11h20v2H2zM8 7h4v10H8z",
  rewind: "M11 5v14l-9-7zM22 5v14l-9-7z",
  forward: "M13 5v14l9-7zM2 5v14l9-7z",
  recentre: "~M12 2v5M12 17v5M2 12h5M17 12h5M12 9a3 3 0 100 6 3 3 0 000-6z",
  more: "M3 10h4v4H3zM10 10h4v4h-4zM17 10h4v4h-4z",
  exit: "~M10 4H4v16h6M9 12h12M17 8l4 4-4 4",
  back: "~M20 12H4M10 6l-6 6 6 6",
  close: "~M6 6l12 12M18 6L6 18",
  plus: "~M12 4v16M4 12h16",
  minus: "~M4 12h16",
  marker: "M6 3h12v18l-6-5-6 5z",
  o: "M12 2c4 5 7 8.500 7 12a7 7 0 01-14 0c0-3.500 3-7 7-12z",
  sound: "M3 9h4l6-5v16l-6-5H3zM16 8h2v8h-2zM20 5h2v14h-2z",
  muted: "M3 9h4l6-5v16l-6-5H3zM15 8l1.500-1.500 6 9L21 17z",
  kind: "~M3 7h18v10h-5l-2-3h-4l-2 3H3z",
  screen: "~M2 5h20v12H2zM8 21h8",
} as const;

export type IconName = keyof typeof ICONS;
