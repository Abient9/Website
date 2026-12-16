import type { BookEntry, CommandEntry } from '@/data/vaultData';
import { contentToHtml } from '@/lib/richText';

/**
 * Builds a real .docx (Word) file combining notes, preserving the rich
 * formatting from the editor: headings, fonts, sizes, colours, highlight,
 * bold/italic/underline/strikethrough, lists, alignment, line spacing,
 * links, quotes and code blocks. The `docx` library is loaded on demand
 * so it never slows down the main site bundle.
 */

type Docx = typeof import('docx');
type Paragraph = InstanceType<Docx['Paragraph']>;
type Run = InstanceType<Docx['TextRun']> | InstanceType<Docx['ExternalHyperlink']>;

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  font?: string;
  sizePt?: number;
  color?: string;
  highlight?: string;
  superScript?: boolean;
  subScript?: boolean;
  code?: boolean;
}

const LEGACY_FONT_SIZE_PT = [8, 10, 12, 14, 18, 24, 36];
const KEYWORD_SIZE_PT: Record<string, number> = {
  'xx-small': 7.5, 'x-small': 9, small: 10, medium: 12,
  large: 14, 'x-large': 18, 'xx-large': 24, 'xxx-large': 36,
};

function parseColor(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  const hex = v.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    return h.slice(0, 6).toUpperCase();
  }
  const rgb = v.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (rgb) {
    return [rgb[1], rgb[2], rgb[3]]
      .map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }
  return undefined;
}

function parseFontSizePt(value: string): number | undefined {
  const v = value.trim().toLowerCase();
  if (KEYWORD_SIZE_PT[v]) return KEYWORD_SIZE_PT[v];
  const m = v.match(/^(\d+(?:\.\d+)?)(pt|px|em|rem|%)$/);
  if (!m) return undefined;
  const n = parseFloat(m[1]);
  const pt = m[2] === 'px' ? n * 0.75 : m[2] === 'pt' ? n : m[2] === '%' ? (n / 100) * 12 : n * 12;
  return Math.min(96, Math.max(6, pt));
}

function styleFromElement(el: HTMLElement, parent: RunStyle): RunStyle {
  const next: RunStyle = { ...parent };
  const tag = el.tagName;
  if (tag === 'STRONG' || tag === 'B') next.bold = true;
  if (tag === 'EM' || tag === 'I') next.italics = true;
  if (tag === 'U') next.underline = true;
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') next.strike = true;
  if (tag === 'SUP') next.superScript = true;
  if (tag === 'SUB') next.subScript = true;
  if (tag === 'CODE') next.code = true;
  if (tag === 'FONT') {
    const face = el.getAttribute('face');
    if (face) next.font = face.split(',')[0].trim().replace(/^["']|["']$/g, '');
    const color = parseColor(el.getAttribute('color'));
    if (color) next.color = color;
    const size = el.getAttribute('size');
    if (size && LEGACY_FONT_SIZE_PT[Number(size) - 1]) {
      next.sizePt = LEGACY_FONT_SIZE_PT[Number(size) - 1];
    }
  }
  const style = el.style;
  if (style) {
    if (style.fontFamily) {
      next.font = style.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
    }
    if (style.fontSize) {
      const pt = parseFontSizePt(style.fontSize);
      if (pt) next.sizePt = pt;
    }
    const color = parseColor(style.color);
    if (color) next.color = color;
    const bg = parseColor(style.backgroundColor);
    if (bg) next.highlight = bg;
    if (style.fontWeight === 'bold' || Number(style.fontWeight) >= 600) next.bold = true;
    if (style.fontStyle === 'italic') next.italics = true;
    const deco = style.textDecorationLine || style.textDecoration || '';
    if (deco.includes('underline')) next.underline = true;
    if (deco.includes('line-through')) next.strike = true;
  }
  return next;
}

function makeRun(docx: Docx, text: string, style: RunStyle): Run {
  return new docx.TextRun({
    text,
    bold: style.bold,
    italics: style.italics,
    underline: style.underline ? { type: docx.UnderlineType.SINGLE } : undefined,
    strike: style.strike,
    font: style.code ? 'Consolas' : style.font,
    size: style.sizePt ? Math.round(style.sizePt * 2) : undefined,
    color: style.color,
    shading: style.highlight
      ? { type: docx.ShadingType.CLEAR, fill: style.highlight }
      : undefined,
    superScript: style.superScript,
    subScript: style.subScript,
  });
}

/** Inline runs for a node's children, inheriting formatting down the tree. */
function inlineRuns(docx: Docx, node: Node, style: RunStyle, out: Run[]): void {
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = (child.textContent ?? '').replace(/\u200b/g, '');
      if (text) out.push(makeRun(docx, text, style));
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    if (el.tagName === 'BR') {
      out.push(new docx.TextRun({ break: 1 }));
      return;
    }
    const childStyle = styleFromElement(el, style);
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') ?? '';
      const inner: Run[] = [];
      inlineRuns(docx, el, { ...childStyle, color: childStyle.color ?? '0563C1', underline: true }, inner);
      if (/^(https?:\/\/|mailto:)/i.test(href) && inner.length) {
        out.push(
          new docx.ExternalHyperlink({
            link: href,
            children: inner as InstanceType<Docx['TextRun']>[],
          })
        );
      } else {
        out.push(...inner);
      }
      return;
    }
    inlineRuns(docx, el, childStyle, out);
  });
}

