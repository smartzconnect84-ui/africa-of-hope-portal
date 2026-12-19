/** Ask the app to open the full-size image viewer (handled by ImageViewerHost). */
export interface ImageViewOptions {
  userId?: string | null;
  name?: string;
}

export function openImageView(
  url: string | null | undefined,
  alt?: string,
  options: ImageViewOptions = {},
) {
  if (!url || typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("aoh:open-image", {
      detail: {
        url,
        alt: alt || options.name || "Photo",
        name: options.name,
        userId: options.userId ?? null,
      },
    }),
  );
}
