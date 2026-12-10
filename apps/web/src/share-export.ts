import serifUrl from "@fontsource/newsreader/files/newsreader-latin-400-normal.woff2?url";
import sansUrl from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2?url";
import type { ShareCard } from "./share-data";
import {
  renderShareSvg,
  SHARE_HEIGHT,
  SHARE_SANS,
  SHARE_SERIF,
  SHARE_WIDTH,
} from "./share-svg";
import type { ShareFonts } from "./share-svg";

let fonts: Promise<ShareFonts> | undefined;

async function embeddedFont(url: string, family: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("The image fonts could not be loaded.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== "wOF2")
    throw new Error("Invalid image font.");
  const face = await new FontFace(family, bytes).load();
  document.fonts.add(face);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return `data:font/woff2;base64,${btoa(binary)}`;
}

function loadFonts() {
  fonts ??= Promise.all([
    embeddedFont(serifUrl, SHARE_SERIF),
    embeddedFont(sansUrl, SHARE_SANS),
  ])
    .then(([serif, sans]) => ({ serif, sans }))
    .catch((error: unknown) => {
      fonts = undefined;
      throw error;
    });
  return fonts;
}

export async function createShareSvg(card: ShareCard) {
  const embedded = await loadFonts();
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw new Error("Image export is unavailable in this browser.");
  return renderShareSvg(card, embedded, (value, size, family) => {
    context.font = `${size}px "${family}"`;
    context.fontKerning = "normal";
    return context.measureText(value).width;
  });
}

async function loadImage(url: string) {
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error("Image rendering timed out.")),
        15_000,
      );
      image.onload = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      image.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("The image could not be rendered."));
      };
      image.src = url;
    });
    return image;
  } finally {
    image.onload = image.onerror = null;
  }
}

export async function sharePng(card: ShareCard): Promise<Blob> {
  const svg = await createShareSvg(card);
  const url = URL.createObjectURL(
    new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
  );
  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = SHARE_WIDTH;
    canvas.height = SHARE_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context)
      throw new Error("Image export is unavailable in this browser.");
    context.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error("PNG encoding timed out.")),
        15_000,
      );
      try {
        canvas.toBlob((blob) => {
          window.clearTimeout(timeout);
          resolve(blob);
        }, "image/png");
      } catch (error) {
        window.clearTimeout(timeout);
        reject(error);
      }
    });
    if (!png || png.type !== "image/png")
      throw new Error("PNG encoding failed.");
    const header = new DataView(await png.slice(0, 24).arrayBuffer());
    if (
      header.byteLength !== 24 ||
      header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(16) !== SHARE_WIDTH ||
      header.getUint32(20) !== SHARE_HEIGHT
    )
      throw new Error("PNG validation failed.");
    const pngUrl = URL.createObjectURL(png);
    try {
      const decoded = await loadImage(pngUrl);
      if (
        decoded.naturalWidth !== SHARE_WIDTH ||
        decoded.naturalHeight !== SHARE_HEIGHT
      )
        throw new Error("PNG validation failed.");
    } finally {
      URL.revokeObjectURL(pngUrl);
    }
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadShare(card: ShareCard) {
  const png = await sharePng(card);
  const url = URL.createObjectURL(png);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = card.filename;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
