import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('./add-work.mjs', import.meta.url), 'utf8');
const workflow = await readFile(new URL('../.github/workflows/add-work.yml', import.meta.url), 'utf8');
const publisher = await readFile(new URL('./publish-pages.sh', import.meta.url), 'utf8');
const ratingsBuilder = await readFile(new URL('./build-ratings.mjs', import.meta.url), 'utf8');
const ratingsWorkflow = await readFile(new URL('../.github/workflows/ratings.yml', import.meta.url), 'utf8');
const catalogBuilder = await readFile(new URL('./build-catalog.mjs', import.meta.url), 'utf8');
const helper = source.indexOf('function findTargetDuplicate(');
const idLookup = source.indexOf('const imdbDuplicate = findTargetDuplicate(targetRecords, { imdbId }, posterManifest);');
const networkLookup = source.indexOf("const payload = await fetchJson('https://v3-cinemeta.strem.io/meta/' + kind + '/' + imdbId + '.json');");
const titleLookup = source.indexOf('const duplicate = findTargetDuplicate(targetRecords, {');

assert.ok(helper >= 0 && idLookup > helper,
  'The destination-list duplicate helper must exist before the exact IMDb lookup.');
assert.ok(networkLookup > idLookup,
  'Exact IMDb duplicates in the destination list must be detected before calling Cinemeta.');
assert.ok(source.includes("const listName = kind === 'movie' ? 'MOVIES' : 'SERIES';") &&
  source.includes('const targetRecords = data[listName];'),
  'The selected movie/series must be inserted into its own main archive list, not a different collection.');
assert.ok(source.includes('if (imdbDuplicate) return markAlreadyPresent(imdbDuplicate);'),
  'An exact IMDb duplicate in the target list must end as a successful no-op.');
assert.ok(titleLookup > networkLookup,
  'Target-list title/year fallback matching must run after external metadata has been verified.');
assert.ok(source.includes('if (duplicate) return markAlreadyPresent(duplicate);'),
  'A matching title/year already in the target list must end as a successful no-op.');
assert.ok(source.includes('findTargetDuplicate(data.SERIES, {') &&
  source.includes("'Justified'") &&
  source.includes('popularity-only Justified record must not block'),
  'A work present only in Popularity must still be addable to the main archive.');
assert.ok(source.includes('function releaseYear(meta)') &&
  source.includes('const metaYear = releaseYear(meta);') &&
  source.includes('The original release date must determine the archive year automatically.'),
  'The original premiere year must be derived consistently and covered by a regression fixture.');
assert.ok(source.includes('function matchesVerifiedImdbTitle(') &&
  source.includes('function verifiedImdbTitleDetails(') &&
  source.includes("https://api.imdbapi.dev/titles/") &&
  source.includes('details?.originalTitle') &&
  source.includes('details?.titleType?.id') &&
  source.includes('sourceId === imdbId') &&
  source.includes('sourceMetaId === imdbId') &&
  source.includes('const metaPrimaryTitleMatches = normalize(metaTitle) === normalize(title);') &&
  source.includes('if (!metaPrimaryTitleMatches || metaYear !== year || !metaTypeValid || !metaIdentityMatches)') &&
  source.includes('metaIdentityMatches ? metaAliases : []') &&
  source.includes('metaIdentityMatches') &&
  source.includes('titlesMatch(title, names)') &&
  source.includes("new URL('https://api.imdbapi.dev/search/titles')") &&
  source.includes("imdbIdentity = verifiedImdbTitleDetails(searchPayload, identityInput)") &&
  source.includes("...(Array.isArray(payload?.titles) ? payload.titles : [])") &&
  source.includes("function verifiedCinemetaAliasFallback(") &&
  source.includes("sourceMetaId, sourceYear, sourceTypeMatches") &&
  source.includes("sourceMetaId || '').trim() !== imdbId") &&
  source.includes("sourceTypeMatches !== true") &&
  source.includes("sourceYear) !== Number(year)") &&
  source.includes("sourceId === imdbId") &&
  source.includes("kind: 'movie', year: 2026, title: 'Ready or Not: Here I Come'") &&
  source.includes("canonicalTitle") &&
  source.includes("titleAliases: canonicalAliases"),
  'Title aliases must resolve to a canonical IMDb title only after exact ID, type and year verification.');
