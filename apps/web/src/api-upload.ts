/** Multipart helpers for photo / branding uploads (JSON api() is unsuitable). */

import { API_BASE } from "./api-base";

function token(): string | null {
  return localStorage.getItem("avivfit_token");
}

function useCredentials(): RequestCredentials {
  return /^https?:\/\//i.test(API_BASE) ? "include" : "same-origin";
}

export async function apiUpload<T = unknown>(path: string, form: FormData): Promise<T> {
  const headers = new Headers();
  const t = token();
  if (t) headers.set("Authorization", `Bearer ${t}`);
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers,
    body: form,
    credentials: useCredentials(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || res.statusText || "העלאה נכשלה");
    (err as Error & { status: number }).status = res.status;
    throw err;
  }
  return data as T;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(",");
  const mime = /data:(.*?);/.exec(meta)?.[1] || "image/jpeg";
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export async function compressImageFile(file: File, max = 700): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("תמונה לא תקינה"));
      img.src = url;
    });
    const k = Math.min(1, max / Math.max(im.width, im.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(im.width * k);
    cv.height = Math.round(im.height * k);
    cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/jpeg", 0.82));
    if (!blob) throw new Error("דחיסת תמונה נכשלה");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
