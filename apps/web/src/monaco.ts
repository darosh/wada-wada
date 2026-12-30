// Monaco, with only what JavaScript needs. It is large, so it is only ever imported
// with `import()`: a chunk of its own, with its workers.
import { themeOf, type ThemeName } from '@wada-wada/ui-3d'
import * as monaco from 'monaco-editor/editor'
import 'monaco-editor/features/register.all'
import 'monaco-editor/languages/definitions/javascript/register'
import 'monaco-editor/languages/definitions/typescript/register'
import * as typescript from 'monaco-editor/languages/features/typescript/register'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import TypeScriptWorker from 'monaco-editor/languages/features/typescript/ts.worker?worker'

self.MonacoEnvironment = {
  getWorker: (_, label) =>
    label === 'javascript' || label === 'typescript' ? new TypeScriptWorker() : new EditorWorker(),
}

// types of the browser, Web Audio with them. The code is TypeScript in the editor, with or without
// types in it, so the options are the same for both
for (const defaults of [typescript.javascriptDefaults, typescript.typescriptDefaults]) {
  defaults.setCompilerOptions({
    allowJs: true,
    allowNonTsExtensions: true,
    checkJs: true,
    strict: false,
    target: typescript.ScriptTarget.ESNext,
    module: typescript.ModuleKind.ESNext,
  })
  defaults.setDiagnosticsOptions({
    // what is imported comes from a CDN or the sandbox: there is nothing to find here.
    // And the code runs as a module, with `await` at its top, also without an import.
    diagnosticCodesToIgnore: [1375, 1378, 2306, 2307, 2792, 7016, 2556],
    noSuggestionDiagnostics: true,
  })
}

// what the code finds that the types of the browser lack: the scope of a worklet, which
// is a section of the document, and the global that Tone.js sets
const WADA_TYPES = `declare class AudioWorkletProcessor {
  constructor(options?: AudioWorkletNodeOptions)
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: unknown): void
declare const currentFrame: number
declare const currentTime: number
declare const sampleRate: number
declare const Tone: any
`
for (const defaults of [typescript.javascriptDefaults, typescript.typescriptDefaults])
  defaults.addExtraLib(WADA_TYPES, 'file:///wada.d.ts')

// The types of AssemblyScript (`i32`, `f32`, `StaticArray`, `Mathf`, `changetype`...), for a
// document that has a TypeScript file in it. They are the standard library's own declarations,
// text of a few hundred kilobytes, which is only fetched when there is such a document. They
// share a program with the types of the browser, so a few names (`Math`) are declared twice:
// the editor takes the first, and the errors would be in the declarations, which nobody opens.
const ASSEMBLYSCRIPT_TYPES =
  'https://cdn.jsdelivr.net/npm/assemblyscript@0.28.9/std/assembly/index.d.ts'
let assemblyScriptText: Promise<string> | undefined
let assemblyScriptLib: { dispose(): void } | undefined

/** The types of AssemblyScript are there, or are not. */
export async function assemblyScript(on: boolean) {
  if (!on) {
    assemblyScriptLib?.dispose()
    assemblyScriptLib = undefined
    return
  }
  if (assemblyScriptLib) return
  assemblyScriptText ??= fetch(ASSEMBLYSCRIPT_TYPES).then((r) => {
    if (!r.ok) throw new Error(`${ASSEMBLYSCRIPT_TYPES}: ${r.status}`)
    return r.text()
  })
  const text = await assemblyScriptText.catch((error) => {
    assemblyScriptText = undefined
    throw error
  })
  // turned off while it was coming
  if (assemblyScriptLib) return
  assemblyScriptLib = typescript.typescriptDefaults.addExtraLib(
    // (its `no-default-lib` would take the types of the browser and of ES away from the whole program)
    text.replace(/^\/\/\/ <reference no-default-lib="true"\/>\s*$/m, ''),
    'file:///node_modules/assemblyscript/std/assembly/index.d.ts',
  )
}

/** The icons of the suggestions, in the colours of the code instead of the defaults. */
function symbols({ code, shell, text }: ReturnType<typeof themeOf>) {
  const kinds: Record<string, string> = {
    // what is called or declared
    function: code.keyword,
    method: code.keyword,
    constructor: code.keyword,
    // types
    class: code.type,
    interface: code.type,
    struct: code.type,
    enum: code.type,
    enumMember: code.type,
    module: code.type,
    namespace: code.type,
    typeParameter: code.type,
    // values
    variable: shell,
    field: shell,
    property: shell,
    constant: code.number,
    string: code.string,
    number: code.number,
    boolean: code.number,
    // the rest
    keyword: code.keyword,
    snippet: code.punctuation,
    event: code.keyword,
    operator: code.punctuation,
    reference: text,
    file: text,
    folder: text,
    text,
    unit: text,
    value: text,
    color: text,
    array: text,
    object: text,
    key: text,
    null: text,
    package: text,
  }
  return Object.fromEntries(
    Object.entries(kinds).map(([kind, color]) => [`symbolIcon.${kind}Foreground`, color]),
  )
}

