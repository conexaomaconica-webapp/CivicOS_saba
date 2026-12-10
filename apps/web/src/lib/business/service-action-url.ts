export function serviceActionUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const link = value.trim();
  if (/\s|\\/.test(link) || link.startsWith('//')) return null;
  if (link.startsWith('/')) return link;
  if (!/^https?:\/\//i.test(link)) return null;
  try {
    return new URL(link).href;
  } catch {
    return null;
  }
}
