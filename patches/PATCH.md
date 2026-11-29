# Aula personal fork: patches, private update channel and the upstream check

Upstream: https://github.com/luumlabs/aula
Fork: https://github.com/Magid-William/aula (public; no PR upstream)

The release workflow starts from a fresh upstream `main`, applies the patches it still needs, builds,
signs and publishes a release on the fork; the installed app then updates itself from that release.
The fork's own `main` follows upstream with plain merges, because the Linux arm64 build (the one the
postmarketOS server mounts) is built from `main` itself. Merging is kept boring: patch files and
fork-only workflows live in `patches/` and `.github/workflows/`, so they rarely collide.

## The patches

Aula 0.2.9 already ships the two features this fork used to patch in — multiline typed answers
([#69](https://github.com/luumlabs/aula/issues/69)) and highlighted code in Markdown
([#67](https://github.com/luumlabs/aula/issues/67)) — so `10-multiline-69.patch` and
`20-code-highlight-67.patch` are retired and only their history remains.

| Patch | Upstream issue | Contents | Applied |
|---|---|---|---|
| `30-opencode-session.patch` | — | `src/main/services/ai/providers/openai.ts` sends `x-opencode-session` to `opencode.ai`: the provider's cache key, or `aula-` plus a fingerprint of the conversation's first two messages (stable per conversation, no content sent); a header configured by hand still wins. Test in `providers/openai.test.ts` | always (drop it when upstream sends a session header) |
| `90-fork-channel.patch` | — | `electron-builder.yml` publishes to `Magid-William/aula`; `src/main/services/updates/signature.ts` trusts the fork's Ed25519 key | always |

`30` exists because a third party changed its rules, not because Aula lacks a feature: OpenCode Go now
rejects any chat request without an `x-opencode-session` header (400 `MissingSessionID`), and Aula
sends none, so every course step failed with «(400). Provider detail: Request is missing
x-opencode-session».

They touch disjoint files, so they apply in order `30 → 90` with `git apply --3way`.

## Before applying: does upstream already have it?

Both remaining patches are `always: true`: they have no upstream issue to watch (`30` covers a
third-party rule, `90` is the fork's own update channel), so the workflow applies them and stops
with an error if one no longer fits. That is how `10` and `20` were retired: when 0.2.9 landed the
features, the merge showed it and the patches were deleted.

`patches/upstream-check.mjs` still exposes `detect`/`list`/`check` for the release workflow; a feature
added later can use `always: false` plus an issue number and markers like this:

| Key | File | All markers |
|---|---|---|
| `example` | `src/renderer/src/some/File.tsx` | a marker on every line that must exist |

A closed issue alone is not enough: it may be a duplicate, a wontfix or a partial fix. In that case
the workflow logs `::warning::` and keeps our patch. If `gh` or the checker fails, it also keeps
our patch — the build never silently loses a feature.

Both the decision table and the result go to the run summary; the release notes say
`own patch: …` or `upstream: …` per feature.

## Manual overrides

`workflow_dispatch` on the fork:

- `force`: `none | all | opencode-session` — apply our patch even when upstream has the feature
  (for when their fix is incomplete or the markers are a false positive).
- `dry_run`: stop after the patches are applied and `git diff --stat` is printed. No install,
  build or publish. It ignores the existing-release guard, so it also works for a version whose
  release is already published.

## Signing

- Public key: in `UPDATE_PUBLIC_KEYS` (`src/main/services/updates/signature.ts`).
- Private key (PKCS#8 PEM): GitHub secret `AULA_UPDATE_SIGNING_KEY` and the offline copy at
  `~/.aula-signing/update-ed25519.key`. **Never commit it.**
- `scripts/release-sign.mjs release` signs `latest.yml` (and the release notes) before upload.
- If the private key is lost, installed copies stop accepting updates; publish a build with a new
  key and install it by hand.

## The workflow

`.github/workflows/aula-release.yml`, daily at 04:00 UTC + `workflow_dispatch`:

1. `git fetch --depth=1 upstream main`; read its `package.json` version.
2. Skip if the release tag already exists (`v<version>`, or `patched-<version>` when upstream's tag
   is already in the fork).
3. Copy `patches/*.patch` and `patches/upstream-check.mjs` to `RUNNER_TEMP` (the next step replaces
   the working tree, which removes `patches/`).
4. `git checkout -B build FETCH_HEAD`; for each feature, check the issue and the markers; apply what
   is still needed.
5. `npm ci` → `tsc -p tsconfig.web.json` → renderer exercise tests (plus `src/renderer/src/lib`
   while the code patch is applied).
6. `npm run build` → `electron-builder --win nsis --x64 --publish never`.
7. `node scripts/release-sign.mjs release` with the secret.
8. `gh release create` the installer, `latest.yml` and the blockmap.

On a conflict or a failing test the job stops and publishes nothing.

## Adding the next feature (the loop)

1. Fix it on a branch of the fork, with tests; use it locally.
2. Open an upstream issue (English, screenshots, expected behaviour) **without** a PR.
3. Generate the patch against the current `upstream-base.txt` commit:
   `git diff <base>..<branch> -- src > patches/20-<name>-<issue>.patch` (number it so it sorts
   between 10 and 90).
4. Add a `key`/`issue`/`patch`/markers entry to `patches/upstream-check.mjs` and a test in
   `patches/upstream-check.test.mjs`.
5. Add the row to the table above, push the fork's `main`, and let the daily run pick it up.
6. When the upstream issue closes and the markers appear, the patch stops being applied on its own;
   delete it (and its markers) after one green build without it.

## Manual local build

```powershell
cd D:\Dev\Playground\Projects\Apps\aula\aula-src
npm run build
npx electron-builder --win nsis --x64 --publish never
node scripts/release-sign.mjs release
```

## Updating a patch after an upstream rewrite

```powershell
cd D:\Dev\Playground\Projects\Apps\aula\aula-src
git fetch --depth 1 origin main
git checkout -B upstream-work FETCH_HEAD
git apply --3way ..\patches\30-opencode-session.patch ..\patches\90-fork-channel.patch
# resolve, keeping the behaviours above
git diff --output=..\patches\30-opencode-session.patch FETCH_HEAD..HEAD -- src/main/services/ai
```

Then commit the updated patch files to the fork's `main`. `upstream-base.txt` holds the commit the
patches were last regenerated from.
