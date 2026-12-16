import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  // Componenti del kit UI: mantengono le API pubbliche di varianti e hook.
  // Solo questi export misti sono ammessi; le altre regole restano attive.
  {
    files: ['src/components/ui/{badge,button-group,button,form,navigation-menu,sidebar,toggle}.tsx'],
    rules: { 'react-refresh/only-export-components': ['error', { allowExportNames: ['badgeVariants', 'buttonGroupVariants', 'buttonVariants', 'useFormField', 'navigationMenuTriggerStyle', 'useSidebar', 'toggleVariants'] }] },
  },
])
