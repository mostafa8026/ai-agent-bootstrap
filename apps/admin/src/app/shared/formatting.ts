export function formatResponseTime(
  seconds?: number | null,
  language?: string,
  options?: { emptyLabel?: string }
) {
  const emptyLabel = options?.emptyLabel ?? '—';
  if (seconds === undefined || seconds === null || Number.isNaN(seconds)) {
    return emptyLabel;
  }

  const isFa = language?.startsWith('fa') ?? false;
  const locale = isFa ? 'fa-IR' : 'en-US';
  const labels = isFa
    ? { ltMinute: '<1 دقیقه', minute: ' دقیقه', hour: ' ساعت', day: ' روز' }
    : { ltMinute: '<1m', minute: 'm', hour: 'h', day: 'd' };

  if (seconds < 60) return labels.ltMinute;

  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.round(minutes)}${labels.minute}`;

  const hours = minutes / 60;
  if (hours < 48) {
    const formattedHours = new Intl.NumberFormat(locale, {
      maximumFractionDigits: hours >= 10 ? 0 : 1,
    }).format(hours);
    return `${formattedHours}${labels.hour}`;
  }

  const days = hours / 24;
  const formattedDays = new Intl.NumberFormat(locale, {
    maximumFractionDigits: days >= 10 ? 0 : 1,
  }).format(days);
  return `${formattedDays}${labels.day}`;
}
