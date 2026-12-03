# Implementation Plan: Solo RPG Offline App

## Overview

Este plano implementa o MVP descrito no design atual: backend **Django + Django Ninja** (PostgreSQL em produção, SQLite aceitável em desenvolvimento), frontend **Vue 3 (Composition API) + Pinia + Vite**, **Tailwind CSS + componentes headless + Iconoir**, persistência local em **IndexedDB (Dexie)** com **outbox**, **Cache API + Service Worker** (`vite-plugin-pwa`, modo `injectManifest`) e pipeline de imagens **drawsvg** que reaproveita `backend/map_generator.py` e `backend/image_test.py`.

A sincronização (push idempotente por `opId` com `ProcessedOperation`, pull completo de campanha, reconciliação por versionamento e append-only) faz parte do MVP, assim como a ficha simples, as Anotações da Sessão e a navegação inferior com quatro destinos (Ficha, Dados d6 / Oráculo, Mapa / Grid, Anotações). A monetização entra apenas em alto nível: modelos `Plan` e `Subscription`, endpoint `GET /subscription` e verificação local de pacotes de expansão. Não há cobrança, pagamento nem checkout neste plano.

Fora do plano (Pós-MVP, apenas pontos de extensão): combate, exploração hexagonal completa, dungeons, progressão de XP, magias com Caos Mágico (Requirements 9 a 13), Criatuário, geração de grid sob demanda no cliente e recursos cooperativos.

Código, identificadores e comentários ficam em inglês. Textos de interface ficam em português do Brasil.

### Sobre as referências a requisitos

O `requirements.md` está desatualizado em relação ao design (sincronização no MVP, backend Django, ficha simples, Anotações da Sessão e monetização). Por isso:

- Onde há requisito correspondente, a tarefa cita o item (por exemplo, `Requirements 3.1`).
- Onde não há, a tarefa cita a seção ou a propriedade do design (por exemplo, `Design §3.3` ou `Design Property 12`). A lista consolidada está na seção Notes.

## Tasks

- [ ] 1. Set up project structure and tooling
  - [ ] 1.1 Create the Django backend project in `backend/`
    - Create the Django project `rpgtools` (settings, urls, `api.py` placeholder for the `NinjaAPI` instance) next to the existing scripts, keeping `map_generator.py`, `image_test.py`, `adventure_names.py` and `character_names_creator.py` untouched
    - Create the apps `accounts`, `campaigns`, `sync`, `tables` and `grids` with empty `models.py`
    - Update `backend/requirements.txt` with Django, django-ninja, psycopg, pytest, pytest-django, hypothesis and drawsvg; configure `pytest.ini` and read secrets only from environment variables
    - _Requirements: 16.5, 16.7; Design §2 (Architecture, Estrutura de diretórios)_

  - [ ] 1.2 Create the Vue 3 frontend project in `frontend/`
    - Scaffold Vite + Vue 3 (Composition API, `<script setup>`) + TypeScript strict, Pinia, Vue Router, Dexie, `vite-plugin-pwa`
    - Configure Tailwind CSS, Headless UI for Vue and `iconoir-vue`
    - Configure Vitest, `fast-check`, `fake-indexeddb`, Testing Library for Vue, `axe-core` and Playwright
    - Create the layout from the design (`src/rules`, `src/data`, `src/stores`, `src/services`, `src/ui`, `src/sw`, `public/data/tables`, `public/data/grids`, `tests`)
    - Define shared types: `Result<T, E>`, `Die`, `Seed`, `AttributeModifier` and the glossary identifiers
    - _Requirements: 16.1, 17.6; Design §2 (Escolha de stack)_

