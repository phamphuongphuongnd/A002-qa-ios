// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*', '.metro-cache/*', 'design/*', 'drizzle/*', 'modules/*/build/*'],
  },
  {
    // A Promise nobody awaits loses its result and its error. expo-file-system 58's File.write / move / copy are
    // Promises: called bare they returned before the bytes were on disk (2026-12-09: lost timelapse frames, backup /
    // result files at risk). Type-aware, so it needs the TypeScript project. Deliberate fire-and-forget: `void p`.
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: __dirname } },
    // 'warn' app-wide until the lanes that own the remaining hits fix them (A002 2C report 2026-12-09), then 'error'.
    rules: { '@typescript-eslint/no-floating-promises': 'warn' },
  },
  {
    files: ['src/db/**', 'src/domain/**', 'src/services/**', 'src/backup/**', 'src/sample/**'],
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
]);