const BLOCK_TAGS = new Set([
  'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'PRE', 'UL', 'OL', 'LI', 'HR',
]);

function alignmentOf(docx: Docx, el: HTMLElement) {
  const align = (el.style?.textAlign || el.getAttribute('align') || '').toLowerCase();
  if (align === 'center') return docx.AlignmentType.CENTER;
  if (align === 'right') return docx.AlignmentType.RIGHT;
  if (align === 'justify') return docx.AlignmentType.JUSTIFIED;
  return undefined;
}

function lineSpacingOf(el: HTMLElement): number | undefined {
  const lh = el.style?.lineHeight;
  if (!lh) return undefined;
  const n = parseFloat(lh);
  if (!Number.isFinite(n)) return undefined;
  const ratio = lh.includes('%') ? n / 100 : n;
  return Math.round(Math.min(3, Math.max(0.8, ratio)) * 240);
}

/** Convert one note's stored rich HTML into Word paragraphs. */
function htmlToParagraphs(docx: Docx, html: string): Paragraph[] {
  const doc = new DOMParser().parseFromString(contentToHtml(html), 'text/html');
  const paragraphs: Paragraph[] = [];

  const pushBlock = (el: HTMLElement, listLevel?: number, ordered?: boolean) => {
    const tag = el.tagName;
    if (tag === 'HR') {
      paragraphs.push(
        new docx.Paragraph({
          border: { bottom: { style: docx.BorderStyle.SINGLE, size: 6, color: 'B0B0B0' } },
          spacing: { before: 120, after: 120 },
        })
      );
      return;
    }
    if (tag === 'PRE') {
      const text = (el.textContent ?? '').replace(/\u200b/g, '');
      const runs: Run[] = [];
      text.split('\n').forEach((line, i) => {
        if (i > 0) runs.push(new docx.TextRun({ break: 1 }));
        if (line) runs.push(makeRun(docx, line, { code: true, sizePt: 10 }));
      });
      paragraphs.push(
        new docx.Paragraph({
          children: runs,
          shading: { type: docx.ShadingType.CLEAR, fill: 'F2F2F2' },
          spacing: { before: 80, after: 80 },
        })
      );
      return;
    }
    const baseStyle: RunStyle = tag === 'BLOCKQUOTE' ? { italics: true } : {};
    const runs: Run[] = [];
    // Inline content only; nested blocks are handled by the walker.
    const holder = el.cloneNode(true) as HTMLElement;
    holder.querySelectorAll('p,div,h1,h2,h3,h4,blockquote,pre,ul,ol,li,hr').forEach((n) => n.remove());
    inlineRuns(docx, holder, styleFromElement(el, baseStyle), runs);
    if (!runs.length && tag !== 'LI') return;
    const heading =
      tag === 'H1' ? docx.HeadingLevel.HEADING_3
      : tag === 'H2' ? docx.HeadingLevel.HEADING_4
      : tag === 'H3' || tag === 'H4' ? docx.HeadingLevel.HEADING_5
      : undefined;
    paragraphs.push(
      new docx.Paragraph({
        children: runs,
        heading,
        alignment: alignmentOf(docx, el),
        spacing: { line: lineSpacingOf(el), after: 80 },
        indent:
          tag === 'BLOCKQUOTE'
            ? { left: 480 }
            : listLevel !== undefined
              ? { left: 480 * (listLevel + 1) }
              : undefined,
        bullet: listLevel !== undefined && !ordered ? { level: listLevel } : undefined,
        numbering:
          listLevel !== undefined && ordered
            ? { reference: 'cv-numbering', level: listLevel }
            : undefined,
      })
    );
  };

  const walk = (node: Node, listLevel: number, ordered: boolean) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.textContent ?? '').trim();
        if (text) {
          paragraphs.push(new docx.Paragraph({ children: [makeRun(docx, text, {})] }));
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const el = child as HTMLElement;
      if (el.tagName === 'UL' || el.tagName === 'OL') {
        walk(el, listLevel + 1, el.tagName === 'OL');
      } else if (el.tagName === 'LI') {
        pushBlock(el, Math.max(0, listLevel - 1), ordered);
        el.querySelectorAll(':scope > ul, :scope > ol').forEach((sub) =>
          walk(sub, listLevel + 1, sub.tagName === 'OL')
        );
      } else if (BLOCK_TAGS.has(el.tagName)) {
        pushBlock(el);
        // Nested blocks inside a block (rare) still get exported.
        el.querySelectorAll(':scope > p, :scope > div, :scope > ul, :scope > ol').forEach(
          (sub) => walk(sub.parentNode ?? el, listLevel, ordered)
        );
      } else {
        const runs: Run[] = [];
        inlineRuns(docx, el.parentNode ?? el, {}, runs);
        if (runs.length) paragraphs.push(new docx.Paragraph({ children: runs }));
      }
    });
  };

  walk(doc.body, 0, false);
  return paragraphs;
}

