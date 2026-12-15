/**
 * Rich-text helpers for research notes.
 *
 * Notes are stored in the existing `notes.content` / `commands.notes` text
 * columns. New notes store a small, whitelisted subset of HTML produced by
 * RichTextEditor (headings, bold/italic/underline, lists, quotes, code,
 * links, alignment, text colour / highlight). Old notes are plain text and
 * are converted on the fly, so nothing already saved breaks.
 *
 * Sanitising matters: notes are readable by other signed-in users, so
 * rendered HTML must never carry scripts, event handlers or unsafe links.
 */

const ALLOWED_TAGS = new Set([
  'P', 'DIV', 'BR', 'H1', 'H2', 'H3', 'H4',
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE',
  'A', 'SPAN', 'FONT', 'HR',
]);

/** Tags removed together with everything inside them. */
const DROP_WITH_CONTENT = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT',
  'BUTTON', 'TEXTAREA', 'SELECT', 'IMG', 'VIDEO', 'AUDIO', 'SOURCE',
  'SVG', 'MATH', 'LINK', 'META', 'TITLE', 'HEAD', 'NOSCRIPT',
]);

const SAFE_COLOR =
  /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)|[a-z]{3,20})$/i;

function safeStyle(style: string): string {
  const kept: string[] = [];
  for (const decl of style.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const value = decl.slice(idx + 1).trim().toLowerCase();
    if (!value || /url\(|expression|javascript:/.test(value)) continue;
    if (
      (prop === 'color' || prop === 'background-color') &&
      SAFE_COLOR.test(value)
    ) {
      kept.push(`${prop}: ${value}`);
    } else if (
      prop === 'text-align' &&
      ['left', 'center', 'right', 'justify'].includes(value)
    ) {
      kept.push(`text-align: ${value}`);
    } else if (
      prop === 'font-weight' &&
      ['bold', 'normal', '600', '700'].includes(value)
    ) {
      kept.push(`font-weight: ${value}`);
    } else if (prop === 'font-style' && ['italic', 'normal'].includes(value)) {
      kept.push(`font-style: ${value}`);
    } else if (
      prop === 'text-decoration' &&
      ['underline', 'line-through', 'none'].includes(value)
    ) {
      kept.push(`text-decoration: ${value}`);
    }
  }
  return kept.join('; ');
}

function safeHref(href: string): string | null {
  const trimmed = href.trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  return null;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Plain text (old notes) -> paragraph HTML, preserving line breaks. */
export function plainTextToHtml(text: string): string {
  if (!text.trim()) return '';
  return text
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

const HTML_HINT =
  /<\/?(p|div|br|h[1-4]|strong|b|em|i|u|s|ul|ol|li|blockquote|pre|code|a|span|font|hr)\b[^>]*>/i;

export function looksLikeHtml(content: string): boolean {
  return HTML_HINT.test(content);
}

/** Whitelist-sanitise editor HTML. Safe to render with innerHTML. */
export function sanitizeRichText(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return plainTextToHtml(html.replace(/<[^>]*>/g, ''));
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const clean = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toUpperCase();

      if (DROP_WITH_CONTENT.has(tag)) {
        el.remove();
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        // Unwrap unknown tags, keeping their (cleaned) children.
        clean(el);
        el.replaceWith(...Array.from(el.childNodes));
        continue;
      }

      // Strip every attribute except the few we explicitly allow.
      const style = el.getAttribute('style');
      const href = tag === 'A' ? safeHref(el.getAttribute('href') ?? '') : null;
      const color = tag === 'FONT' ? el.getAttribute('color') : null;
      for (const attr of Array.from(el.attributes)) {
        el.removeAttribute(attr.name);
      }
      if (style) {
        const filtered = safeStyle(style);
        if (filtered) el.setAttribute('style', filtered);
      }
      if (tag === 'A') {
        if (href) {
          el.setAttribute('href', href);
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
      }
      if (tag === 'FONT' && color && SAFE_COLOR.test(color.trim())) {
        el.setAttribute('color', color.trim());
      }
      clean(el);
    }
  };

  clean(doc.body);
  return doc.body.innerHTML.trim();
}

/** Stored content (rich HTML or legacy plain text) -> safe HTML to render. */
export function contentToHtml(content: string): string {
  if (!content) return '';
  return looksLikeHtml(content)
    ? sanitizeRichText(content)
    : plainTextToHtml(content);
}

/** True when the editor content has no visible text. */
export function isRichTextEmpty(content: string): boolean {
  if (!content) return true;
  const text = content
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  return text.length === 0;
}
