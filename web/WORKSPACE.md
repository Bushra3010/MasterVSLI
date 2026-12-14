# MasterVLSI 360° workspace

Admin and student sign-in opens `/workspace`. Back to ERP opens the staff dashboard or student portal. College users retain the college portal. Access comes from the ERP session. The template in `public/workspace.txt` must contain no credentials or live data. The parent frame supplies the authorized view at runtime.

## Supabase setup

Keep the Supabase URL, public key and server-only service role key in the environment used by the ERP. Never expose a service role key through a public variable. Use the existing ERP schema and private document storage. Apply the three migrations starting with 20261214 in order, after the earlier ERP schema. For a database already updated through the SQL editor, compare the installed definitions with the migration files before reconciling CLI migration history.

## Saving and conflicts

The server checks the role and revision on POST to `/workspace/sync`. The workspace stores additional fields and module records in `erp_workspace`. Native mappings are defined under `src/app/workspace` in catalog, profile-sync, links, files and store. Trainer, marketing, rewards and custom certificate data can be workspace-only. Check these mappings before relying on legacy reports for those fields.

The shared revision can change when another user saves. If saving fails, copy pending edits, reload the latest data and reapply only the intended changes. Wait for the saving notice to clear before leaving.

## Verification

Run from web with Node supporting type stripping.

```sh
node --experimental-strip-types --test scripts/workspace.test.mjs
node_modules/.bin/tsc --noEmit
```

The SQL checks under `supabase/tests` use rollback. Review them against a disposable database before running. The legacy Python e2e suite writes fixtures and must run against an isolated demo without live Supabase credentials.

## Client HTML comparison

Run from web with the original approved HTML path in CLIENT_HTML. The render check uses jsdom 26.1.0 in an isolated test directory and verifies the fixture hash before executing the template.

```sh
node scripts/compare-workspace.mjs "$CLIENT_HTML"
deps=$(mktemp -d)
npm install --prefix "$deps" jsdom@26.1.0
NODE_PATH="$deps/node_modules" node scripts/render-workspace.mjs "$CLIENT_HTML"
```

The static comparison includes embedded templates. The DOM comparison renders profile tabs and office pages with shared sample data for Super Admin, Admin and Student. It compares control attributes in the main panel. It does not test every modal, visual styling or database round trip. Account selection replaces demo role and student selectors. A sandbox dialog supplies one additional prompt input.
