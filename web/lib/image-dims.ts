/**
 * The natural pixel size of a picked image, read in the browser before it is
 * uploaded.
 *
 * This is not a nicety: a plan image's natural width and height ARE the
 * coordinate space every polygon on it is stored in. Typing them by hand is
 * how a site plan ends up stretched and every plot lands in the wrong place,
 * so every plan uploader measures instead of asking.
 *
 * Returns null for anything the browser cannot decode as an image (a PDF site
 * plan, a corrupt file) — the caller keeps whatever dimensions it already had.
 */
export function imageDims(file: File): Promise<{ width: number; height: number } | null> {
  if (!file.type.startsWith('image/')) return Promise.resolve(null);

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(
        img.naturalWidth && img.naturalHeight
          ? { width: img.naturalWidth, height: img.naturalHeight }
          : null,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}
