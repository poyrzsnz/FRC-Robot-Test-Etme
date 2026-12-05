import React, { useEffect, useMemo, useRef } from 'react';
import CodeMirror, { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { java } from '@codemirror/lang-java';
import { EditorView, Decoration, DecorationSet } from '@codemirror/view';
import { StateEffect, StateField } from '@codemirror/state';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { AlertTriangle, Code2, Cpu, FileCode2 } from 'lucide-react';
import { CODE_TEMPLATES } from '../engine/templates';
import { ParseWarning, RobotArchitecture } from '../engine/types';

interface CodeEditorPanelProps {
  code: string;
  onChange: (value: string) => void;
  activeLineNumbers: number[];
  hasCustomActive: boolean;
  architecture: RobotArchitecture;
  detectedDevices: string[];
  warnings: ParseWarning[];
  activeTemplateId: string | null;
  onSelectTemplate: (templateId: string) => void;
}

const setActiveLinesEffect = StateEffect.define<{ lines: number[]; isCustom: boolean }>();

const activeLinesField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setActiveLinesEffect)) {
        const { lines, isCustom } = effect.value;
        if (!lines || lines.length === 0) return Decoration.none;
        const builders: { from: number; deco: Decoration }[] = [];
        const doc = tr.state.doc;
        for (const lineNum of lines) {
          if (lineNum >= 1 && lineNum <= doc.lines) {
            const line = doc.line(lineNum);
            builders.push({
              from: line.from,
              deco: Decoration.line({
                class: isCustom ? 'cm-active-sim-line-custom' : 'cm-active-sim-line',
              }),
            });
          }
        }
        builders.sort((a, b) => a.from - b.from);
        return Decoration.set(builders.map((b) => b.deco.range(b.from)));
      }
    }
    return decorations.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

const frcDarkTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#0D1017',
      color: '#E2E8F0',
      fontSize: '12.5px',
      height: '100%',
    },
    '.cm-content': {
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
      padding: '10px 0',
      caretColor: '#3B82F6',
    },
    '.cm-gutters': {
      backgroundColor: '#0A0D13',
      color: '#475569',
      borderRight: '1px solid #1E2532',
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
      fontSize: '11px',
      minWidth: '40px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#161C26',
      color: '#94A3B8',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(148, 163, 184, 0.05)',
    },
    '.cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(59, 130, 246, 0.28) !important',
    },
    '.cm-cursor': {
      borderLeftColor: '#3B82F6',
    },
    '.cm-scroller': {
      overflow: 'auto',
    },
  },
  { dark: true }
);

// Anti-violet crisp syntax palette (cyan, sky blue, amber, emerald, slate)
const frcHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#38BDF8', fontWeight: '600' },
  { tag: tags.typeName, color: '#22D3EE' },
  { tag: tags.className, color: '#60A5FA' },
  { tag: tags.function(tags.variableName), color: '#FBBF24' },
  { tag: tags.function(tags.propertyName), color: '#FBBF24' },
  { tag: tags.propertyName, color: '#CBD5E1' },
  { tag: tags.variableName, color: '#E2E8F0' },
  { tag: tags.number, color: '#34D399' },
  { tag: tags.string, color: '#F59E0B' },
  { tag: tags.comment, color: '#64748B', fontStyle: 'italic' },
  { tag: tags.operator, color: '#94A3B8' },
  { tag: tags.punctuation, color: '#64748B' },
  { tag: tags.annotation, color: '#F59E0B' },
]);

