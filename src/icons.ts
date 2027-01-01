/** A shape, and the size of the square or box it's in */
export type Icon = {
  path: string;
  width: number;
  height: number;
  /** How much of an icon's size to draw that at, as some leave room around the shape and some don't */
  fills: number;
  /** Drawn as lines, rather than filled */
  lines?: boolean;
};

const material = (path: string): Icon => ({ path, width: 48, height: 48, fills: 1.1 });
const awesome = (width: number, path: string): Icon => ({ path, width, height: 512, fills: 0.72 });
const ours = (path: string): Icon => ({ path, width: 24, height: 24, fills: 0.8, lines: true });

/**
 * The ones Stash uses for the same things, so they look familiar, or others from the same sets. Only what Stash has
 * nothing for is ours.
 */
export const ICONS = {
  // The player's, which are from Google's Material icons: Apache 2.0
  play: material("M16 10v28l22-14z"),
  pause: material("M12 38h8V10h-8v28zm16-28v28h8V10h-8z"),
  next: material("M12 36l17-12-17-12v24zm20-24v24h4V12h-4z"),
  previous: material("M12 12h4v24h-4zm7 12l17 12V12z"),
  sound: material(
    "M6 18v12h8l10 10V8L14 18H6zm27 6c0-3.53-2.04-6.58-5-8.05v16.11c2.96-1.48 5-4.53 5-8.06zM28 6.46v4.13c5.78 1.72 10 7.07 10 13.41s-4.22 11.69-10 13.41v4.13c8.01-1.82 14-8.97 14-17.54S36.01 8.28 28 6.46z",
  ),
  muted: material(
    "M33 24c0-3.53-2.04-6.58-5-8.05v4.42l4.91 4.91c.06-.42.09-.85.09-1.28zm5 0c0 1.88-.41 3.65-1.08 5.28l3.03 3.03C41.25 29.82 42 27 42 24c0-8.56-5.99-15.72-14-17.54v4.13c5.78 1.72 10 7.07 10 13.41zM8.55 6L6 8.55 15.45 18H6v12h8l10 10V26.55l8.51 8.51c-1.34 1.03-2.85 1.86-4.51 2.36v4.13c2.75-.63 5.26-1.89 7.37-3.62L39.45 42 42 39.45l-18-18L8.55 6zM24 8l-4.18 4.18L24 16.36V8z",
  ),
  rewind: material("M22 36V12L5 24l17 12zm1-12l17 12V12L23 24z"),
  forward: material("M8 36l17-12L8 12v24zm18-24v24l17-12-17-12z"),

  // The rest of Stash's, which are from Font Awesome Free by Fonticons, https://fontawesome.com: CC BY 4.0
  more: awesome(
    448,
    "M0 256a56 56 0 1 1 112 0 56 56 0 1 1 -112 0zm168 0a56 56 0 1 1 112 0 56 56 0 1 1 -112 0zm224-56a56 56 0 1 1 0 112 56 56 0 1 1 0-112z",
  ),
  exit: awesome(
    512,
    "M505 273c9.4-9.4 9.4-24.6 0-33.9L361 95c-6.9-6.9-17.2-8.9-26.2-5.2S320 102.3 320 112l0 80-112 0c-26.5 0-48 21.5-48 48l0 32c0 26.5 21.5 48 48 48l112 0 0 80c0 9.7 5.8 18.5 14.8 22.2s19.3 1.7 26.2-5.2L505 273zM160 96c17.7 0 32-14.3 32-32s-14.3-32-32-32L96 32C43 32 0 75 0 128L0 384c0 53 43 96 96 96l64 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-64 0c-17.7 0-32-14.3-32-32l0-256c0-17.7 14.3-32 32-32l64 0z",
  ),
  back: awesome(
    512,
    "M9.4 233.4c-12.5 12.5-12.5 32.8 0 45.3l160 160c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3L109.3 288 480 288c17.7 0 32-14.3 32-32s-14.3-32-32-32l-370.7 0 105.4-105.4c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0l-160 160z",
  ),
  close: awesome(
    384,
    "M55.1 73.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3L147.2 256 9.9 393.4c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L192.5 301.3 329.9 438.6c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3L237.8 256 375.1 118.6c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L192.5 210.7 55.1 73.4z",
  ),
  plus: awesome(
    448,
    "M256 64c0-17.7-14.3-32-32-32s-32 14.3-32 32l0 160-160 0c-17.7 0-32 14.3-32 32s14.3 32 32 32l160 0 0 160c0 17.7 14.3 32 32 32s32-14.3 32-32l0-160 160 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-160 0 0-160z",
  ),
  minus: awesome(
    448,
    "M0 256c0-17.7 14.3-32 32-32l384 0c17.7 0 32 14.3 32 32s-14.3 32-32 32L32 288c-17.7 0-32-14.3-32-32z",
  ),
  marker: awesome(
    384,
    "M0 188.6C0 84.4 86 0 192 0S384 84.4 384 188.6c0 119.3-120.2 262.3-170.4 316.8-11.8 12.8-31.5 12.8-43.3 0-50.2-54.5-170.4-197.5-170.4-316.8zM192 256a64 64 0 1 0 0-128 64 64 0 1 0 0 128z",
  ),
  // Stash's VR button
  kind: {
    ...awesome(
      640,
      "M576 64H64C28.7 64 0 92.7 0 128V384c0 35.3 28.7 64 64 64H184.4c24.2 0 46.4-13.7 57.2-35.4l32-64c8.8-17.5 26.7-28.6 46.3-28.6s37.5 11.1 46.3 28.6l32 64c10.8 21.7 33 35.4 57.2 35.4H576c35.3 0 64-28.7 64-64V128c0-35.3-28.7-64-64-64zM96 240a64 64 0 1 1 128 0A64 64 0 1 1 96 240zm384-64a64 64 0 1 1 0 128 64 64 0 1 1 0-128z",
    ),
    fills: 0.72,
  },

  // Stash's own, for the O count
  o: {
    path: "M22.855.758L7.875 7.024l12.537 9.733c2.633 2.224 6.377 2.937 9.77 1.518c4.826-2.018 7.096-7.576 5.072-12.413C33.232 1.024 27.68-1.261 22.855.758zm-9.962 17.924L2.05 10.284L.137 23.529a7.993 7.993 0 0 0 2.958 7.803a8.001 8.001 0 0 0 9.798-12.65zm15.339 7.015l-8.156-4.69l-.033 9.223c-.088 2 .904 3.98 2.75 5.041a5.462 5.462 0 0 0 7.479-2.051c1.499-2.644.589-6.013-2.04-7.523z",
    width: 36,
    height: 36,
    fills: 0.75,
  },

  // What's around the viewer: half a sphere, or a whole one, with a picture for each eye or without
  half3d: ours(
    "M1.500 17.500a10.500 10.500 0 0121 0M6.500 11.900H10l-2 2.300a1.700 1.700 0 11-1.800 2M13.500 11.900v5.600h1.500a2.800 2.800 0 000-5.600z",
  ),
  sphere3d: ours(
    "M12 1.500a10.500 10.500 0 100 21 10.500 10.500 0 000-21zM6.500 9.200H10l-2 2.300a1.700 1.700 0 11-1.800 2M13.500 9.200v5.600h1.500a2.800 2.800 0 000-5.600z",
  ),
  sphere: ours(
    "M12 1.500a10.500 10.500 0 100 21 10.500 10.500 0 000-21zM1.500 12h21M12 1.500c-6 6-6 15 0 21M12 1.500c6 6 6 15 0 21",
  ),
  reset: ours("M4 4v6h6M4.500 9.500a8.500 8.500 0 11-.800 5"),
  list: ours("M3 5.500h.010M8 5.500h13M3 12h.010M8 12h13M3 18.500h.010M8 18.500h13"),
  before: ours("M15 5l-7 7 7 7"),
  after: ours("M9 5l7 7-7 7"),
  up: ours("M5 15.500l7-7 7 7"),
  down: ours("M5 8.500l7 7 7-7"),
  browse: ours("M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z"),
  filter: ours("M3 4.500h18l-7 8.500v6l-4 2v-8z"),
  recentre: ours("M12 1v4M12 19v4M1 12h4M19 12h4M12 6.500a5.500 5.500 0 100 11 5.500 5.500 0 000-11z"),
  sliders: ours("M2 7h7M15 7h7M12 4a3 3 0 100 6 3 3 0 000-6zM2 17h3M11 17h11M8 14a3 3 0 100 6 3 3 0 000-6z"),
  screen: ours("M2 5h20v12H2zM8 21h8"),
} satisfies Record<string, Icon>;

export type IconName = keyof typeof ICONS;
