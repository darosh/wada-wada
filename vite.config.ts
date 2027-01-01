import { defineConfig } from 'vite-plus'

const ignorePatterns = ['doc/**', 'examples/**', 'apps/web/assets/icons/**']

export default defineConfig({
  staged: {
    '*': 'vp check --fix',
  },
  fmt: {
    ignorePatterns,
    svelte: true,
    semi: false,
    singleQuote: true,
  },
  lint: {
    ignorePatterns,
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      // eslint restriction
      complexity: ['warn', { max: 20 }],
      // unicorn suspicious
      'consistent-function-scoping': ['warn'],
      'no-accessor-recursion': ['warn'],
      'no-array-fill-with-reference-type': ['warn'],
      'no-array-reverse': ['warn'],
      'no-array-sort': ['warn'],
      'no-confusing-array-with': ['warn'],
      'no-instanceof-builtins': ['warn'],
      'no-useless-error-capture-stack-trace': ['warn'],
      'prefer-add-event-listener': ['warn'],
      'require-module-specifiers': ['warn'],
      'require-post-message-target-origin': ['warn'],
      // unicorn - perf
      'prefer-array-find': ['warn'],
      'prefer-array-flat-map': ['warn'],
      'prefer-set-has': ['warn'],
      // unicorn -
      'import-style': ['warn'],
      'no-abusive-eslint-disable': ['warn'],
      'no-anonymous-default-export': ['warn'],
      'no-array-for-each': ['warn'],
      'no-array-reduce': ['warn'],
      'no-document-cookie': ['warn'],
      'no-length-as-slice-end': ['warn'],
      'no-magic-array-flat-depth': ['warn'],
      'no-process-exit': ['warn'],
      'prefer-modern-math-apis': ['warn'],
      'prefer-module': ['warn'],
      'prefer-node-protocol': ['warn'],
      'prefer-number-properties': ['warn'],
      'eslint/max-lines': ['warn', { max: 899, skipBlankLines: true, skipComments: true }],
    },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    // each package has its own settings, some run in a browser
    projects: ['apps/*', 'packages/*'],
    coverage: {
      provider: 'v8', // or 'istanbul'
    },
    maxWorkers: '50%',
    // console output of passing tests is noise; a failing test still shows its own
    silent: 'passed-only',
  },
  run: {
    cache: true,
  },
})