- [ ] 2. Implement backend data models
  - [ ] 2.1 Implement the `accounts` app
    - Add a custom `User` model, `Plan` choices (`FREE`, `SUPPORTER`) and `Subscription` with `plan` and `expansion_pack_ids`
    - Create a default `FREE` subscription on user creation and register the models in Django Admin
    - _Design §3.1 (accounts/models.py), §6 (Monetização)_

  - [ ] 2.2 Implement the `campaigns` app models
    - Add `Campaign`, `Character`, `SessionNote` and `JournalEntry` exactly as in the design (UUID primary keys, `version` on `Campaign` and `Character`, client-assigned `created_at` on append-only entities)
    - Add migrations and Django Admin registration with filters by owner and campaign
    - _Requirements: 14.1, 14.2, 14.3, 15.1; Design §3.1 (campaigns/models.py)_

  - [ ] 2.3 Implement the `ProcessedOperation` model in the `sync` app
    - Add `ProcessedOperation` (`op_id` as primary key, `user`, `entity_type`, `entity_id`, `applied_at`, `result` in `APPLIED`, `CONFLICT`, `NOOP`) with migration and admin registration
    - _Design §3.1 (sync/models.py), §3.3 (Idempotência)_

- [ ] 3. Implement the Django Ninja API
  - [ ] 3.1 Implement Ninja schemas and Hypothesis strategies
    - Create `sync/schemas.py` with `OutboxEntryIn`, `SyncRequest`, `SyncEntryResult` and `SyncResponse`, plus schemas for campaign, character, note, journal entry and subscription
    - Create `sync/tests/strategies.py` with `outbox_entry_batches()` and related strategies that generate valid schema instances
    - _Design §3.1 (sync/schemas.py), Testing Strategy (Configuração dos testes de propriedade)_

  - [ ] 3.2 Implement authentication endpoints
    - Create the `NinjaAPI` instance in `rpgtools/api.py` and mount it in `urls.py`
    - Implement `POST /auth/register` and `POST /auth/login` using Django session authentication, with 422 responses on invalid payloads and no secret in logs
    - _Design §2 (Escolha de stack), §3.1 (Outros endpoints Ninja)_

  - [ ] 3.3 Implement the sync push endpoint
    - Implement `POST /sync` in `sync/api.py`, mounted in `rpgtools/api.py`, with `auth=django_auth`
    - Return `ALREADY_PROCESSED` when `ProcessedOperation(op_id)` exists; for `character` and `campaign` apply `UPSERT` only when `base_version` equals the current version, bump `version`, and return `CONFLICT` with `server_version` and `server_payload` otherwise
    - For `session_note` and `journal_entry` always insert (append-only, ordered by `client_created_at`), without overwriting or deduplicating beyond the `op_id` check
    - Process each batch in a single transaction, record `ProcessedOperation` for each applied or conflicting entry, and scope every operation to the authenticated owner; do not record the `op_id` when the payload fails validation
    - _Design §3.1 (sync/api.py), §3.3 (Push, Idempotência, Resolução de conflito)_

  - [ ] 3.4 Implement pull, tables and subscription endpoints
    - Implement `GET /campaigns`, `GET /campaigns/{id}` (full state for a new device, owner-scoped) in `campaigns/api.py`
    - Implement `GET /tables/version` and `GET /subscription`, and mount the routers in `rpgtools/api.py`
    - _Requirements: 15.1; Design §3.1 (Outros endpoints Ninja), §3.3 (Pull), §6 (Monetização)_

  - [ ]* 3.5 Write property test for sync idempotency
    - **Property 12: Resending the same outbox batch never duplicates nor loses effect**
    - Use Hypothesis (`max_examples=100`) with the real Django test database in `sync/tests/test_idempotency.py`
    - **Validates: Design Property 12 (Requirement 18.1 provisório, ainda ausente no requirements.md)**

  - [ ]* 3.6 Write property test for versioned reconciliation
    - **Property 13: Versioned reconciliation never silently loses a write**
    - Write in `sync/tests/test_versioned_reconciliation.py`
    - **Validates: Design Property 13 (Requirement 18.2 provisório, ainda ausente no requirements.md)**

  - [ ]* 3.7 Write property test for append-only reconciliation
    - **Property 14: Append-only reconciliation keeps every entry and chronological order on read**
    - Write in `sync/tests/test_append_only.py`
    - **Validates: Requirements 14.4; Design Property 14 (Requirement 18.3 provisório, ainda ausente no requirements.md)**

  - [ ]* 3.8 Write unit and integration tests for auth, pull and subscription
    - Test register and login, owner isolation on `/sync` and `/campaigns/{id}`, 422 on malformed payloads, and that a `FREE` user has no unlocked `expansion_pack_ids`
    - _Design Testing Strategy (Testes de exemplo e de unidade), §6 (Monetização)_

