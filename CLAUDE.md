# BSUSA — agent instructions

## i18n maintenance rule (MANDATORY)

Whenever you add or modify user-facing content, update the English, Russian, and Spanish dictionaries under `locales/<loc>/*.json` in the same change. Never hardcode localized strings in shared components under `components/`; pull them from `useDict()` in `lib/i18n`.

- **Source of truth**: English (`locales/en/`). If a key doesn't exist in English, add it there first.
- **Keys match across locales.** Missing keys fail CI via `scripts/validate-translations.mjs` (runs as a `prebuild` step).
- **Interpolation placeholders** (`{name}`, `{year}`) must appear in every locale's version of the string.
- **Legal/statutory strings** (Florida Charitable Solicitation Disclosure, EIN, legal name) stay verbatim in English and get an informational translation alongside — never replace the English with a translation only.
- **Non-translatable values** (slugs, EIN, dollar thresholds, API endpoints, program availability, form field IDs) live in `lib/programs.ts`, `lib/donation.ts`, env vars — not in the locale JSON files.
- **Routing**: English is the default at `/foo`. RU and ES are sub-path mirrors at `/ru/foo` and `/es/foo`. Each `pages/ru/*.tsx` is a thin re-export of the shared implementation under `components/pages/*.tsx`.
- **Adding a new page**: create the shared implementation under `components/pages/`, re-export from `pages/<name>.tsx`, and add thin wrappers at `pages/ru/<name>.tsx` + `pages/es/<name>.tsx`. Add the path to `scripts/generate-sitemap.mjs` and any new translation keys to all three locale JSONs.

Run `npm run i18n:validate` locally before pushing.
