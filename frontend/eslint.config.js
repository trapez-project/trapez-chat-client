import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules'] },

  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],

      // eslint-plugin-react-hooks 7 added this rule and it finds six real
      // instances: reset-on-prop-change in AuthImg, a synchronous cache hit in
      // UrlPreview, load-on-mount in ChannelSidebar, and three more. None is a
      // bug; all are the "you might not need an effect" smell.
      //
      // It is a warning rather than an error because fixing it means changing
      // how those components behave, and there are no component tests yet to
      // prove a refactor changed nothing. Those tests arrive in W0-D; the
      // components themselves are restructured in W0-B and W0-C. Raise this
      // back to 'error' once both are done — see TODO.md.
      'react-hooks/set-state-in-effect': 'warn',

      // An unused variable is usually a leftover. Allow the deliberate ones,
      // which by convention start with an underscore.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },

  // src/matrix/ becomes trapez-matrix-core, which has to run in Node as well as
  // in the browser, because trapez-archivar uses it. Nothing React, nothing DOM.
  // See ROADMAP.md and agents.md.
  {
    files: ['src/matrix/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react',
              message:
                'What is left in src/matrix/ is on its way to @trapez-project/matrix-core and must run outside a browser. Put React code in a hook under src/hooks/ instead.',
            },
            {
              name: 'react-dom',
              message: 'src/matrix/ must run outside a browser. See agents.md.',
            },
          ],
          patterns: [
            {
              group: ['../components/*', '../context/*', '../hooks/*'],
              message:
                'src/matrix/ must not depend on the React layer — the dependency goes the other way.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'src/matrix/ must run in Node too. See agents.md.' },
        { name: 'document', message: 'src/matrix/ must run in Node too. See agents.md.' },
        { name: 'localStorage', message: 'Pass storage in, so the archivar can supply its own.' },
      ],
    },
  },

  // Tests and the helpers they share may reach for Node and browser globals
  // alike. src/test/ is not shipped: it exports builders and a render helper,
  // not components, so the fast-refresh rule has nothing to say about it.
  {
    files: ['**/*.{test,spec}.{ts,tsx}', 'src/test/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'react-refresh/only-export-components': 'off',
    },
  },
)