- [ ] 4. Implement the asset pipeline (tables and grids)
  - [ ] 4.1 Implement the `export_tables` management command
    - Create `tables/management/commands/export_tables.py` that writes versioned JSON files (`formatVersion`, `meta` with source and page) to `frontend/public/data/tables/`
    - Include the Event, Random Words, NPC, Story Hooks and Weather tables, the Classic Roll lookup tables used in the MVP, and name lists exported from `adventure_names.py` and `character_names_creator.py` (fr_FR, it_IT, en, pt_BR)
    - Validate full coverage (no gaps or overlaps for d6, 2d6 and D66) before writing, and fail the command on any gap
    - _Requirements: 5.1, 5.7, 6.13, 14.5, 16.1, 16.2, 16.5_

  - [ ] 4.2 Implement the `render_grids` management command with drawsvg
    - Create `grids/management/commands/render_grids.py` that reuses terrain generation from `map_generator.py` and the hexagon rendering approach from `image_test.py`, importing them instead of copying code
    - Write one SVG per terrain and area to `frontend/public/data/grids/`, named by content hash, plus a `manifest.json` mapping ids to hashed files
    - Make the output deterministic for the same input
    - _Requirements: 16.4; Design §5 (Pipeline de imagens de grid)_

  - [ ]* 4.3 Write tests for the asset pipeline
    - Test that `export_tables` rejects tables with gaps, that exported files carry `meta.source` and `meta.page`, and that `render_grids` is deterministic and its manifest references existing files
    - _Requirements: 5.7, 16.2; Design §5_

