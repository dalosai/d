---
name: frontend-react
description: Implement CryptoARM admin UI in apps/web. Use for React screens, i18n, themes, and infinite lists.
---

# Frontend

Work in `apps/web`. Talk to the API with relative `/api` paths.

- Add strings to both `src/i18n/locales/ru.json` and `en.json`.
- Theme is `data-theme` on `<html>` via `ThemeProvider`.
- Certificate and journal lists use `useInfiniteCursor`. Reset the cursor when the search changes. Do not add page numbers.
- Hide actions the user cannot perform. Read permissions from the session, do not compare `role === 'ADMIN'` in components.
- Operator can import a root or user certificate. Do not show delete or revoke for that role. Do not show secret values.
- Keep the login screen usable at 390px width.
- Run `pnpm --filter @cryptoarm/web test`.