assert.ok(source.includes('already_present: true') &&
  source.includes('POSTER_MANIFEST_PATH') &&
  source.includes('readPosterManifest()') &&
  source.includes('identityForRecord(record, posterManifest)') &&
  source.includes('titleAliases'),
  'Old records must be matched by their poster-manifest IMDb identity and retain verified alternate titles.');
assert.ok(ratingsBuilder.includes('const maxAttempts = onlyUid ? 1 : 3;') &&
  ratingsBuilder.includes('const timeoutMs = onlyUid ? 9000 : 20000;') &&
  ratingsBuilder.includes('if (attempt === maxAttempts) throw error;'),
  'A single new-work rating must use one bounded request while full-catalog refreshes retain retries.');
assert.ok(ratingsWorkflow.includes("!contains(github.event.head_commit.message, '[fast-add]')") &&
  ratingsWorkflow.includes('gh workflow run deploy-svelte.yml --ref main -f mode=fast-data') &&
  publisher.includes('assets/data/ratings.json') &&
  publisher.includes('node scripts/build-ratings.mjs --check') &&
  publisher.includes('Ratings manifest integrity passed:'),
  'Ratings refreshes must avoid pipeline-only triggers and use the validated fast-data deployment path.');
assert.ok(workflow.includes('PUBLISH_SOURCE_CHANGES: "true"') &&
  workflow.includes('PUBLISH_CATALOG_UID: ${{ steps.add.outputs.uid }}') &&
  !workflow.includes('name: Commit validated source and generated data'),
  'The add-work workflow must publish one atomic source-plus-build commit, not push source files separately.');
assert.ok(publisher.includes('local source_catalog_update="${PUBLISH_SOURCE_CHANGES:-false}"') &&
  publisher.includes('local source_catalog_uid="${PUBLISH_CATALOG_UID:-}"') &&
  publisher.includes('local source_catalog_operation="${PUBLISH_CATALOG_OPERATION:-add}"') &&
  publisher.includes('local source_catalog_removed_uids="${PUBLISH_REMOVED_UIDS:-}"') &&
  publisher.includes('git fetch --quiet --no-tags --depth=50 origin +refs/heads/main:refs/remotes/origin/main') &&
  publisher.includes('git stash push --include-untracked --quiet') &&
  publisher.includes('git rev-parse origin/main') &&
  publisher.includes('git rebase origin/main') &&
  publisher.includes('feat: add verified work to archive [catalog-only:${catalog_uid}]') &&
  publisher.includes('chore: remove work from archive [catalog-only:${catalog_uid}]') &&
  publisher.includes('publish_commit_sha=') &&
  publisher.includes('Atomic catalog publish was rejected because main changed during the build'),
  'The publisher must sync safely, preserve the new source data, use the catalog-only marker, and fail closed on a race.');

const deleteWorkflow = await readFile(new URL('../.github/workflows/delete-work.yml', import.meta.url), 'utf8');
const addVerifier = await readFile(new URL('./verify-live-pages.mjs', import.meta.url), 'utf8');
const deleteVerifier = await readFile(new URL('./verify-live-pages-delete.mjs', import.meta.url), 'utf8');
const addVerifierMain = addVerifier.slice(addVerifier.indexOf('async function main()'));
assert.ok(deleteWorkflow.includes('PUBLISH_CATALOG_OPERATION: "delete"') &&
  deleteWorkflow.includes('PUBLISH_REMOVED_UIDS: ${{ steps.remove.outputs.removed_uids }}') &&
  deleteWorkflow.includes('verify-live-pages-delete.mjs') &&
  !deleteWorkflow.includes('PUBLISH_COMMIT_SHA:') &&
  deleteVerifier.includes('await verifyLivePagesAbsence({ expectedBuildInfo, removedUids, maxAttempts: 60 })') &&
  !deleteVerifier.includes('waitForPagesDeployment'),
  'The delete workflow must atomically publish and verify exact live build-info plus removed UID absence without depending on Actions run discovery.');