- [ ] 5. Implement frontend rules (pure functions)
  - [ ] 5.1 Implement the DiceEngine in `src/rules/dice/`
    - Implement `createSecureSource` (`crypto.getRandomValues` with rejection sampling), `createSeededSource` (mulberry32) and `createManualSource` returning `OUT_OF_RANGE` outside 1 to 6
    - Implement `createDiceEngine` with `d6`, `twoD6` (with `easier` and `harder`), `threeD6`, `d66`, `nd6` and `reseed`
    - Record `dice`, `keptDice`, `modifier`, `total` and an ISO `timestamp` in each `Roll`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_

  - [ ]* 5.2 Write property test for die range
    - **Property 1: Individual dice are always uniform in [1, 6]**
    - Write in `tests/rules/dice-range.test.ts`
    - **Validates: Requirements 3.1**

  - [ ]* 5.3 Write property test for D66 decomposition
    - **Property 2: D66 always decomposes into valid tens and units**
    - Write in `tests/rules/d66.test.ts`
    - **Validates: Requirements 3.2**

  - [ ]* 5.4 Write property test for roll totals
    - **Property 3: Total equals the sum of kept dice plus modifier, with a valid ISO timestamp**
    - Write in `tests/rules/roll-total.test.ts`
    - **Validates: Requirements 3.4**

  - [ ]* 5.5 Write property test for seed reproducibility
    - **Property 4: Same seed produces the same roll sequence**
    - Write in `tests/rules/seed.test.ts`, using `createSeededSource` with the seed generated by `fast-check`
    - **Validates: Requirements 3.5**

  - [ ] 5.6 Implement the Oracle in `src/rules/oracle/`
    - Implement `decideOracle(r, e)` (YES when `r >= 4`, event when `r === e`) and `consultOracle`, which rolls two separate d6 and a D66 on the `event` table when an event triggers
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8_

  - [ ]* 5.7 Write property test for the Oracle decision
    - **Property 5: The Oracle answers and triggers events by the matching-dice rule**
    - Write in `tests/rules/oracle.test.ts`, exhausting the 36 pairs
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.8**

  - [ ] 5.8 Implement simple-sheet character rules in `src/rules/character/`
    - Implement `attributeModifierFromRoll`, `armorClassFromRoll`, `INITIAL_SAVING_THROW` (9) and `rollStartingHp` (`max(1, d6 + physical)`)
    - Implement `validateCharacter` for the simple sheet (`name`, `armorClass`, `savingThrow`, `characterClass`, `hp`, `weapon`, `physical`, `mental`, `ability`, optional `spells`), returning field-level errors
    - Add the bundled data for abilities, the three classes and the weapon table
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.12; Design §4.1 (Ficha)_

  - [ ]* 5.9 Write property test for conversion ranges
    - **Property 6: Total-to-category conversions respect the rule table ranges exactly**
    - Write in `tests/rules/conversions.test.ts`
    - **Validates: Requirements 6.2, 6.6**

  - [ ]* 5.10 Write property test for starting HP
    - **Property 7: Starting HP is never below 1**
    - Write in `tests/rules/starting-hp.test.ts`
    - **Validates: Requirements 6.4**

  - [ ] 5.11 Implement checks in `src/rules/checks/`
    - Implement `resolveCheck` (fixed or random difficulty, attribute and extra modifiers) and `resolveSavingThrow`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

  - [ ]* 5.12 Write property test for checks
    - **Property 8: A check succeeds if and only if the total reaches the difficulty**
    - Write in `tests/rules/check.test.ts`
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4**

  - [ ]* 5.13 Write property test for saving throws
    - **Property 9: A saving throw succeeds if and only if the total reaches the SV**
    - Write in `tests/rules/saving-throw.test.ts`
    - **Validates: Requirements 8.5**

  - [ ] 5.14 Implement the TableRegistry and generators in `src/rules/tables/`
    - Implement `lookup`, `rollTable`, `validateTable` and the versioned JSON loader; return `TABLE_NOT_FOUND`, `NO_ENTRY_FOR_VALUE` and `INVALID_TABLE_FILE` as `Result` errors
    - Implement `rollRandomWords` (default 3), `generateNpc` (six tables), `generateStoryHook`, `generateWeather`, `generateAdventureTitle` and `suggestName`
    - Implement `importTables` for player-provided table files
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.9, 6.13, 14.5, 16.1, 16.2, 16.6_

- [ ] 6. Implement the local data layer, outbox and sync client
  - [ ] 6.1 Implement the Dexie LocalStore and repositories in `src/data/`
    - Declare schema v1 as in the design (`campaigns`, `characters`, `sessionNotes`, `journal`, `outbox`, `grids`, `meta`, plus `diagnostics`) and `LOCAL_SCHEMA_VERSION`
    - Implement repositories for campaigns, characters, session notes, journal and meta, and a diagnostic logger that never calls the network
    - Capture `QuotaExceededError` as an application error and request `navigator.storage.persist()` at startup, tolerating denial
    - _Requirements: 15.1, 15.6, 15.7, 15.8, 17.9; Design §3.2_

  - [ ] 6.2 Implement transactional outbox writes
    - Implement `enqueueWithWrite` in `src/data/outbox.ts`, which saves the entity and creates an `OutboxEntry` (`opId` from `crypto.randomUUID()`, `baseVersion`, `status: "PENDING"`) in the same Dexie transaction
    - Implement queries for pending entries ordered by `clientCreatedAt`, status updates and compaction of old `SYNCED` entries
    - _Design §3.2 (OutboxEntry), §3.3 (Push), §4.3_

  - [ ] 6.3 Implement the API client and OutboxService in `src/services/`
    - Implement a typed API client for `/auth/*`, `/sync`, `/campaigns` and `/subscription`
    - Implement `OutboxService`: send `PENDING` entries in batches to `POST /sync`, mark `APPLIED` and `ALREADY_PROCESSED` as `SYNCED`, mark `CONFLICT` and expose the server version, log `REJECTED` to diagnostics, and retry network failures with exponential backoff
    - Implement conflict resolution (keep local by resending with the updated `baseVersion`, or accept the server version) and the full-campaign pull for a new device
    - Never call the network when the user is not authenticated or the browser is offline
    - _Requirements: 15.9, 15.10, 15.11, 15.12, 15.13; Design §3.3, §4.3_

  - [ ] 6.4 Implement `BackupService`
    - Implement `exportCampaign`, `parseBackup` (`INVALID_JSON`, `UNKNOWN_SCHEMA_VERSION`, `INVALID_STRUCTURE`) and `importBackup` with `REPLACE` and `COPY` strategies in a single transaction, leaving the store untouched on any error
    - _Requirements: 15.2, 15.3, 15.4, 15.5_

  - [ ]* 6.5 Write property test for character persistence
    - **Property 10: A saved character is recovered equivalently**
    - Write in `tests/data/character-roundtrip.test.ts` with `fake-indexeddb`, with and without `spells`
    - **Validates: Requirements 6.11**

  - [ ]* 6.6 Write property test for notes and journal persistence
    - **Property 11: Saved session notes and journal entries are recoverable without loss**
    - Write in `tests/data/notes-journal-roundtrip.test.ts`
    - **Validates: Requirements 4.6, 4.7, 14.2, 14.3**

  - [ ]* 6.7 Write property test for backup round trip
    - **Property 15: Exported then imported backup yields an equivalent campaign**
    - Write in `tests/data/backup-roundtrip.test.ts`
    - **Validates: Requirements 15.2, 15.3, 15.4, 15.5**

  - [ ]* 6.8 Write unit tests for outbox and sync client
    - Test atomic entity and outbox writes, ordering, backoff after failure, conflict resolution paths, no network call while offline or unauthenticated, and rejection of invalid backups
    - _Requirements: 15.4, 15.11, 15.12, 15.13, 17.7; Design §3.3_

