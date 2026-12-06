# Walkthrough tests

These tests use IBA Connect the way a person does: they start on the sign-in page and move only
through visible buttons and links (`getByRole(...).click()`). A click that another element covers
fails the test. After each step they check where they landed. A test also fails on any browser
console error, page error, failed request or HTTP error that it did not expect. Every walkthrough
runs at desktop size and at phone size (360 px).

## Run

1. A throwaway local database with the migrations applied, and `TEST_DATABASE_URL` pointing to it
   (in `.env.local` or the shell). The setup refuses to run if it is not local or is the real one.
2. `DEMO_ACCOUNT_PASSWORD`, `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
   Sign-in uses the real Supabase Auth with throwaway `e2e.walk.*` accounts. The setup makes them and
   the teardown deletes them, with the files they uploaded.
3. `npm run build`, then `npm run test:walk` (add `-- --project=phone` or a file name to narrow it).

The app is started by the test config from the production build, with email switched off.
The tests are not part of CI because they need the Supabase secrets.

## Notes

- Next keeps the previous page in the page, hidden. Use `shown(locator)` so a lookup only sees what is on screen.
- Use `goTo(page, "Directory")` for the main menu: the phone bar uses shorter names.
- `allowErrors(/.../)` lists browser errors a test expects (for example a refused password).
