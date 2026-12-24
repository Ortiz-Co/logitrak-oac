# Design copy

Builds the real screens in `src` into one page that runs in Claude, with made-up data kept in memory.
It never talks to the live site. Run `npm run design-copy`; the page is written to `preview/dist/index.html`.

- `mocks/` stands in for the server functions. Keep their names and shapes in step with `src/lib/*.functions.ts`.
- Never put real shipments, customers or people in here.
