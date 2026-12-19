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

## Embedded modules

College Management, Tenant Management and the training forms load as nested frames. The workspace frame is sandboxed without same-origin access, so a nested frame cannot read the workspace window or browser storage. The workspace rewrites each module as it loads. It passes the stored records in, and the module reports changes by message. College records are stored under collegeCRMIntegratedV2, tenant records under tenant360, vendor payment details under vendorMeta and lead history under leadCRM.

Tenant records are returned to Admin and Super Admin only. Vendor payment details are returned to Super Admin only. A save from any other role keeps the stored values. Tenant self-login from the client HTML is not available because the ERP has no tenant account type.

A lead is admitted through the ERP admission action, so the student receives an enrolment number and access rows. The lead form supplies the joining date and an ERP course. Validity follows the course and the fee plan is added on the Finance tab.

Column choices are stored in the browser under mvWorkspacePrefs. They are not sent to the server.

## Applying a new client HTML

The template was last merged from MasterVLSI_ERP_Uniform_Grid_Colors.html (SHA-256 a29f481b8c1dc65794a2c630d22161ce43b15ca44c4f02ee9338af112a21f129). Keep each approved client file. The next merge needs the previous one as its base.

```sh
git merge-file -p public/workspace.txt "$PREVIOUS_CLIENT_HTML" "$CLIENT_HTML" > merged.txt
```

Resolve each conflict by hand and check every changed line against the client file. Client lines 379 to 381, 409 and 417 of the Uniform Grid Colors file contain style text pasted inside script strings. That breaks the institute course master and the skill matrix in the client file, so the template keeps those two scripts from the previous approved HTML. Client code that writes a student, reads browser storage or reaches a parent frame needs an ERP equivalent before it can ship. Update the fixture hash in render-workspace.mjs, then run both comparison scripts.


## Grid and shell rules

- A grid shows at most ten columns. Wider grids hide the rest behind the `Columns` button above the grid; ticking an eleventh column is refused until another is unticked. Choices stay in the browser (`mvGlobalCols:*`). `scripts/render-workspace.mjs` fails if any page renders a grid wider than ten columns.
- The sidebar is resized by dragging its right edge; double-click resets it. Super Admin uses the ERP sidebar (`mvShellSidebarWidth`); other roles use the sidebar inside the workspace (`mvSidebarWidthV2`, `mvSidebarCollapsed`).
- Every role works in its own `/workspace` panel: no header shows "Back to ERP", and `/` opens the workspace for everyone except college logins.
- Summary cards (`.cards > .card`) take an accent colour from an eight-colour cycle.
- Dropdown options: for Admin and Super Admin, each option-list dropdown ends with "＋ Add / remove options…", which opens the list beside the dropdown. Lists are saved in `profileOptions` (removed values in `profileOptionsRemoved`) through the normal save. The admission Course dropdown adds or removes real `courses` rows through `changeCourse` in `src/app/workspace/courses.ts`; a course with students or batches cannot be removed. Status and workflow dropdowns stay fixed because the ERP's rules depend on their values.
