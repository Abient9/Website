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
  'A', 'SPAN', 'FONT', 'HR', 'SUP', 'SUB',
]);

/** Tags removed together with everything inside them. */
const DROP_WITH_CONTENT = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT',
  'BUTTON', 'TEXTAREA', 'SELECT', 'IMG', 'VIDEO', 'AUDIO', 'SOURCE',
  'SVG', 'MATH', 'LINK', 'META', 'TITLE', 'HEAD', 'NOSCRIPT',
]);

/**
 * Fonts offered in the editor. No uploads needed: Times New Roman, Arial,
 * Georgia, Calibri, Courier New etc. are system fonts already on the
 * reader's device (with metric-compatible fallbacks on Linux/Android),
 * and Roboto/Open Sans/Lato/Montserrat/Poppins/Playfair Display/
 * Merriweather plus the site fonts load from Google Fonts.
 */
export const RICH_TEXT_FONTS: { label: string; stack: string }[] = [
  { label: 'Default (Manrope)', stack: 'Manrope, ui-sans-serif, system-ui, sans-serif' },
  { label: 'Times New Roman', stack: '"Times New Roman", Times, "Liberation Serif", Tinos, serif' },
  { label: 'Georgia', stack: 'Georgia, "Times New Roman", serif' },
  { label: 'Garamond', stack: 'Garamond, "Times New Roman", serif' },
  { label: 'Playfair Display', stack: '"Playfair Display", Georgia, serif' },
  { label: 'Merriweather', stack: 'Merriweather, Georgia, serif' },
  { label: 'Arial', stack: 'Arial, Helvetica, "Liberation Sans", Arimo, sans-serif' },
  { label: 'Helvetica', stack: 'Helvetica, Arial, sans-serif' },
  { label: 'Calibri', stack: 'Calibri, Carlito, Arial, sans-serif' },
  { label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', stack: 'Tahoma, Verdana, sans-serif' },
  { label: 'Trebuchet MS', stack: '"Trebuchet MS", Tahoma, sans-serif' },
  { label: 'Roboto', stack: 'Roboto, Arial, sans-serif' },
  { label: 'Open Sans', stack: '"Open Sans", Arial, sans-serif' },
  { label: 'Lato', stack: 'Lato, Arial, sans-serif' },
  { label: 'Montserrat', stack: 'Montserrat, Arial, sans-serif' },
  { label: 'Poppins', stack: 'Poppins, Arial, sans-serif' },
  { label: 'Sora', stack: 'Sora, Arial, sans-serif' },
  { label: 'Orbitron', stack: 'Orbitron, Arial, sans-serif' },
  { label: 'Courier New', stack: '"Courier New", Courier, monospace' },
  { label: 'JetBrains Mono', stack: '"JetBrains Mono", "Courier New", monospace' },
  { label: 'Comic Sans MS', stack: '"Comic Sans MS", "Comic Neue", cursive' },
  { label: 'Impact', stack: 'Impact, Haettenschweiler, sans-serif' },
  { label: 'Noto Naskh Arabic', stack: '"Noto Naskh Arabic", serif' },
];

const ALLOWED_FONT_NAMES = new Set([
  ...RICH_TEXT_FONTS.flatMap((f) =>
    f.stack.split(',').map((n) => n.trim().replace(/^["']|["']$/g, '').toLowerCase())
  ),
  'serif', 'sans-serif', 'monospace', 'cursive', 'geneva', 'courier', 'times',
]);

/** Returns a cleaned font-family stack, or null if any name is unknown. */
export function safeFontFamily(value: string): string | null {
  const names = value
    .split(',')
    .map((n) => n.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
  if (names.length === 0) return null;
  if (!names.every((n) => ALLOWED_FONT_NAMES.has(n.toLowerCase()))) return null;
  return names
    .map((n) => (/^[a-z]+$/i.test(n) ? n : `"${n}"`))
    .join(', ');
}

export const RICH_TEXT_FONT_SIZES_PT = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72,
];

const SAFE_COLOR =
  /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)|[a-z]{3,20})$/i;

function safeStyle(style: string): string {
  const kept: string[] = [];
  for (const decl of style.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const rawValue = decl.slice(idx + 1).trim();
    const value = rawValue.toLowerCase();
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
    } else if (prop === 'font-family') {
      const family = safeFontFamily(rawValue);
      if (family) kept.push(`font-family: ${family}`);
    } else if (prop === 'font-size') {
      // Some browsers write keyword/em/% sizes (e.g. Firefox writes
      // xxx-large for the biggest execCommand size). Convert everything
      // to points so a big size can never be silently dropped on save.
      const keywords: Record<string, number> = {
        'xx-small': 7.5, 'x-small': 9, small: 10, medium: 12,
        large: 14, 'x-large': 18, 'xx-large': 24, 'xxx-large': 36,
        smaller: 10, larger: 14,
      };
      let pt: number | null = keywords[value] ?? null;
      const m = value.match(/^(\d+(?:\.\d+)?)(pt|px|em|rem|%)$/);
      if (m) {
        const size = parseFloat(m[1]);
        pt =
          m[2] === 'px' ? size * 0.75
          : m[2] === 'pt' ? size
          : m[2] === '%' ? (size / 100) * 12
          : size * 12;
      }
      if (pt !== null && pt >= 6 && pt <= 96) {
        kept.push(`font-size: ${Math.round(pt * 10) / 10}pt`);
      }
    } else if (prop === 'line-height') {
      const m = value.match(/^(\d+(?:\.\d+)?)(%|em)?$/);
      if (m) {
        const n = parseFloat(m[1]);
        const ratio = m[2] === '%' ? n / 100 : n;
        if (ratio >= 0.8 && ratio <= 3) {
          kept.push(`line-height: ${Math.round(ratio * 100) / 100}`);
        }
      }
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
      const face =
        tag === 'FONT' ? safeFontFamily(el.getAttribute('face') ?? '') : null;
      const fontSize = tag === 'FONT' ? el.getAttribute('size') : null;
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
      if (tag === 'FONT' && face) el.setAttribute('face', face);
      if (tag === 'FONT' && fontSize && /^[1-7]$/.test(fontSize)) {
        el.setAttribute('size', fontSize);
      }
      clean(el);
    }
  };

  clean(doc.body);
  return doc.body.innerHTML.replace(/\u200b/g, '').trim();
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
    .replace(/\u200b/g, '')
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  return text.length === 0;
}
