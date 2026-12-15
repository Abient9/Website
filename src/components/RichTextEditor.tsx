import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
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
  Underline,
  Undo2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { contentToHtml, isRichTextEmpty } from '@/lib/richText';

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
  const [active, setActive] = useState<Record<string, boolean>>({});

  // Seed the editable area once; afterwards only sync external changes
  // (e.g. switching notes) while the user is not typing in it.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (lastEmittedRef.current === null) {
      el.innerHTML = contentToHtml(value);
      lastEmittedRef.current = value;
      setEmpty(isRichTextEmpty(el.innerHTML));
      if (autoFocus) el.focus();
    } else if (value !== lastEmittedRef.current && document.activeElement !== el) {
      el.innerHTML = contentToHtml(value);
      lastEmittedRef.current = value;
      setEmpty(isRichTextEmpty(el.innerHTML));
    }
  }, [value, autoFocus]);

  const emit = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = isRichTextEmpty(el.innerHTML) ? '' : el.innerHTML;
    lastEmittedRef.current = html;
    setEmpty(html === '');
    onChange(html);
  };

  const refreshToolbar = () => {
    try {
      const fmt = String(document.queryCommandValue('formatBlock') || 'p')
        .toLowerCase()
        .replace(/[<>]/g, '');
      setBlock(
        (BLOCK_OPTIONS.some((o) => o.value === fmt) ? fmt : 'p') as BlockStyle
      );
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
      });
    } catch {
      /* queryCommand* can throw when there is no selection; ignore. */
    }
  };

  useEffect(() => {
    document.addEventListener('selectionchange', refreshToolbar);
    return () => document.removeEventListener('selectionchange', refreshToolbar);
  }, []);

  const exec = (command: string, arg?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      /* not supported everywhere */
    }
    document.execCommand(command, false, arg);
    emit();
    refreshToolbar();
  };

  const applyBlock = (next: BlockStyle) => {
    setBlock(next);
    exec('formatBlock', next === 'p' ? 'p' : next);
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
          ? 'border-[#E11D2E]/60 bg-[#E11D2E]/20 text-[#FF4D58]'
          : 'border-transparent text-[#9CA3B0] hover:border-white/15 hover:bg-white/[0.05] hover:text-[#F3F4F6]'
      )}
    >
      {icon}
    </button>
  );

  const divider = (
    <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-white/10" />
  );

  return (
    <div className="overflow-hidden rounded-xl border border-white/15 bg-[#050507] focus-within:border-[#E11D2E]/60">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 border-b border-white/10 bg-[#0D0E12] px-2 py-1.5">
        <select
          aria-label="Text style"
          title="Text style (headings, quote, code)"
          value={block}
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) => applyBlock(e.target.value as BlockStyle)}
          className="h-8 shrink-0 rounded-lg border border-white/12 bg-[#14161D] px-2 text-xs text-[#F3F4F6] focus:border-[#E11D2E]/60 focus:outline-none"
        >
          {BLOCK_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {divider}
        {toolBtn('Bold (Ctrl+B)', <Bold className="h-4 w-4" />, () => exec('bold'), active.bold)}
        {toolBtn('Italic (Ctrl+I)', <Italic className="h-4 w-4" />, () => exec('italic'), active.italic)}
        {toolBtn('Underline (Ctrl+U)', <Underline className="h-4 w-4" />, () => exec('underline'), active.underline)}
        {toolBtn('Strikethrough', <Strikethrough className="h-4 w-4" />, () => exec('strikeThrough'), active.strikeThrough)}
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
        {divider}
        <label
          title="Text colour"
          className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#9CA3B0] transition-colors hover:border-white/15 hover:bg-white/[0.05] hover:text-[#F3F4F6]"
        >
          <span className="font-display text-sm font-bold leading-none">
            A
            <span className="mt-0.5 block h-[3px] rounded bg-[#FF4D58]" />
          </span>
          <input
            type="color"
            aria-label="Text colour"
            defaultValue="#ff4d58"
            onChange={(e) => exec('foreColor', e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <label
          title="Highlight"
          className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#9CA3B0] transition-colors hover:border-white/15 hover:bg-white/[0.05] hover:text-[#F3F4F6]"
        >
          <Highlighter className="h-4 w-4" />
          <input
            type="color"
            aria-label="Highlight colour"
            defaultValue="#7f1d1d"
            onChange={(e) => applyHighlight(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        {divider}
        {toolBtn('Undo (Ctrl+Z)', <Undo2 className="h-4 w-4" />, () => exec('undo'))}
        {toolBtn('Redo (Ctrl+Y)', <Redo2 className="h-4 w-4" />, () => exec('redo'))}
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
            className="pointer-events-none absolute left-3.5 top-3 text-sm text-[#9CA3B0]/60"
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
            'rich-text w-full overflow-y-auto px-3.5 py-3 text-sm leading-relaxed text-[#E5E7EB] focus:outline-none',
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
      className={cn('rich-text text-sm leading-relaxed text-[#C6CBD4]', className)}
      dangerouslySetInnerHTML={{ __html: contentToHtml(content) }}
    />
  );
}
