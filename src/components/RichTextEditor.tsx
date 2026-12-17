import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  Undo2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  RICH_TEXT_FONT_SIZES_PT,
  RICH_TEXT_FONTS,
  contentToHtml,
  isRichTextEmpty,
} from '@/lib/richText';

interface RichTextEditorProps {
  /** Stored content: rich HTML from this editor, or legacy plain text. */
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Tailwind min-height class for the writing area. */
  minHeightClass?: string;
  autoFocus?: boolean;
  ariaLabel?: string;
}

type BlockStyle = 'p' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'pre';

const BLOCK_OPTIONS: { value: BlockStyle; label: string }[] = [
  { value: 'p', label: 'Normal text' },
  { value: 'h1', label: 'Heading 1' },
  { value: 'h2', label: 'Heading 2' },
  { value: 'h3', label: 'Heading 3' },
  { value: 'blockquote', label: 'Quote' },
  { value: 'pre', label: 'Code block' },
];

/**
 * Word-style editor for research notes: heading styles, bold / italic /
 * underline / strikethrough, lists, quote, code block, link, alignment,
 * text colour, highlight, undo / redo and clear formatting.
 * Emits HTML; callers sanitise before saving (see lib/richText).
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write your notes...',
  minHeightClass = 'min-h-[180px]',
  autoFocus = false,
  ariaLabel = 'Note editor',
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const [empty, setEmpty] = useState(() => isRichTextEmpty(value));
  const [block, setBlock] = useState<BlockStyle>('p');
  const [fontStack, setFontStack] = useState(RICH_TEXT_FONTS[0].stack);
  const [fontSizePt, setFontSizePt] = useState(12);
  const [lineHeight, setLineHeight] = useState('1.625');
  // Own undo/redo history. The browser's native undo stack gets corrupted
  // when toolbar actions rewrite the DOM (font/size normalisation), which
  // could duplicate text on Ctrl+Z, so history is tracked here instead.
  const suppressHistoryRef = useRef(false);
  const historyRef = useRef<{ undo: string[]; redo: string[]; current: string }>({
    undo: [],
    redo: [],
    current: '',
  });
  const [active, setActive] = useState<Record<string, boolean>>({});

  // Seed the editable area once; afterwards only sync external changes
  // (e.g. switching notes) while the user is not typing in it.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (lastEmittedRef.current === null) {
      el.innerHTML = contentToHtml(value);
      lastEmittedRef.current = value;
      historyRef.current = { undo: [], redo: [], current: el.innerHTML };
      setEmpty(isRichTextEmpty(el.innerHTML));
      if (autoFocus) el.focus();
    } else if (value !== lastEmittedRef.current && document.activeElement !== el) {
      el.innerHTML = contentToHtml(value);
      lastEmittedRef.current = value;
      historyRef.current = { undo: [], redo: [], current: el.innerHTML };
      setEmpty(isRichTextEmpty(el.innerHTML));
    }
  }, [value, autoFocus]);

  const emit = (recordHistory = true) => {
    const el = editorRef.current;
    if (!el) return;
    const html = isRichTextEmpty(el.innerHTML) ? '' : el.innerHTML;
    lastEmittedRef.current = html;
    setEmpty(html === '');
    if (recordHistory && !suppressHistoryRef.current) {
      const h = historyRef.current;
      if (html !== h.current) {
        h.undo.push(h.current);
        if (h.undo.length > 200) h.undo.shift();
        h.redo = [];
        h.current = html;
      }
    }
    onChange(html);
  };

  const restoreHistory = (html: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = html;
    lastEmittedRef.current = html;
    setEmpty(isRichTextEmpty(html));
    onChange(html);
    el.focus();
    // Put the caret at the end of the restored content.
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    refreshToolbar();
  };

  const undo = () => {
    const h = historyRef.current;
    const prev = h.undo.pop();
    if (prev === undefined) return;
    h.redo.push(h.current);
    h.current = prev;
    restoreHistory(prev);
  };

  const redo = () => {
    const h = historyRef.current;
    const next = h.redo.pop();
    if (next === undefined) return;
    h.undo.push(h.current);
    h.current = next;
    restoreHistory(next);
  };

  const refreshToolbar = () => {
    try {
      const fmt = String(document.queryCommandValue('formatBlock') || 'p')
        .toLowerCase()
        .replace(/[<>]/g, '');
      setBlock(
        (BLOCK_OPTIONS.some((o) => o.value === fmt) ? fmt : 'p') as BlockStyle
      );
      const sel = window.getSelection();
      const anchor = sel?.anchorNode;
      let anchorEl: HTMLElement | null =
        anchor?.nodeType === Node.ELEMENT_NODE
          ? (anchor as HTMLElement)
          : anchor?.parentElement ?? null;
      // Selection anchored on a block element: descend to the text inside.
      if (anchorEl && anchor?.nodeType === Node.ELEMENT_NODE) {
        const child = anchor.childNodes[sel?.anchorOffset ?? 0];
        if (child) {
          anchorEl =
            child.nodeType === Node.ELEMENT_NODE
              ? (child as HTMLElement)
              : child.parentElement;
        }
      }
      if (anchorEl && editorRef.current?.contains(anchorEl)) {
        // Inline styles on the element or its ancestors win over the
        // block's computed style (a sized span inside a paragraph).
        let sizePt: number | null = null;
        let family: string | null = null;
        let node: HTMLElement | null = anchorEl;
        while (node && node !== editorRef.current) {
          if (sizePt === null && node.style?.fontSize) {
            const m = node.style.fontSize.match(/^(\d+(?:\.\d+)?)(pt|px)$/);
            if (m) sizePt = m[2] === 'px' ? parseFloat(m[1]) * 0.75 : parseFloat(m[1]);
          }
          if (!family && node.style?.fontFamily) family = node.style.fontFamily;
          if (sizePt !== null && family) break;
          node = node.parentElement;
        }
        const cs = window.getComputedStyle(anchorEl);
        if (sizePt === null) sizePt = parseFloat(cs.fontSize) * 0.75;
        const rounded = Math.round(sizePt);
        if (RICH_TEXT_FONT_SIZES_PT.includes(rounded)) setFontSizePt(rounded);
        const firstFamily = (family || cs.fontFamily)
          .split(',')[0]
          .trim()
          .replace(/^["']|["']$/g, '')
          .toLowerCase();
        const match = RICH_TEXT_FONTS.find(
          (f) =>
            f.stack
              .split(',')[0]
              .trim()
              .replace(/^["']|["']$/g, '')
              .toLowerCase() === firstFamily
        );
        if (match) setFontStack(match.stack);
        const blockEl = anchorEl.closest('p,h1,h2,h3,blockquote,pre,li');
        if (blockEl instanceof HTMLElement && blockEl.style.lineHeight) {
          setLineHeight(blockEl.style.lineHeight);
        }
      }
      setActive({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'),
        insertUnorderedList: document.queryCommandState('insertUnorderedList'),
        insertOrderedList: document.queryCommandState('insertOrderedList'),
        justifyLeft: document.queryCommandState('justifyLeft'),
        justifyCenter: document.queryCommandState('justifyCenter'),
        justifyRight: document.queryCommandState('justifyRight'),
        justifyFull: document.queryCommandState('justifyFull'),
        superscript: document.queryCommandState('superscript'),
        subscript: document.queryCommandState('subscript'),
      });
    } catch {
      /* queryCommand* can throw when there is no selection; ignore. */
    }
  };

  useEffect(() => {
    document.addEventListener('selectionchange', refreshToolbar);
    return () => document.removeEventListener('selectionchange', refreshToolbar);
  }, []);

  const exec = (command: string, arg?: string, recordHistory = true) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      /* not supported everywhere */
    }
    document.execCommand(command, false, arg);
    emit(recordHistory);
    refreshToolbar();
  };

  const applyBlock = (next: BlockStyle) => {
    setBlock(next);
    exec('formatBlock', next === 'p' ? 'p' : next);
  };

  // Browsers emit legacy <font> tags for fontName/fontSize; convert them
  // to clean spans with inline styles so saved HTML stays tidy.
  const normalizeFontTags = (pendingSizePt?: number) => {
    const el = editorRef.current;
    if (!el) return;
    el.querySelectorAll('font').forEach((font) => {
      const span = document.createElement('span');
      const face = font.getAttribute('face');
      const color = font.getAttribute('color');
      const size = font.getAttribute('size');
      if (face) span.style.fontFamily = face;
      if (color) span.style.color = color;
      if (size === '7' && pendingSizePt) {
        span.style.fontSize = `${pendingSizePt}pt`;
      } else if (size) {
        const legacyPt = [8, 10, 12, 14, 18, 24, 36][Number(size) - 1];
        if (legacyPt) span.style.fontSize = `${legacyPt}pt`;
      }
      span.innerHTML = font.innerHTML;
      font.replaceWith(span);
      // A new size/font overrides any older one nested inside it, so
      // repeated changes don't pile up spans.
      span.querySelectorAll('span').forEach((inner) => {
        if (span.style.fontSize) inner.style.fontSize = '';
        if (span.style.fontFamily) inner.style.fontFamily = '';
        if (!inner.getAttribute('style')) {
          inner.replaceWith(...Array.from(inner.childNodes));
        }
      });
    });
    // Some browsers write keyword sizes on spans instead of <font> tags.
    const keywordPt: Record<string, number> = {
      'xx-small': 7.5, 'x-small': 9, small: 10, medium: 12,
      large: 14, 'x-large': 18, 'xx-large': 24, 'xxx-large': 36,
    };
    el.querySelectorAll('span').forEach((span) => {
      const kw = keywordPt[span.style.fontSize];
      if (kw) span.style.fontSize = `${pendingSizePt ?? kw}pt`;
    });
  };

  // With a collapsed cursor (no text selected), insert a styled span and
  // put the caret inside it, so the next typed words use the new
  // font/size. The zero-width space is stripped again when saving.
  const insertStyledSpan = (style: Partial<CSSStyleDeclaration>): boolean => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer)) return false;
    el.focus();
    const span = document.createElement('span');
    Object.assign(span.style, style);
    span.textContent = '\u200b';
    range.insertNode(span);
    const caret = document.createRange();
    caret.setStart(span.firstChild as Node, 1);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
    emit();
    return true;
  };

  const applyFontFamily = (stack: string) => {
    setFontStack(stack);
    if (insertStyledSpan({ fontFamily: stack })) return;
    // execCommand fires an input event with the intermediate <font> tag
    // state; keep that out of history so undo is one clean step.
    suppressHistoryRef.current = true;
    exec('fontName', stack, false);
    normalizeFontTags();
    suppressHistoryRef.current = false;
    emit();
  };

  const applyFontSize = (pt: number) => {
    setFontSizePt(pt);
    if (insertStyledSpan({ fontSize: `${pt}pt` })) return;
    // execCommand only knows sizes 1-7; apply 7 as a marker, then
    // rewrite those tags to the exact Word-style point size.
    suppressHistoryRef.current = true;
    exec('fontSize', '7', false);
    normalizeFontTags(pt);
    suppressHistoryRef.current = false;
    emit();
  };

  const applyLineHeight = (value: string) => {
    setLineHeight(value);
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const blockOf = (node: Node) =>
      (node.nodeType === Node.ELEMENT_NODE
        ? (node as HTMLElement)
        : node.parentElement
      )?.closest('p,h1,h2,h3,blockquote,pre,li');
    const startBlock = blockOf(range.startContainer);
    const endBlock =
      range.endOffset === 0 ? startBlock : blockOf(range.endContainer);
    const all = Array.from(el.querySelectorAll('p,h1,h2,h3,blockquote,pre,li'));
    const from = startBlock ? all.indexOf(startBlock as HTMLElement) : -1;
    const to = endBlock ? all.indexOf(endBlock as HTMLElement) : -1;
    const blocks =
      from >= 0 && to >= from ? all.slice(from, to + 1) : startBlock ? [startBlock] : [];
    const targets = blocks.length
      ? blocks
      : [el.querySelector('p,h1,h2,h3,blockquote,pre,li')].filter(Boolean);
    targets.forEach((b) => {
      (b as HTMLElement).style.lineHeight = value;
    });
    emit();
    el.focus();
  };

  const applyLink = () => {
    const url = window.prompt('Link URL (https://...)');
    if (!url) return;
    const trimmed = url.trim();
    if (!/^(https?:\/\/|mailto:)/i.test(trimmed)) return;
    exec('createLink', trimmed);
  };

  const applyHighlight = (color: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    // Chrome/Safari: hiliteColor. Firefox: backColor.
    if (!document.execCommand('hiliteColor', false, color)) {
      document.execCommand('backColor', false, color);
    }
    emit();
  };

  const toolBtn = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    isActive = false
  ) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={isActive}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
        isActive
          ? 'border-[#50E8F4]/60 bg-[#50E8F4]/20 text-[#50E8F4]'
          : 'border-transparent text-[#8FB8C4] hover:border-[#50E8F4]/15 hover:bg-white/[0.05] hover:text-[#C7F8FE]'
      )}
    >
      {icon}
    </button>
  );

  const divider = (
    <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-[#C7F8FE]/10" />
  );

  return (
    <div className="overflow-hidden rounded-xl border border-[#50E8F4]/15 bg-[#001619] focus-within:border-[#50E8F4]/60">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 border-b border-[#50E8F4]/10 bg-[#001619] px-2 py-1.5">
        <select
          aria-label="Text style"
          title="Text style (headings, quote, code)"
          value={block}
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) => applyBlock(e.target.value as BlockStyle)}
          className="h-8 shrink-0 rounded-lg border border-white/12 bg-[#00202A] px-2 text-xs text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
        >
          {BLOCK_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Font"
          title="Font"
          value={fontStack}
          onChange={(e) => applyFontFamily(e.target.value)}
          className="h-8 max-w-[150px] shrink-0 rounded-lg border border-white/12 bg-[#00202A] px-2 text-xs text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
          style={{ fontFamily: fontStack }}
        >
          {RICH_TEXT_FONTS.map((f) => (
            <option key={f.label} value={f.stack} style={{ fontFamily: f.stack }}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Text size"
          title="Text size (points)"
          value={fontSizePt}
          onChange={(e) => applyFontSize(Number(e.target.value))}
          className="h-8 w-[68px] shrink-0 rounded-lg border border-white/12 bg-[#00202A] px-2 text-xs text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
        >
          {RICH_TEXT_FONT_SIZES_PT.map((pt) => (
            <option key={pt} value={pt}>
              {pt} pt
            </option>
          ))}
        </select>
        {divider}
        {toolBtn('Bold (Ctrl+B)', <Bold className="h-4 w-4" />, () => exec('bold'), active.bold)}
        {toolBtn('Italic (Ctrl+I)', <Italic className="h-4 w-4" />, () => exec('italic'), active.italic)}
        {toolBtn('Underline (Ctrl+U)', <Underline className="h-4 w-4" />, () => exec('underline'), active.underline)}
        {toolBtn('Strikethrough', <Strikethrough className="h-4 w-4" />, () => exec('strikeThrough'), active.strikeThrough)}
        {toolBtn('Superscript', <Superscript className="h-4 w-4" />, () => exec('superscript'), active.superscript)}
        {toolBtn('Subscript', <Subscript className="h-4 w-4" />, () => exec('subscript'), active.subscript)}
        {divider}
        {toolBtn('Bullet list', <List className="h-4 w-4" />, () => exec('insertUnorderedList'), active.insertUnorderedList)}
        {toolBtn('Numbered list', <ListOrdered className="h-4 w-4" />, () => exec('insertOrderedList'), active.insertOrderedList)}
        {toolBtn('Quote', <Quote className="h-4 w-4" />, () => applyBlock(block === 'blockquote' ? 'p' : 'blockquote'), block === 'blockquote')}
        {toolBtn('Code block', <Code className="h-4 w-4" />, () => applyBlock(block === 'pre' ? 'p' : 'pre'), block === 'pre')}
        {toolBtn('Insert link', <Link2 className="h-4 w-4" />, applyLink)}
        {divider}
        {toolBtn('Align left', <AlignLeft className="h-4 w-4" />, () => exec('justifyLeft'), active.justifyLeft)}
        {toolBtn('Align center', <AlignCenter className="h-4 w-4" />, () => exec('justifyCenter'), active.justifyCenter)}
        {toolBtn('Align right', <AlignRight className="h-4 w-4" />, () => exec('justifyRight'), active.justifyRight)}
        {toolBtn('Justify', <AlignJustify className="h-4 w-4" />, () => exec('justifyFull'), active.justifyFull)}
        <select
          aria-label="Line spacing"
          title="Line spacing"
          value={lineHeight}
          onChange={(e) => applyLineHeight(e.target.value)}
          className="h-8 w-[64px] shrink-0 rounded-lg border border-white/12 bg-[#00202A] px-1.5 text-xs text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
        >
          <option value="1">1.0</option>
          <option value="1.15">1.15</option>
          <option value="1.5">1.5</option>
          <option value="1.625">1.6</option>
          <option value="2">2.0</option>
        </select>
        {divider}
        <label
          title="Text colour"
          className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#8FB8C4] transition-colors hover:border-[#50E8F4]/15 hover:bg-white/[0.05] hover:text-[#C7F8FE]"
        >
          <span className="font-display text-sm font-bold leading-none">
            A
            <span className="mt-0.5 block h-[3px] rounded bg-[#50E8F4]" />
          </span>
          <input
            type="color"
            aria-label="Text colour"
            defaultValue="#50E8F4"
            onChange={(e) => exec('foreColor', e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <label
          title="Highlight"
          className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#8FB8C4] transition-colors hover:border-[#50E8F4]/15 hover:bg-white/[0.05] hover:text-[#C7F8FE]"
        >
          <Highlighter className="h-4 w-4" />
          <input
            type="color"
            aria-label="Highlight colour"
            defaultValue="#0B3D47"
            onChange={(e) => applyHighlight(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        {divider}
        {toolBtn('Undo (Ctrl+Z)', <Undo2 className="h-4 w-4" />, undo)}
        {toolBtn('Redo (Ctrl+Y)', <Redo2 className="h-4 w-4" />, redo)}
        {toolBtn('Clear formatting', <RemoveFormatting className="h-4 w-4" />, () => {
          exec('removeFormat');
          applyBlock('p');
        })}
      </div>

      {/* Writing area */}
      <div className="relative">
        {empty && (
          <p
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-3 text-sm text-[#8FB8C4]/60"
          >
            {placeholder}
          </p>
        )}
        <div
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          onInput={() => {
            emit();
            refreshToolbar();
          }}
          onKeyDown={(e) => {
            const mod = e.ctrlKey || e.metaKey;
            if (mod && e.key.toLowerCase() === 'z') {
              e.preventDefault();
              if (e.shiftKey) redo();
              else undo();
            } else if (mod && e.key.toLowerCase() === 'y') {
              e.preventDefault();
              redo();
            }
          }}
          onKeyUp={refreshToolbar}
          onMouseUp={refreshToolbar}
          onPaste={(e) => {
            // Paste as plain text: keeps notes clean and safe, formatting
            // is applied with the toolbar instead of importing Word HTML.
            e.preventDefault();
            const text = e.clipboardData.getData('text/plain');
            if (text) document.execCommand('insertText', false, text);
            emit();
          }}
          className={cn(
            'rich-text w-full overflow-y-auto px-3.5 py-3 text-sm leading-relaxed text-[#C7F8FE] focus:outline-none',
            minHeightClass
          )}
        />
      </div>
    </div>
  );
}

/** Renders stored note content (rich HTML or legacy plain text) safely. */
export function RichTextView({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  if (!content || isRichTextEmpty(content)) return null;
  return (
    <div
      className={cn('rich-text text-sm leading-relaxed text-[#A9DCE8]', className)}
      dangerouslySetInnerHTML={{ __html: contentToHtml(content) }}
    />
  );
}
