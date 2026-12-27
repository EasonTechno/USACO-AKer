// lib/editor.jsx — CodeMirror 6 wrapper with the Arena OS light syntax surface.
import React, { useEffect, useRef } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { cpp } from '@codemirror/lang-cpp';

const arenaTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'transparent', color: '#1d261f' },
  '.cm-content': { fontFamily: 'SFMono-Regular, "SF Mono", Menlo, Consolas, monospace', padding: '14px 0 32px' },
  '.cm-line': { padding: '0 18px' },
  '.cm-gutters': {
    backgroundColor: 'transparent', color: '#9aa39d', border: 'none',
    borderRight: '1px solid rgba(23,32,26,0.07)', fontSize: '12px', paddingLeft: '4px',
  },
  '.cm-activeLine': { backgroundColor: 'rgba(4,49,175,0.035)' },
  '.cm-activeLineGutter': { backgroundColor: 'rgba(4,49,175,0.045)', color: '#5d6961' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'rgba(67,105,222,0.18) !important' },
  '.cm-cursor': { borderLeftColor: '#0431af', borderLeftWidth: '2px' },
  '.cm-foldPlaceholder': { backgroundColor: 'rgba(23,32,26,0.06)', border: 'none', color: '#7e8982' },
  '.cm-tooltip': { backgroundColor: '#ffffff', border: '1px solid rgba(23,32,26,0.12)', color: '#1d261f' },
  '.cm-matchingBracket': { backgroundColor: 'rgba(67,105,222,0.14)', outline: '1px solid rgba(4,49,175,0.34)' },
  '.cm-scroller': { fontFamily: 'SFMono-Regular, "SF Mono", Menlo, Consolas, monospace', lineHeight: '1.65' },
}, { dark: false });

const arenaHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#6d2f9e' },
  { tag: [tags.name, tags.deleted, tags.character, tags.propertyName, tags.macroName], color: '#1d261f' },
  { tag: [tags.function(tags.variableName), tags.labelName], color: '#096b78' },
  { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: '#9a5f00' },
  { tag: [tags.definition(tags.name), tags.separator], color: '#1d261f' },
  { tag: [tags.typeName, tags.className, tags.number, tags.changed, tags.annotation], color: '#8b5a05' },
  { tag: [tags.operator, tags.operatorKeyword], color: '#4c5a51' },
  { tag: [tags.url, tags.escape, tags.regexp, tags.link], color: '#2f7830' },
  { tag: [tags.meta, tags.comment], color: '#8d9790', fontStyle: 'italic' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: [tags.invalid, tags.bracket], color: '#b22f3c' },
]);

export default function CodeEditor({ value, onChange, lang = 'cpp' }) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const extensions = [
      arenaTheme,
      syntaxHighlighting(arenaHighlight),
      lineNumbers(),
      highlightActiveLine(),
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      EditorView.lineWrapping,
      lang === 'cpp' ? cpp() : [],
      EditorView.updateListener.of((u) => {
        if (u.docChanged) onChangeRef.current?.(u.state.doc.toString());
      }),
    ];
    const state = EditorState.create({ doc: value || '', extensions });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => view.destroy();
  }, [lang]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cur = view.state.doc.toString();
    if (value !== cur) {
      view.dispatch({ changes: { from: 0, to: cur.length, insert: value || '' } });
    }
  }, [value]);

  return <div ref={hostRef} style={{ height: '100%' }} />;
}