export const CodeEditorPanel: React.FC<CodeEditorPanelProps> = ({
  code,
  onChange,
  activeLineNumbers,
  hasCustomActive,
  architecture,
  detectedDevices,
  warnings,
  activeTemplateId,
  onSelectTemplate,
}) => {
  const editorRef = useRef<ReactCodeMirrorRef | null>(null);
  const lastScrolledLineRef = useRef<number | null>(null);

  const extensions = useMemo(
    () => [java(), frcDarkTheme, syntaxHighlighting(frcHighlightStyle), activeLinesField],
    []
  );

  // Update highlighted active lines & gently scroll primary active line into view
  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view) return;

    view.dispatch({
      effects: setActiveLinesEffect.of({
        lines: activeLineNumbers,
        isCustom: hasCustomActive,
      }),
    });

    if (activeLineNumbers.length > 0) {
      const targetLine = activeLineNumbers[0];
      if (targetLine !== lastScrolledLineRef.current && targetLine <= view.state.doc.lines) {
        lastScrolledLineRef.current = targetLine;
        const lineInfo = view.state.doc.line(targetLine);
        view.dispatch({
          effects: EditorView.scrollIntoView(lineInfo.from, { y: 'nearest' }),
        });
      }
    } else {
      lastScrolledLineRef.current = null;
    }
  }, [activeLineNumbers, hasCustomActive]);

  return (
    <aside className="flex h-full flex-col bg-[#11151D] border-r border-[#1F2735] min-h-0">
      {/* Header bar */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#1F2735] bg-[#0E1219] shrink-0">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-[#3B82F6]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            WPILib Java Kodu
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#18202C] text-sky-300 border border-[#263244]">
          <Cpu className="w-3 h-3" />
          {architecture}
        </span>
      </div>

      {/* Template quick-load buttons */}
      <div className="px-3 py-2 border-b border-[#1F2735] bg-[#10141C] flex flex-col gap-1.5 shrink-0">
        <div className="text-[11px] text-slate-400 font-medium">Hazır FRC Şablonları</div>
        <div className="flex flex-col gap-1.5">
          {CODE_TEMPLATES.map((tpl) => {
            const isSelected = activeTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onSelectTemplate(tpl.id)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-xs font-medium transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-[#17253B] text-sky-200 border-[#3B82F6]/60'
                    : 'bg-[#161B24] text-slate-300 border-[#242C3A] hover:bg-[#1C2330] hover:border-[#344156]'
                }`}
                title={tpl.label}
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#3B82F6]" />
                <span>{tpl.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active line & device chips */}
      <div className="px-3 py-1.5 border-b border-[#1F2735] bg-[#0C1016] flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {detectedDevices.length > 0 ? (
            detectedDevices.slice(0, 3).map((dev) => (
              <span
                key={dev}
                className="px-1.5 py-0.5 rounded bg-[#151B26] text-slate-400 border border-[#222B3A] font-mono-tabular whitespace-nowrap"
              >
                {dev}
              </span>
            ))
          ) : (
            <span className="text-slate-500">Donanım otomatik algılanıyor</span>
          )}
        </div>
        {activeLineNumbers.length > 0 && (
          <span className="shrink-0 font-mono-tabular text-sky-400 font-medium pl-1">
            Satır: {activeLineNumbers.join(', ')}
          </span>
        )}
      </div>

      {/* CodeMirror editor */}
      <div className="flex-1 min-h-0 overflow-hidden bg-[#0D1017]">
        <CodeMirror
          ref={editorRef}
          value={code}
          theme="none"
          height="100%"
          className="h-full"
          extensions={extensions}
          onChange={(val) => onChange(val)}
          basicSetup={{
            lineNumbers: true,
            foldGutter: false,
            highlightActiveLine: true,
            autocompletion: false,
            bracketMatching: true,
          }}
        />
      </div>

      {/* Left-panel compact parser warning bar */}
      {warnings.length > 0 && (
        <div className="px-3 py-2 border-t border-amber-500/30 bg-amber-950/25 flex items-start gap-2 shrink-0">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-[11.5px] text-amber-200/90 leading-snug">
            <span className="font-semibold text-amber-300">
              {warnings.length} Özel / Tanınmayan Metot:
            </span>{' '}
            {warnings[0].methodName}
            {warnings.length > 1 ? ` (+${warnings.length - 1} diğer)` : ''} — zaman çizelgesine
            güvenli şekilde eklendi.
          </div>
        </div>
      )}
    </aside>
  );
};
