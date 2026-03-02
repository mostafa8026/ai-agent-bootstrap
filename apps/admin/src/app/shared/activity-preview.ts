const VERBOSE_PREVIEW_CAPTION_PATTERN = /\b(?:fonts?|text|sample)\s*:/i;

export const ACTIVITY_PREVIEW_CAPTION = 'recognition preview';

export function normalizeActivityPreviewCaption(caption?: string | null): string {
  const value = caption?.trim() ?? '';
  if (!value) {
    return ACTIVITY_PREVIEW_CAPTION;
  }
  if (VERBOSE_PREVIEW_CAPTION_PATTERN.test(value)) {
    return ACTIVITY_PREVIEW_CAPTION;
  }
  return value;
}