assert.ok(addVerifierMain.includes('await verifyLivePages({ expectedBuildInfo, expectedRecord, maxAttempts: 60 })') &&
  !addVerifierMain.includes('waitForPagesDeployment'),
  'The add-work workflow must confirm the exact published record directly from the official live catalog.');

const workerDeploy = await readFile(new URL('../.github/workflows/deploy-worker.yml', import.meta.url), 'utf8');
const workerSmoke = await readFile(new URL('../.github/workflows/worker-live-smoke.yml', import.meta.url), 'utf8');
assert.ok(workerDeploy.includes('cloudflare/wrangler-action@v4') &&
  workerDeploy.includes('CLOUDFLARE_API_TOKEN') &&
  workerDeploy.includes('CLOUDFLARE_ACCOUNT_ID') &&
  workerDeploy.includes('command: deploy --keep-vars'),
  'The Worker must deploy with the official Wrangler action while preserving dashboard variables.');
assert.ok(workerSmoke.includes('workflow_run:') &&
  workerSmoke.includes('workflows: ["Deploy Cloudflare Worker"]') &&
  workerSmoke.includes("github.event.workflow_run.conclusion == 'success'"),
  'Live Worker smoke checks must run after a successful Cloudflare deployment, not concurrently with it.');

const workerSource = await readFile(new URL('../cinema-proxy-worker.js', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/App.svelte', import.meta.url), 'utf8');
const openAddWorkStart = appSource.indexOf('async function openAddWork(): Promise<void> {');
const openAddWorkEnd = appSource.indexOf('function saveAddWorkSession', openAddWorkStart);
assert.ok(openAddWorkStart >= 0 && openAddWorkEnd > openAddWorkStart,
  'The Add Work open handler must be available for the selected-year prefill regression check.');
const openAddWorkSource = appSource.slice(openAddWorkStart, openAddWorkEnd);
assert.ok(openAddWorkSource.includes("const selectedYear = typeof year === 'number' ? year : null;") &&
  openAddWorkSource.includes('resetAddWorkForm();') &&
  openAddWorkSource.includes('if (selectedYear !== null) handleAddWorkQueryInput(String(selectedYear));'),
  'Opening Add Work from a selected archive year must prefill and automatically search that year; all-years view must remain blank.');

const synopsisBuilderSource = await readFile(new URL('./build-synopsis-catalog.mjs', import.meta.url), 'utf8');
assert.ok(synopsisBuilderSource.includes('function isTrustedOfficialStoryUrl(') &&
  synopsisBuilderSource.includes('function parseOfficialSynopsisPage(') &&
  synopsisBuilderSource.includes('function getOfficialSynopsisCandidates(') &&
  synopsisBuilderSource.includes('function choosePlot(record, officialDiscovery,') &&
  synopsisBuilderSource.includes('const officialDiscovery = curatedOfficialStory') &&
  synopsisBuilderSource.includes('sourceTier: "official-original"') &&
  synopsisBuilderSource.includes('translationProvider: "Official-source original Arabic"') &&
  synopsisBuilderSource.includes('verified-official-narrative-candidate'),
  'Synopsis acquisition must prefer identity-verified studio/platform sources, preserve provenance and use databases only as fallbacks.');
assert.ok(appSource.includes("https://api.imdbapi.dev/search/titles") &&
  appSource.includes('hasExactCinemetaName') &&
  appSource.includes('titleAliases: [...new Set(titleAliases)]') &&
  appSource.includes('a.titleAliases || []'),
  'When Cinemeta does not return an exact title/AKA match, the search must fall back to IMDb and rank verified aliases.');
assert.ok(catalogBuilder.includes('record.titleAliases') &&
  catalogBuilder.includes('record.searchAliases') &&
  catalogBuilder.includes('...record.searchAliases'),
  'IMDb-verified alternate names must survive the static catalog build and remain searchable after deployment.');
assert.ok(appSource.includes("if (updates.status === 'completed')") &&
  appSource.includes('scheduleAddWorkToastDismiss(requestId, ADD_WORK_SUCCESS_NOTICE_MS)') &&
  appSource.includes("else if (updates.status === 'failed' && activeAddWorkToastId === requestId)") &&
  appSource.includes('showTransientAddWorkMessage') &&
  appSource.includes('ADD_WORK_SUCCESS_MESSAGE_MS') &&
  appSource.includes('dismissAddWorkBackgroundJob(requestId)'),
  'Every successful add/delete job notice and confirmation message must auto-expire, while failed reports remain reviewable.');
assert.ok(appSource.includes('async function isDeleteWorkAbsentOnPublishedSite') &&
  appSource.includes('data/build-info.json') &&
  appSource.includes('generatedAt < job.startedAt - 15000') &&
  appSource.includes('Promise<boolean | null>') &&
  appSource.includes('const liveStillPresent = liveState === false') &&
  appSource.includes('قد يكون نشر لاحق قد أعاده') &&
  appSource.includes('DELETE_WORK_MAX_WAIT_MS = 180_000') &&
  appSource.includes('Date.now() - current.startedAt >= DELETE_WORK_MAX_WAIT_MS') &&
  appSource.includes('أوقفنا المتابعة التلقائية حتى لا يظل المؤشر عالقًا') &&
  appSource.includes("updates.status === 'failed'") &&
  appSource.includes('normalizeAddWorkText(record?.title) === normalizeAddWorkText(job.title)') &&
  appSource.includes('signal: AbortSignal.timeout(6000)') &&
  appSource.includes('}, 2300);') &&
  appSource.includes('تم حذف العمل من الكتالوج المنشور والتأكد من اختفائه.'),
  'Delete status must confirm the fresh live catalog directly and poll promptly instead of waiting only for GitHub Actions.');
const synopsisDialog = await readFile(new URL('../src/components/SynopsisDialog.svelte', import.meta.url), 'utf8');
const synopsisBuilder = await readFile(new URL('./build-synopsis-catalog.mjs', import.meta.url), 'utf8');
assert.ok(workerSource.includes('async function deleteWorkHealth') &&
  workerSource.includes('isDeleteWorkHealth') &&
  workerSource.includes('delete_work_available: ready'),
  'The Worker must expose an origin-restricted, secret-safe delete readiness endpoint.');
assert.ok(appSource.includes("new URL('/delete-work/health', WORKER_BASE)") &&
  appSource.includes('canManageCatalog={!!addWorkSessionToken && deleteWorkServiceAvailable}') &&
  appSource.includes('showDeleteServicePending={!!addWorkSessionToken && !deleteWorkServiceAvailable}') &&
  synopsisDialog.includes('showDeleteServicePending'),
  'The story dialog must hide the delete action until the Worker reports ready and explain when it is unavailable.');
assert.ok(synopsisBuilder.includes('if (process.argv.includes("--prune-stale"))') &&
  synopsisBuilder.includes('const missingUids = [...currentUids]') &&
  synopsisBuilder.includes('Refusing to prune synopsis details because current catalog records are missing'),
  'Synopsis pruning must fail closed if any remaining catalog work lacks its preserved story/details entry.');

console.log('Add-work duplicate short-circuit, atomic add/delete publishing, direct live-catalog verification, Cloudflare deploy and delete-readiness contracts passed.');