- [ ] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Implement Pinia stores
  - [ ] 8.1 Implement campaign and character stores in `src/stores/`
    - Implement `useCampaignStore` (create, rename, open, delete with confirmation cascading to all local stores and an outbox `DELETE`) and `useCharacterStore` (load, edit with autosave within 1 second, active character switching)
    - Every edit goes through `enqueueWithWrite` with the current `baseVersion`
    - _Requirements: 6.11, 7.2, 7.6, 14.1, 14.6, 14.7; Design §4.1 (Ficha)_

  - [ ] 8.2 Implement dice, oracle and journal stores
    - Implement `useDiceStore` (rolls, seed, manual dice with range errors, advantage) and `useOracleStore` (consultation with optional question, event roll, random tables and generators)
    - Implement `useJournalStore` (append-only history through `enqueueWithWrite`, search, type filter, chronological order) and log `NO_ENTRY_FOR_VALUE` to diagnostics
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.7, 3.8, 4.1, 4.6, 4.7, 5.8, 5.9, 14.2, 14.4; Design §4.1_

  - [ ] 8.3 Implement the session notes store
    - Implement `useSessionNotesStore` with debounced instant save to the LocalStore, creation of a new append-only `SessionNote` for edits, and outbox enqueue
    - _Design §3.2 (SessionNote), §4.1 (Anotações da Sessão)_

  - [ ] 8.4 Implement auth and sync stores
    - Implement `useAuthStore` (register, login, logout, session state) and `useSyncStore` (online detection via `online` event, periodic check in foreground, manual retry, pending count, conflict list)
    - Keep the app fully usable without an account
    - _Requirements: 15.9, 15.10, 15.13, 17.7; Design §3.3, §4.3_

  - [ ] 8.5 Implement the entitlements store
    - Implement `useEntitlementsStore` that reads `GET /subscription`, caches the result locally and tells the `TableRegistry` which expansion packs may be loaded; with no cached data, treat the user as `FREE`
    - Never gate any core rule from Classic Roll or the Oracle
    - _Design §6 (Monetização, Princípio de não bloqueio de regra)_