function metaLine(docx: Docx, text: string): Paragraph {
  return new docx.Paragraph({
    children: [new docx.TextRun({ text, size: 18, color: '666666', italics: true })],
    spacing: { after: 160 },
  });
}

async function buildDocx(title: string, subtitle: string, body: Paragraph[]): Promise<Blob> {
  const docx = await import('docx');
  const document = new docx.Document({
    creator: 'Cyber Vault',
    title,
    numbering: {
      config: [
        {
          reference: 'cv-numbering',
          levels: [0, 1, 2, 3, 4].map((level) => ({
            level,
            format: docx.LevelFormat.DECIMAL,
            text: `%${level + 1}.`,
            alignment: docx.AlignmentType.START,
            style: { paragraph: { indent: { left: 480 * (level + 1), hanging: 260 } } },
          })),
        },
      ],
    },
    styles: {
      default: {
        document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { after: 80 } } },
      },
    },
    sections: [
      {
        children: [
          new docx.Paragraph({ text: title, heading: docx.HeadingLevel.TITLE }),
          metaLine(docx, subtitle),
          ...body,
        ],
      },
    ],
  });
  return docx.Packer.toBlob(document);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function fileStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function slug(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
}

/** Combine every note in every book/course of a research section into one .docx. */
export async function downloadResearchSectionDocx(
  sectionLabel: string,
  books: BookEntry[]
): Promise<void> {
  const docx = await import('docx');
  const noteCount = books.reduce((sum, b) => sum + b.notes.length, 0);
  const body: Paragraph[] = [];
  if (!books.length) {
    body.push(new docx.Paragraph({ text: 'No books or courses in this section yet.' }));
  }
  books.forEach((book, bookIndex) => {
    if (bookIndex > 0) body.push(new docx.Paragraph({ pageBreakBefore: true }));
    body.push(
      new docx.Paragraph({ text: book.title, heading: docx.HeadingLevel.HEADING_1 })
    );
    body.push(
      metaLine(
        docx,
        [book.author, book.status, `${book.notes.length} note${book.notes.length === 1 ? '' : 's'}`]
          .filter(Boolean)
          .join('  ·  ')
      )
    );
    if (!book.notes.length) {
      body.push(new docx.Paragraph({ text: 'No notes yet.' }));
    }
    book.notes.forEach((note) => {
      body.push(
        new docx.Paragraph({ text: note.title, heading: docx.HeadingLevel.HEADING_2 })
      );
      if (note.content) body.push(...htmlToParagraphs(docx, note.content));
      if (note.code) {
        body.push(...htmlToParagraphs(docx, `<pre>${note.code.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`));
      }
    });
  });
  const blob = await buildDocx(
    `Cyber Vault — ${sectionLabel} Notes`,
    `${books.length} book${books.length === 1 ? '' : 's'} · ${noteCount} note${noteCount === 1 ? '' : 's'} · exported ${fileStamp()}`,
    body
  );
  downloadBlob(blob, `Cyber-Vault-${slug(sectionLabel)}-Notes-${fileStamp()}.docx`);
}

/** Combine command entries (title, command, notes) into one .docx. */
export async function downloadCommandsDocx(
  label: string,
  commands: CommandEntry[]
): Promise<void> {
  const docx = await import('docx');
  const body: Paragraph[] = [];
  if (!commands.length) {
    body.push(new docx.Paragraph({ text: 'No commands here yet.' }));
  }
  commands.forEach((entry) => {
    body.push(
      new docx.Paragraph({
        text: entry.title || 'Untitled command',
        heading: docx.HeadingLevel.HEADING_2,
      })
    );
    body.push(
      metaLine(docx, [entry.os.toUpperCase(), entry.category].filter(Boolean).join('  ·  '))
    );
    if (entry.command) {
      body.push(
        ...htmlToParagraphs(
          docx,
          `<pre>${entry.command.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`
        )
      );
    }
    if (entry.notes) body.push(...htmlToParagraphs(docx, entry.notes));
  });
  const blob = await buildDocx(
    `Cyber Vault — ${label}`,
    `${commands.length} command${commands.length === 1 ? '' : 's'} · exported ${fileStamp()}`,
    body
  );
  downloadBlob(blob, `Cyber-Vault-${slug(label)}-${fileStamp()}.docx`);
}
