import sanitizeHtml from 'sanitize-html';

const allowedTags = ['b', 'strong', 'i', 'em', 'u', 's', 'del', 'a', 'code', 'pre', 'blockquote', 'p', 'ul', 'ol', 'li', 'br'];
const allowedAttributes = { a: ['href'] };
const allowedSchemes = ['http', 'https', 'mailto', 'tg', 'tel'];

/**
 * Normalize HTML to a Telegram-friendly subset:
 * - sanitize tags/attrs
 * - convert <br> to newlines and strip <p> wrappers into spacing
 */
export function formatHtmlForTelegram(input: string): string {
  const sanitized = sanitizeHtml(input || '', {
    allowedTags,
    allowedAttributes,
    allowedSchemes,
    transformTags: { br: 'br' },
  });
  return sanitized
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<p[^>]*>/gi, '')
    .trim();
}