- [ ] 9. Implement the PWA and offline behavior
  - [ ] 9.1 Configure the Service Worker and manifest
    - Configure `vite-plugin-pwa` in `injectManifest` mode in `vite.config.ts` and write `src/sw/sw.ts` with precache of the shell, `/data/tables/*.json` and `/data/grids/*.svg`, `NavigationRoute` fallback to `index.html` and `CacheFirst` for grid SVGs and optional images
    - Implement the update flow: background download, `waiting` state, user confirmation, `SKIP_WAITING` and reload
    - Add the web manifest with name, icons and `standalone` display
    - Keep sync out of the Service Worker
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6; Design §2 (Estratégias do Service Worker), §5_

  - [ ] 9.2 Add the precache size budget check
    - Add a script `scripts/check-precache-size.ts` that sums the precache manifest bytes (shell, tables and base grids) and fails above 5 MB, excluding optional images and expansion grids
    - _Requirements: 17.5; Design Testing Strategy (Teste de orçamento de build)_

  - [ ]* 9.3 Write Playwright tests for offline use and reconnection
    - Test first load and cache, offline launch, update prompt, offline roll, grid served without network, and offline edits that reach the backend after reconnection
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 15.10, 15.13; Design §4.2, §4.3_

- [ ] 10. Implement the user interface
  - [ ] 10.1 Implement the app shell, theme, icons and bottom navigation
    - Build the fixed bottom navigation with four destinations (Ficha, Dados / Oráculo, Mapa / Grid, Anotações), Vue Router with lazy-loaded views, and a semantic icon map for Iconoir (`dice`, `book`, `map`, `note`)
    - Apply Tailwind with CSS-variable light and dark themes via `prefers-color-scheme`, 44 px minimum touch targets, roll actions in the bottom half up to 480 px, no horizontal scroll from 320 px to 1280 px, `prefers-reduced-motion` and contrast of at least 4.5:1
    - Create placeholder views that later tasks replace
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 17.8; Design §4.1, §5_

  - [ ] 10.2 Implement the Ficha screen
    - Show and edit all simple-sheet fields and the optional `spells`, with autosave within 1 second, field-level validation, character switching and a guided creation flow using random or manual choices and name suggestions
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.11, 6.12, 6.13, 7.2, 7.6; Design §4.1_

  - [ ] 10.3 Implement the Dados / Oráculo screen
    - Add the dice roller (1d6, 2d6, 3d6, D66, advantage), optional seed, manual dice entry with range errors, check and saving throw, the Oracle with optional question, the random tables and generators, and automatic history saving with a save-to-Journal action
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.7, 3.8, 4.1, 4.6, 4.7, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8, 5.9, 8.1, 8.2, 8.3, 8.4, 8.5, 14.2, 14.4, 14.5, 17.4_

  - [ ] 10.4 Implement the Mapa / Grid screen
    - Render the SVG from `/data/grids/` using `manifest.json`, always served from the Cache API, with touch pan and zoom and an offline placeholder when a SVG is missing from the cache
    - _Design §4.1 (Mapa / Grid), §5 (Pipeline de imagens de grid)_

  - [ ] 10.5 Implement the Anotações screen
    - Add a free-text session notes editor with instant save, a chronological list and a search field
    - _Design §4.1 (Anotações da Sessão), §3.2 (SessionNote); Requirements 14.3, 14.4_

  - [ ] 10.6 Implement settings, account, sync and backup screens
    - Add login and registration, sync status (pending count, last sync, manual retry), the conflict resolution dialog (keep local or accept server), campaign management, backup export and import with a conflict strategy choice, table file import, and the About screen with "Por Wyrdlands" and the Classic Roll and VrzzN credits
    - _Requirements: 14.1, 14.6, 14.7, 15.2, 15.3, 15.4, 15.7, 15.12, 16.3, 16.6; Design §4.3_

  - [ ]* 10.7 Write UI and accessibility tests
    - Check touch target size, accessible labels with `axe-core`, no horizontal scroll at 320 px, contrast in both themes, bottom navigation behavior and reduced motion
    - _Requirements: 2.1, 2.2, 2.5, 2.6, 17.8; Design Testing Strategy (Testes de snapshot e acessibilidade)_

