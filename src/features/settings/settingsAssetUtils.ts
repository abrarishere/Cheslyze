import type { AnnotationColor } from "../analysis/logic/types";

export function capitalize(value: AnnotationColor) {
  return value[0].toUpperCase() + value.slice(1);
}

export function isAudioFile(file: File) {
  return (
    ["audio/wav", "audio/x-wav", "audio/mpeg", "audio/ogg"].includes(file.type) ||
    /\.(wav|mp3|ogg)$/i.test(file.name)
  );
}

export function audioMimeType(file: File) {
  if (/\.mp3$/i.test(file.name) || file.type === "audio/mpeg") return "audio/mpeg";
  if (/\.ogg$/i.test(file.name) || file.type === "audio/ogg") return "audio/ogg";
  return "audio/wav";
}

export function fontMimeType(file: File) {
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
  switch (extension) {
    case "ttf":
      return "font/ttf";
    case "otf":
      return "font/otf";
    case "woff":
      return "font/woff";
    case "woff2":
      return "font/woff2";
    default:
      return null;
  }
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read the selected file."));
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

export function isPng(bytes: Uint8Array) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  return signature.every((byte, index) => bytes[index] === byte);
}

export async function loadPngImage(file: File): Promise<HTMLImageElement> {
  const source = await readFileAsDataUrl(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error(`Could not decode ${file.name} as a PNG image.`));
    image.src = source;
  });
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode the custom piece images."));
    }, "image/png");
  });
}

export function errorMessage(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback;
}