/** The editor in the colours of a theme of the 3D view, with its background left out. */
export function paint(name: ThemeName) {
  const theme = themeOf(name)
  const { code } = theme
  const rules = Object.entries({
    '': theme.text,
    comment: code.comment,
    keyword: code.keyword,
    string: code.string,
    number: code.number,
    regexp: code.string,
    'type.identifier': code.type,
    delimiter: code.punctuation,
  }).map(([token, color]) => ({ token, foreground: color.slice(1) }))
  // the background, with no opacity: the 3D view shows through
  const none = `${theme.background}00`
  monaco.editor.defineTheme(name, {
    base: 'vs-dark',
    inherit: true,
    rules,
    colors: {
      'editor.background': none,
      'editorGutter.background': none,
      'editorStickyScroll.background': theme.background,
      'editor.foreground': theme.text,
      'editorLineNumber.foreground': code.comment,
      'editorLineNumber.activeForeground': theme.text,
      'editorCursor.foreground': theme.selected,
      'editor.lineHighlightBackground': `${theme.grid}33`,
      'editor.lineHighlightBorder': none,
      'editor.selectionBackground': `${theme.shell}55`,
      'editor.inactiveSelectionBackground': `${theme.shell}33`,
      'editorIndentGuide.background1': `${theme.grid}66`,
      'editor.wordHighlightBackground': `${theme.shell}22`,
      'editor.wordHighlightStrongBackground': `${theme.shell}33`,
      'editor.selectionHighlightBackground': `${theme.shell}22`,
      'editorBracketMatch.background': `${theme.shell}33`,
      'editorBracketMatch.border': theme.grid,
      ...Object.fromEntries(
        Array.from({ length: 6 }, (_, i) => [
          `editorBracketHighlight.foreground${i + 1}`,
          theme.brackets[i % 3],
        ]),
      ),
      'editorWidget.background': theme.label,
      'editorWidget.border': theme.grid,
      'editorSuggestWidget.background': theme.label,
      'editorSuggestWidget.border': theme.grid,
      'editorSuggestWidget.selectedBackground': `${theme.shell}55`,
      'editorSuggestWidget.foreground': theme.text,
      'editorSuggestWidget.selectedForeground': theme.selected,
      'editorSuggestWidget.highlightForeground': theme.shell,
      'editorSuggestWidget.focusHighlightForeground': theme.shell,
      'editorSuggestWidget.selectedIconForeground': theme.selected,
      'editorWidget.foreground': theme.text,
      'list.highlightForeground': theme.shell,
      'list.focusHighlightForeground': theme.shell,
      ...symbols(theme),
      'editorHoverWidget.background': theme.label,
      'editorHoverWidget.border': theme.grid,
      // characters that look like ASCII (IPA vowels, for one), default is a yellow border
      'editorUnicodeHighlight.border': theme.grid,
      'editorUnicodeHighlight.background': `${theme.shell}22`,
      // links in hovers ("Adjust settings")
      'textLink.foreground': theme.shell,
      'textLink.activeForeground': theme.selected,
      // the quick fix lightbulb and its popup (the action widget)
      'editorLightBulb.foreground': theme.shell,
      'editorLightBulbAutoFix.foreground': theme.shell,
      'editorLightBulbAi.foreground': theme.shell,
      'editorActionList.background': theme.label,
      'editorActionList.foreground': theme.text,
      'editorActionList.focusBackground': `${theme.shell}55`,
      'editorActionList.focusForeground': theme.selected,
      'actionBar.toggledBackground': `${theme.shell}33`,
      'menu.background': theme.label,
      'menu.foreground': theme.text,
      'menu.selectionBackground': `${theme.shell}55`,
      'menu.selectionForeground': theme.selected,
      'menu.border': theme.grid,
      // the peek view (F12 definition, references): border and arrow share one color
      'peekView.border': theme.grid,
      'peekViewTitle.background': theme.label,
      'peekViewTitleLabel.foreground': theme.text,
      'peekViewTitleDescription.foreground': code.comment,
      'peekViewEditor.background': theme.background,
      'peekViewEditorGutter.background': theme.background,
      'peekViewEditor.matchHighlightBackground': `${theme.shell}55`,
      'peekViewResult.background': theme.label,
      'peekViewResult.lineForeground': theme.text,
      'peekViewResult.fileForeground': theme.text,
      'peekViewResult.selectionBackground': `${theme.shell}55`,
      'peekViewResult.selectionForeground': theme.selected,
      'peekViewResult.matchHighlightBackground': `${theme.shell}55`,
      // inline messages such as "No definition found", and their arrow
      'inputValidation.infoBackground': theme.label,
      'inputValidation.infoBorder': theme.grid,
      'inputValidation.infoForeground': theme.text,
      'inputValidation.warningBackground': theme.label,
      'inputValidation.warningBorder': theme.grid,
      'inputValidation.warningForeground': theme.text,
      'inputValidation.errorBackground': theme.label,
      'inputValidation.errorBorder': theme.grid,
      'inputValidation.errorForeground': theme.text,
      focusBorder: theme.grid,
      'scrollbarSlider.background': `${theme.grid}66`,
      'scrollbarSlider.hoverBackground': `${theme.grid}99`,
    },
  })
  monaco.editor.setTheme(name)
}

export { monaco }