- [ ] 11. Final integration and wiring
  - [ ] 11.1 Wire all parts together
    - Register Pinia, the router and the Service Worker in `main.ts`; add `app.config.errorHandler` and `onErrorCaptured` that log to diagnostics and show a recovery screen keeping Anotações and Backup reachable
    - Offer a backup export on `QuotaExceededError`, start the sync loop and the storage persistence request at startup, and map every error code (`OUT_OF_RANGE`, `NO_ENTRY_FOR_VALUE`, `INVALID_JSON`, `UNKNOWN_SCHEMA_VERSION`, `INVALID_STRUCTURE`, `CONFLICT`, `REJECTED`, quota) to a Portuguese message
    - _Requirements: 1.6, 5.9, 15.4, 15.7, 15.8, 17.9; Design Error Handling_

  - [ ]* 11.2 Write end-to-end integration tests
    - Test the flow: create a campaign and a character, consult the Oracle, write a note, sync against a Django test instance, pull on a second client, export, delete and import the backup
    - _Requirements: 4.6, 6.11, 14.2, 14.6, 15.2, 15.3, 15.5; Design §3.3, Testing Strategy (Testes de integração)_

- [ ] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Property tests cover Design Properties 1 to 15: Properties 1 to 11 and 15 in `fast-check`/Vitest, Properties 12 to 14 in Hypothesis/pytest
- Pós-MVP, fora deste plano: Requirements 9 a 13 (combate, hex, dungeon, progressão, magias), Reação, Moral, Surpresa e Distância de encontro (Requirement 8.6 a 8.11), estado de vida por nível (7.3 e 7.4), Criatuário e geração de grid no cliente
- Monetização é apenas de alto nível (`Plan`, `Subscription`, `GET /subscription`, verificação local de pacotes). Pagamento e checkout não estão no plano
- O `requirements.md` não foi editado; a numeração Requirement 18 citada nas Properties 12 a 14 é provisória, como indicado no design

### Referências sem requisito correspondente no requirements.md

- Backend Django, Django Ninja, modelos e Admin (1.1, 2.1, 2.2 em parte, 2.3, 3.1, 3.2): Design §2 e §3.1
- Endpoints `POST /sync`, pull e `ProcessedOperation` (3.3, 3.4, 6.2, 6.3): Design §3.1 e §3.3
- Propriedades 12, 13 e 14 (3.5, 3.6, 3.7): Design Properties 12 a 14 (Requirement 18 provisório)
- Pipeline drawsvg e grids (4.2, 4.3, 10.4): Design §5
- Ficha simples e Anotações da Sessão (5.8 em parte, 8.3, 10.2 em parte, 10.5): Design §3.2 e §4.1
- Quatro destinos de navegação, Tailwind, Iconoir (10.1 em parte): Design §2 e §4.1
- Monetização (2.1, 3.4 em parte, 8.5, 3.8 em parte): Design §6
- Autenticação e conta (3.2, 8.4, 10.6 em parte): Design §2 e §3.1

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "5.1", "6.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "4.1", "4.2", "5.2", "5.3", "5.4", "5.5", "5.6", "5.8", "5.11", "6.2", "6.4"] },
    { "id": 3, "tasks": ["3.1", "4.3", "5.7", "5.9", "5.10", "5.12", "5.13", "5.14", "6.3", "6.5", "6.6", "6.7"] },
    { "id": 4, "tasks": ["3.2", "6.8"] },
    { "id": 5, "tasks": ["3.3"] },
    { "id": 6, "tasks": ["3.4", "3.5", "3.6", "3.7"] },
    { "id": 7, "tasks": ["3.8"] },
    { "id": 8, "tasks": ["7"] },
    { "id": 9, "tasks": ["8.1", "8.2", "8.3", "8.4", "9.1"] },
    { "id": 10, "tasks": ["8.5", "9.2", "10.1"] },
    { "id": 11, "tasks": ["10.2", "10.3", "10.4", "10.5", "10.6"] },
    { "id": 12, "tasks": ["10.7", "11.1"] },
    { "id": 13, "tasks": ["9.3", "11.2"] },
    { "id": 14, "tasks": ["12"] }
  ]
}
```
