import { encode } from "uqr";

/** Cameras need this much white around it, in squares */
const MARGIN = 4;

/** What to draw for a QR code, as an SVG path in squares of 1, and how many of them it is across with its margin */
export function qrCode(text: string): { size: number; path: string } {
  const { data, size } = encode(text, { ecc: "M", border: MARGIN });
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : []))).join("");
  return { size, path };
}

/** Whether an address only leads to the computer it's opened on */
export const isOnlyHere = (hostname: string) => /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/.test(hostname);
