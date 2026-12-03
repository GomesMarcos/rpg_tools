# Design Document

## Overview

O Solo RPG Offline App é um PWA mobile-first para jogar RPG solo com d6, baseado nas regras de Classic Roll e no Oráculo VrzzN (ambos de Wyrdlands). O jogo é jogável 100% offline no navegador, com um backend Django que fornece autenticação, API tipada, painel administrativo e um protocolo de sincronização por fila (outbox) para reconciliar os dados do jogador entre dispositivos, sem perda nem duplicação.

Esta revisão substitui a stack do design anterior (React + Zustand + Dexie, sem backend, sincronização adiada para a "Fase 3") pela stack definida pelo usuário:

- **Backend: Django + Django Ninja**, com schemas Pydantic tipados, reaproveitando autenticação e ORM do Django e o painel administrativo para curadoria de tabelas e suporte.
- **Frontend: Vue 3 (Composition API) + Pinia**, mobile-first e instalável como PWA.
- **Persistência e cache offline no navegador**: IndexedDB para o estado do jogo e para a fila de sincronização (outbox); Cache API e Service Worker para pré-cache de imagens de terreno/grid geradas com `drawsvg` e dos demais assets estáticos.
- **Sincronização desde o MVP**, não como fase posterior: o cliente joga 100% offline e, ao reconectar, envia a outbox ao Django Ninja de forma idempotente (`op_id` único), com reconciliação por versionamento (ficha, grid) ou por anexação (append-only, para notas e histórico).
- **Ícones**: Iconoir. **Imagens de grid**: geradas com `drawsvg` (Python, reaproveitando `map_generator.py` e `image_test.py`) e cacheadas no navegador.
- **Monetização**: modelo freemium com pacotes de expansão e um "supporter pack", detalhado na Seção 6.

Decisões principais mantidas do design anterior, porque continuam corretas independentemente da stack:

- **Lógica de regras como funções puras**, separadas de interface e armazenamento, para permitir testes de propriedade com seeds reproduzíveis.
- **Todo acesso a aleatoriedade passa por um `DiceEngine` injetado.**
- **Tabelas e regras em JSON versionado**, com metadados de origem, exportadas pelo backend Python.
- **Offline-first**: nenhuma função de jogo do MVP depende de rede.

### Correspondência de termos de domínio

A prosa usa os termos dos requisitos. O código usa apenas os identificadores em inglês abaixo. A tabela foi estendida com os termos novos do prompt (ficha simplificada, anotações de sessão, sincronização).

| Termo do requisito / prompt | Identificador em inglês |
|---|---|
| App | `App` |
| Service_Worker | `ServiceWorker` |
| Armazenamento_Local | `LocalStore` |
| Motor_de_Dados | `DiceEngine` |
| Rolagem | `Roll` |
| D66 | `D66` |
| Oráculo | `Oracle` |
| Dado_de_Resposta | `answerDice` |
| Dado_de_Evento | `eventDice` |
| Evento | `OracleEvent` |
| Tabela_Aleatória | `RandomTable` |
| Personagem | `Character` |
| Atributo_Modificador | `AttributeModifier` |
| Físico / Mental | `physical` / `mental` |
| Salvaguarda (SV) | `SavingThrow` (campo `savingThrow`) |
| Teste | `Check` |
| Dificuldade | `Difficulty` |
| Campanha | `Campaign` |
| Mapa_Hexagonal / Grid | `HexMap` / `Grid` |
| Semente | `Seed` |
| Diário | `Journal` (histórico de rolagens/oráculo) |
| Anotações da Sessão | `SessionNote` |
| Habilidade | `Ability` |
| Classe | `CharacterClass` |
| Arma | `Weapon` |
| Classe de Armadura (CA) | `armorClass` |
| Magias | `spells` |
| Fila de Sincronização (outbox) | `OutboxQueue` / `OutboxEntry` |
| Identificador de operação | `opId` |
| Operação processada (idempotência) | `ProcessedOperation` |
| Backup_Local | `LocalBackup` |
| Serviço Remoto / Backend | `RemoteApi` |
| Assinatura / Plano | `Subscription` / `Plan` |
| Pacote de Suporte | `SupporterPack` |

## 1. Visão Geral e Escopo

### Objetivo

Permitir que um jogador solo jogue uma sessão completa de Classic Roll / Oráculo VrzzN inteiramente no celular, sem papel e sem depender de conexão durante a partida, com os dados preservados e sincronizados entre dispositivos quando a conexão existir.

### MVP (dentro do escopo deste design)

- Ficha de personagem simples: `name`, `armorClass`, `savingThrow`, `characterClass`, `hp`, `weapon`, `physical`, `mental`, `ability`, e o campo opcional `spells`.
- Navegação inferior fixa com quatro destinos: Ficha, Dados d6 / Oráculo, Mapa / Grid, Anotações da Sessão.
- `DiceEngine` para 1d6, 2d6, 3d6, D66, vantagem/desvantagem, semente opcional e entrada manual.
- Oráculo VrzzN (dado de resposta + dado de evento) com histórico automático.
- Consulta offline a regras e tabelas aleatórias (Evento, Palavras Aleatórias, NPC, Ganchos, Clima).
- Exibição do grid/terreno a partir de imagens SVG pré-geradas e pré-cacheadas, sem requisição de imagem durante o jogo.
- Bloco de Anotações da Sessão com salvamento instantâneo em IndexedDB.
- Jogo 100% funcional offline: ficha, dados, oráculo, anotações e grid.
- Sincronização outbox → Django Ninja ao reconectar, idempotente por `opId`, com reconciliação (versionamento para ficha/grid, append-only para notas e histórico).
- Autenticação de conta (Django) para identificar o dono dos dados sincronizados.
- Backup local exportável/importável em JSON, complementar à sincronização (funciona mesmo para quem nunca ativa conta/sincronização).

### Pós-MVP (fora deste design, mantido como ponto de extensão)

- Combate detalhado, exploração de dungeon, progressão de XP/tesouro e magias com Caos Mágico (regras completas de Classic Roll para essas áreas) — a lógica de regras já prevista no design anterior é reaproveitável como módulos `rules/combat`, `rules/dungeon`, `rules/magic`, portados de TypeScript para a camada de regras do Vue app.
- Criatuário (bestiário) e geração de ilustrações de mapa por tema.
- Recursos multiusuário/cooperativos.
- Expansões de conteúdo pagas (novas tabelas, oráculos adicionais) — ver Seção 6.
- Geração de grid sob demanda no cliente (hoje a geração roda no backend Python/`drawsvg`; portar o algoritmo para o cliente é um ponto de extensão, não uma exigência do MVP).

### Divergências identificadas entre o prompt e o `requirements.md` atual

Ver lista consolidada ao final desta resposta (fora do arquivo), para que o `requirements.md` possa ser atualizado em uma etapa seguinte. Este design segue o prompt nos pontos de conflito.

## 2. Arquitetura Técnica {#architecture}

## Architecture

Esta seção corresponde à "Arquitetura Técnica" exigida na estrutura do prompt do usuário.

### Escolha de stack e justificativa

| Camada | Escolha | Justificativa | Alternativa descartada |
|---|---|---|---|
| Backend framework | Django + Django Ninja | Reaproveita autenticação, ORM e admin do Django; Ninja dá API tipada com Pydantic e documentação OpenAPI automática, sem a cerimônia do DRF para este escopo. | Django REST Framework: mais boilerplate para o mesmo resultado; FastAPI isolado: perderia o admin e o ORM maduro do Django. |
| Validação de API | Pydantic (via Django Ninja schemas) | Tipagem estática dos contratos de entrada/saída, reaproveitada nos testes de propriedade do backend (Hypothesis gera instâncias válidas dos schemas). | Serializers manuais: mais código, menos garantias. |
| Frontend framework | Vue 3 (Composition API) | Reatividade local forte para ficha/dados/oráculo, curva de adoção baixa, bom suporte a PWA. | React: trocado porque o prompt fixa Vue. |
| Estado do cliente | Pinia | Store oficial do Vue 3, tipada, com plugins para persistência em IndexedDB. | Vuex: descontinuado para Vue 3. |
| Build | Vite | Build rápido, saída estática, plugin PWA maduro (`vite-plugin-pwa`) igual ao usado no ecossistema Vue. | Nuxt: traria SSR, sem necessidade para um app local. |
| Componentes/UI | Tailwind CSS + componentes headless (Headless UI para Vue, ou Radix Vue) | Leve, compatível com Iconoir (ícones SVG simples, sem dependência de framework de componentes pesado), fácil de ajustar a 44 px de alvo de toque e a temas claro/escuro via CSS variables. | Vuetify/Quasar: completos, porém mais pesados que o orçamento de 5 MB do PWA permite confortavelmente. |
| Ícones | Iconoir (via `iconoir-vue` ou SVGs importados individualmente) | Biblioteca definida pelo prompt; ícones como componentes Vue individuais mantêm o bundle pequeno (import sob demanda). | — |
| Persistência local | IndexedDB (via Dexie.js, mesma API amigável usada no design anterior, agora rodando sob Vue/Pinia) | Transações, índices, suporta o volume de dados de uma campanha e a fila outbox. `localStorage` é síncrono e limitado. | `localStorage`: sem transação, cota baixa. |
| Cache de assets | Cache API + Service Worker (`vite-plugin-pwa`, modo `injectManifest`) | Pré-cache de app shell, tabelas JSON e imagens de grid geradas por `drawsvg`; zero requisição de imagem durante a partida offline. | Service Worker manual: mais risco de cache inconsistente. |
| Geração de imagens de grid | `drawsvg` (Python), executado no backend ou como script offline, servindo SVGs estáticos versionados | Já implementado (`image_test.py`, `map_generator.py`); gerar no cliente exigiria reimplementar o pipeline em JS sem ganho imediato. | Canvas no cliente: pior para pré-cache versionado e para reprodutibilidade por semente. |
| Aleatoriedade (cliente) | `crypto.getRandomValues` e PRNG `mulberry32` com semente de 32 bits | Cobre o uso normal e o uso com semente reprodutível. | `Math.random`: sem semente. |
| Sincronização | Outbox pattern: fila de operações em IndexedDB, enviada em lote ao reconectar, idempotente por `opId`, com endpoint Django Ninja dedicado | Padrão consolidado para offline-first com reconciliação sem perda; evita que o cliente dependa de WebSocket ou polling constante. | CRDTs completos: poder de resolução de conflito maior, porém complexidade de implementação desproporcional ao escopo solo-player do MVP. |
| Testes (backend) | pytest, `pytest-django`, Hypothesis | Hypothesis é a biblioteca de PBT para Python, integrada ao pytest; testa a lógica de reconciliação da outbox e os schemas Ninja. | Escrever geradores à mão: proibido pelo fluxo de trabalho. |
| Testes (frontend) | Vitest, `fast-check`, Testing Library (Vue), Playwright | `fast-check` é a biblioteca de propriedades para TypeScript/JavaScript; Playwright cobre offline, instalação e reconexão. | — |

### Visão em camadas

```mermaid
flowchart TD
    UI[UI Layer: Vue screens and components] --> STORE[Pinia stores]
    STORE --> RULES[Rules Layer: pure functions]
    STORE --> REPO[Local Repositories]
    RULES --> DICE[DiceEngine]
    RULES --> TABLES[TableRegistry: JSON data]
    REPO --> IDB[(IndexedDB via Dexie)]
    STORE --> OUTBOX[OutboxService]
    OUTBOX --> IDB
    OUTBOX -.reconnect, online only.-> API[Django Ninja API]
    API --> ORM[Django ORM]
    ORM --> DB[(PostgreSQL)]
    API --> ADMIN[Django Admin]
    UI --> SW[ServiceWorker: Workbox precache]
    SW --> CACHE[(Cache API: shell, tables JSON, grid SVGs)]
    BACKEND_TOOLS[backend/: map_generator.py, drawsvg exporters] --> GRIDFILES[Versioned grid SVG files]
    GRIDFILES --> CACHE
    BACKEND_TOOLS --> TABLEFILES[Versioned table JSON files]
    TABLEFILES --> TABLES
```

Regras de dependência:

1. A camada de regras (`rules/`) não importa Vue, Pinia, Dexie nem `window`. Recebe `DiceEngine` e `TableRegistry` como parâmetros.
2. As stores Pinia orquestram: chamam regras, leem/gravam no `LocalStore` (IndexedDB) e enfileiram operações no `OutboxQueue` quando a ação precisa ser sincronizada.
3. A UI só chama stores Pinia (nunca o IndexedDB ou a API diretamente).
4. O `OutboxService` só fala com `RemoteApi` quando o navegador reporta conexão; sem conexão, a fila apenas acumula.
5. O backend Django Ninja é a única fonte de verdade para dados sincronizados entre dispositivos; o `LocalStore` é a fonte de verdade durante o jogo offline.

### Fluxo offline-first com sincronização

```mermaid
sequenceDiagram
    participant U as Player
    participant V as Vue App
    participant P as Pinia Store
    participant I as IndexedDB (LocalStore + Outbox)
    participant SW as ServiceWorker
    participant C as Cache API
    participant N as Network
    participant API as Django Ninja

    U->>V: First visit (online)
    V->>N: Request shell, tables JSON, grid SVGs
    N-->>V: Assets
    V->>SW: install event
    SW->>C: precache all assets (revisioned)

    U->>V: Play offline (roll dice, edit sheet, write note)
    V->>P: dispatch action
    P->>I: write to LocalStore
    P->>I: enqueue OutboxEntry {opId, entity, op, payload, createdAt}

    U->>V: Reconnects
    V->>P: detect online
    P->>I: read pending OutboxEntry list (ordered by createdAt)
    P->>API: POST /sync {entries}
    API->>API: for each entry, check ProcessedOperation by opId
    API-->>P: {applied: [...], alreadyProcessed: [...], conflicts: [...]}
    P->>I: mark entries as synced or resolve conflicts
    P->>U: prompt only if a version conflict needs a manual choice
```

Estratégias do Service Worker:

- **Pré-cache** (`precacheAndRoute`): HTML, JS, CSS, ícones, `manifest.webmanifest`, todos os JSON em `/data/tables/` e todos os SVGs de grid em `/data/grids/`. O manifesto de pré-cache usa hashes; uma versão nova baixa em segundo plano e fica em `waiting` até o jogador confirmar.
- **Navegação**: `NavigationRoute` com fallback para `index.html` do cache (SPA offline).
- **Falha de rede em asset opcional**: `CacheFirst` com substituto local; nenhum recurso crítico de jogo depende de rede.
- **Sincronização**: não passa pelo Service Worker; é orquestrada pela store Pinia (`OutboxService`), acionada por `window.ononline` e por uma verificação periódica leve quando o app está em foreground.
- **Pedido de armazenamento persistente**: `navigator.storage.persist()` na inicialização; negação não bloqueia o app.

### Estrutura de diretórios proposta

```text
backend/
  rpgtools/                 # Django project
    settings.py
    urls.py
  accounts/                 # Django app: auth, user, Subscription/Plan
  campaigns/                # Django app: Campaign, Character, SessionNote, Journal models
  sync/                     # Django app: Ninja router for /sync, ProcessedOperation model
  tables/                   # Django app: RandomTable source data, export_tables command
  grids/                    # Django app or management command wrapping map_generator.py + drawsvg
  map_generator.py          # existing, reused by grids/
  image_test.py             # existing, reused as reference for grid rendering
  adventure_names.py        # existing, reused by tables/ or a names app
  character_names_creator.py
  tests/
frontend/
  public/
    data/tables/            # versioned JSON tables exported by backend
    data/grids/              # versioned SVG grid images exported by backend
    icons/
  src/
    rules/                  # pure functions (no DOM, no Pinia, no Dexie)
      dice/
      oracle/
      tables/
      character/
      checks/
    data/                   # LocalStore (Dexie), repositories, outbox
    stores/                 # Pinia stores
    services/               # OutboxService, BackupService, api client
    ui/                      # Vue screens, components, theme
    sw/                      # custom service worker
  tests/
```

## 3. Modelo de Dados e Contratos de API

## Components and Interfaces

Os contratos de API (routers e schemas Django Ninja) e os serviços de aplicação do frontend (`OutboxService`, `BackupService`) que implementam o protocolo descrito na Seção 3.3 são os componentes de interface deste sistema; ver os schemas Pydantic/Ninja e as interfaces TypeScript abaixo.

## Data Models

### 3.1 Backend (Django models e schemas Django Ninja)

```python
# campaigns/models.py
class Campaign(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4)
    owner = models.ForeignKey("accounts.User", on_delete=models.CASCADE)
    name = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    version = models.PositiveIntegerField(
        default=1
    )  # optimistic versioning for conflict resolution


class Character(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4)
    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="characters"
    )
    name = models.CharField(max_length=120)
    armor_class = models.IntegerField()
    saving_throw = models.IntegerField()
    character_class = models.CharField(max_length=40)
    hp = models.IntegerField()
    weapon = models.CharField(max_length=80)
    physical = models.SmallIntegerField()
    mental = models.SmallIntegerField()
    ability = models.CharField(max_length=80)
    spells = models.JSONField(default=list, blank=True)
    version = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)


class SessionNote(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4)
    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="notes"
    )
    text = models.TextField()
    created_at = models.DateTimeField()  # client-assigned, append-only ordering


class JournalEntry(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4)
    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="journal"
    )
    entry_type = models.CharField(max_length=20)  # ORACLE, ROLL, EVENT, NPC, NOTE
    payload = models.JSONField()
    created_at = models.DateTimeField()  # client-assigned, append-only ordering


# sync/models.py
class ProcessedOperation(models.Model):
    """Idempotency ledger: one row per opId ever applied, scoped to the owning user."""

    op_id = models.UUIDField(primary_key=True)
    user = models.ForeignKey("accounts.User", on_delete=models.CASCADE)
    entity_type = models.CharField(max_length=40)
    entity_id = models.UUIDField()
    applied_at = models.DateTimeField(auto_now_add=True)
    result = models.CharField(max_length=20)  # APPLIED, CONFLICT, NOOP


# accounts/models.py
class Plan(models.TextChoices):
    FREE = "FREE"
    SUPPORTER = "SUPPORTER"


class Subscription(models.Model):
    user = models.OneToOneField("accounts.User", on_delete=models.CASCADE)
    plan = models.CharField(max_length=20, choices=Plan.choices, default=Plan.FREE)
    expansion_pack_ids = models.JSONField(default=list, blank=True)
```

```python
# sync/schemas.py (Django Ninja / Pydantic)
from ninja import Schema
from uuid import UUID
from datetime import datetime
from typing import Literal, Any

OutboxOpType = Literal["UPSERT", "APPEND", "DELETE"]
EntityType = Literal["character", "campaign", "session_note", "journal_entry"]


class OutboxEntryIn(Schema):
    op_id: UUID
    entity_type: EntityType
    entity_id: UUID
    operation: OutboxOpType
    payload: dict[str, Any] | None = None
    base_version: int | None = None  # required for UPSERT on versioned entities
    client_created_at: datetime


class SyncRequest(Schema):
    campaign_id: UUID
    entries: list[OutboxEntryIn]


class SyncEntryResult(Schema):
    op_id: UUID
    status: Literal["APPLIED", "ALREADY_PROCESSED", "CONFLICT", "REJECTED"]
    server_version: int | None = None
    server_payload: dict[str, Any] | None = None
    reason: str | None = None


class SyncResponse(Schema):
    results: list[SyncEntryResult]
    server_time: datetime
```

```python
# sync/api.py (Django Ninja router)
from ninja import Router

router = Router()


@router.post("/sync", response=SyncResponse, auth=django_auth)
def sync_outbox(request, payload: SyncRequest) -> SyncResponse:
    """
    For each entry:
    1. If ProcessedOperation(op_id=entry.op_id) already exists -> status ALREADY_PROCESSED (idempotent no-op).
    2. Else, dispatch by entity_type:
       - Versioned entities (character, campaign): reject with CONFLICT if entry.base_version
         does not match the server's current version; otherwise apply and bump version.
       - Append-only entities (session_note, journal_entry): always APPLIED, insertion order by
         client_created_at, never overwritten or deduplicated beyond the op_id check.
    3. Record a ProcessedOperation row for every entry, regardless of outcome.
    """
```

Outros endpoints Ninja: `POST /auth/login`, `POST /auth/register`, `GET /campaigns`, `GET /campaigns/{id}` (pull inicial/completo para um novo dispositivo), `GET /tables/version`, `GET /subscription`.

### 3.2 Storage local (IndexedDB via Dexie)

```ts
export const LOCAL_SCHEMA_VERSION = 1;

export interface Campaign {
  id: string;            // uuid v4, shared with backend
  name: string;
  createdAt: string;
  updatedAt: string;
  version: number;       // mirrors server version for conflict detection
  activeCharacterId?: string;
}

export interface Character {
  id: string;
  campaignId: string;
  name: string;
  armorClass: number;
  savingThrow: number;
  characterClass: string;
  hp: number;
  weapon: string;
  physical: AttributeModifier;
  mental: AttributeModifier;
  ability: string;
  spells: string[];       // optional field, empty array when unused
  version: number;
  updatedAt: string;
}

export interface SessionNote {
  id: string;
  campaignId: string;
  text: string;
  createdAt: string;      // append-only, never edited server-side; local edits create a new entry
}

export interface JournalEntry {
  id: string;
  campaignId: string;
  type: "ORACLE" | "ROLL" | "EVENT" | "NPC";
  payload: unknown;
  createdAt: string;
}

export interface OutboxEntry {
  opId: string;            // uuid v4, generated client-side, the idempotency key
  entityType: "character" | "campaign" | "session_note" | "journal_entry";
  entityId: string;
  operation: "UPSERT" | "APPEND" | "DELETE";
  payload?: unknown;
  baseVersion?: number;     // snapshot of the version this write was based on
  clientCreatedAt: string;
  status: "PENDING" | "SYNCED" | "CONFLICT";
}

export interface LocalBackup {
  schemaVersion: number;
  exportedAt: string;
  campaign: Campaign;
  characters: Character[];
  sessionNotes: SessionNote[];
  journal: JournalEntry[];
}
```

```ts
db.version(1).stores({
  campaigns:    "id, updatedAt",
  characters:   "id, campaignId",
  sessionNotes: "id, campaignId, createdAt",
  journal:      "id, campaignId, [campaignId+createdAt]",
  outbox:       "opId, status, clientCreatedAt",
  grids:        "id",   // cached grid metadata, blobs live in Cache API
  meta:         "key",
});
```

### 3.3 Protocolo de sincronização (push e pull)

- **Push**: a cada ação do jogador que precisa sincronizar (editar ficha, criar/editar campanha, adicionar nota de sessão, registrar rolagem/oráculo no histórico), a store Pinia grava a mudança no `LocalStore` e, na mesma transação, cria um `OutboxEntry` com um `opId` novo (`crypto.randomUUID()`). Ao reconectar, o `OutboxService` envia todos os `OutboxEntry` com `status = "PENDING"`, em lote, ordenados por `clientCreatedAt`, para `POST /sync`.
- **Idempotência**: o servidor mantém `ProcessedOperation` por `opId`. Reenviar o mesmo lote (por exemplo, após uma falha de rede no meio do envio) nunca duplica nem perde efeito: entradas já processadas retornam `ALREADY_PROCESSED` e são apenas marcadas como `SYNCED` no cliente.
- **Resolução de conflito**:
  - **Entidades versionadas** (`character`, `campaign`): cada `UPSERT` leva um `baseVersion`. O servidor aplica apenas se `baseVersion` igual à versão atual; senão retorna `CONFLICT` com `serverVersion` e `serverPayload`. O cliente marca o `OutboxEntry` como `CONFLICT` e pede ao jogador para escolher entre manter a versão local (reenviando com `baseVersion` atualizado) ou aceitar a versão do servidor.
  - **Entidades append-only** (`session_note`, `journal_entry`): sempre `APPLIED` (ou `ALREADY_PROCESSED`); nunca sobrescrevem, apenas inserem. A ordenação final de exibição usa `createdAt` (cronológica), não a ordem de chegada ao servidor.
- **Pull**: ao abrir uma campanha em um dispositivo novo, ou a pedido do jogador, `GET /campaigns/{id}` traz o estado completo do servidor, que substitui o `LocalStore` para aquela campanha (usado para o primeiro carregamento em um dispositivo adicional, não durante o jogo normal).

## 4. Fluxos Principais Mobile-First

### 4.1 Experiência "Zero Papel"

A navegação inferior fixa tem quatro destinos, acessíveis com o polegar em qualquer ponto do fluxo de jogo:

1. **Ficha** — campos obrigatórios (`name`, `armorClass`, `savingThrow`, `characterClass`, `hp`, `weapon`, `physical`, `mental`, `ability`) e o campo opcional `spells`. Edição salva no `LocalStore` em até 1 segundo e enfileira um `OutboxEntry` versionado.
2. **Dados d6 / Oráculo** — rolagens rápidas (1d6 a 3d6, D66, vantagem/desvantagem) e consulta ao Oráculo, com histórico automático gravado como `JournalEntry` append-only.
3. **Mapa / Grid** — exibição do grid/terreno a partir de SVGs pré-cacheados, com pan/zoom por gestos de toque, sem requisição de imagem durante a sessão.
4. **Anotações da Sessão** — bloco de texto livre por cena/sessão, com salvamento instantâneo (debounce curto) no `LocalStore` como `SessionNote`, eliminando a necessidade de papel para registrar pistas, NPCs, locais e eventos.

### 4.2 Sessão offline

O jogador abre o app sem conexão (após o primeiro carregamento online). Todas as quatro telas funcionam normalmente: a ficha é lida e editada do `LocalStore`; os dados usam o `DiceEngine` local; o Oráculo e as tabelas usam o `TableRegistry` dos JSON pré-cacheados; o grid usa os SVGs pré-cacheados; as anotações gravam no `LocalStore`. Toda escrita que precisa sincronizar gera um `OutboxEntry` com `status = "PENDING"`, sem nenhuma tentativa de rede.

### 4.3 Reconexão e sincronização

Ao detectar `window.ononline` (ou uma nova tentativa manual do jogador), o `OutboxService`:

1. Lê todas as entradas `PENDING` do `outbox`, ordenadas por `clientCreatedAt`.
2. Envia em um único `POST /sync` (com paginação em lotes se a fila for grande).
3. Para cada resultado: `APPLIED`/`ALREADY_PROCESSED` marca a entrada como `SYNCED`; `CONFLICT` marca como `CONFLICT` e aciona um prompt de resolução (manter local ou aceitar servidor) exibido na tela correspondente; `REJECTED` (erro de validação) registra no log de diagnóstico local e mantém a entrada para revisão manual.
4. Entradas `SYNCED` antigas podem ser compactadas/removidas da fila local periodicamente, mantendo apenas o necessário para diagnóstico recente.

## 5. Diretrizes de UI/UX, Iconoir e Cache de Imagens

- **Grade de toque**: todo alvo interativo com no mínimo 44×44 px CSS; ações de rolagem na metade inferior da tela em viewports até 480 px.
- **Temas**: claro e escuro via CSS variables e `prefers-color-scheme`, com contraste mínimo 4,5:1 (WCAG 2.1 AA).
- **Ícones**: Iconoir, importado por componente (tree-shaking), mapeado por nome semântico (`dice`, `book`, `map`, `note`) para facilitar troca futura sem tocar nas telas.
- **Redução de animação**: `prefers-reduced-motion` e opção explícita do app desligam a animação de rolagem de dados.
- **Pipeline de imagens de grid** (drawsvg → Cache API):
  1. O backend gera os SVGs de grid com `drawsvg` (reaproveitando `map_generator.py` para o terreno e `image_test.py` como referência de renderização), versionados por hash de conteúdo, publicados em `/data/grids/`.
  2. O Service Worker pré-cacheia todos os SVGs atuais no `install` event, da mesma forma que pré-cacheia as tabelas JSON.
  3. Durante o jogo, o componente de Mapa/Grid busca o SVG pelo id do hex/área; a resposta vem sempre do Cache API (`CacheFirst`), sem requisição de rede, mesmo online.
  4. Quando o backend publica novos grids (nova região, novo bioma), o manifesto de pré-cache muda de hash e o fluxo de atualização padrão do Service Worker (download em segundo plano + confirmação do jogador) os traz para o cache local.
  5. Esse pipeline garante "zero requisição de imagem durante o jogo offline": toda imagem que pode ser necessária na sessão já foi baixada antes de o jogador perder conexão.

## 6. Estratégia de Monetização e Métricas de Sucesso

### Modelo de monetização

- **Freemium**: o MVP completo (ficha, dados, Oráculo, tabelas base, grid padrão, anotações de sessão, sincronização de uma conta) é gratuito e funciona 100% offline, sem limite de tempo.
- **Pacotes de expansão** (compra única, não assinatura): tabelas e oráculos adicionais (por exemplo, novos temas de Palavras Aleatórias, novos biomas de grid, conteúdo de campanhas futuras de Wyrdlands), representados por `Subscription.expansion_pack_ids`. O cliente verifica localmente se um pacote está desbloqueado antes de carregar as tabelas correspondentes; o acesso é concedido no backend e sincronizado via `GET /subscription`.
- **Supporter Pack** (assinatura ou compra única "apoie o projeto"): sem bloquear nenhuma regra de jogo, oferece benefícios cosméticos e de conveniência — temas visuais extras, aumento do limite de campanhas sincronizadas simultaneamente, prioridade em pedidos de novas tabelas. Modelado como `Plan.SUPPORTER` em `Subscription`.
- **Princípio de não bloqueio de regra**: nenhuma mecânica central de Classic Roll/Oráculo fica atrás de pagamento; o que é vendido é conteúdo adicional (tabelas, biomas) e conveniência, nunca a capacidade de jogar.

### Métricas de sucesso

| Métrica | Como medir |
|---|---|
| Retenção de sessão offline | % de sessões iniciadas sem conexão que completam ao menos uma rolagem e uma anotação |
| Taxa de sincronização sem conflito | % de lotes `POST /sync` cujo resultado não contém nenhum `CONFLICT` |
| Tempo até a primeira rolagem | Tempo entre abrir o app e a primeira `Roll`, medido localmente, sem telemetria de servidor além de agregados anônimos opcionais |
| Conversão para Supporter Pack | % de usuários ativos de 30 dias que adquirem o Supporter Pack ou um pacote de expansão |
| Tamanho do pré-cache | Bytes do manifesto de pré-cache (shell + tabelas + grids base), com orçamento abaixo de 5 MB sem grids de expansão |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

A maioria das regras de Classic Roll e do Oráculo VrzzN, e agora o protocolo de reconciliação da fila de sincronização, são funções puras com domínio de entrada grande (combinações de dados, modificadores, e lotes de operações da outbox). Isso favorece teste de propriedade. Requisitos de UI, performance, infraestrutura de PWA, pipeline de imagens e monetização ficam fora desta seção e aparecem na Testing Strategy como testes de exemplo, integração, snapshot ou acessibilidade.

### Property 1: Dados individuais sempre uniformes em [1, 6]

Para toda rolagem de 1d6, 2d6, 3d6 ou nd6 produzida pelo `DiceEngine`, cada dado individual em `dice` é um inteiro entre 1 e 6.

**Validates: Requirements 3.1**

### Property 2: D66 é sempre decomponível em dezena e unidade válidas

Para todo resultado de `d66()`, existe um par de dados (tens, units), cada um em [1, 6], tal que `total === tens * 10 + units`, e portanto `total` está sempre entre 11 e 66.

**Validates: Requirements 3.2**

### Property 3: O total registrado é sempre a soma dos dados mantidos mais o modificador

Para toda `Roll` produzida pelo `DiceEngine` com qualquer modificador, `total === sum(keptDice) + modifier`, e o campo `timestamp` está sempre presente e é uma data ISO 8601 válida.

**Validates: Requirements 3.4**

### Property 4: Mesma semente produz a mesma sequência de rolagens

Para toda semente e toda sequência finita de chamadas ao `DiceEngine`, executar a sequência duas vezes a partir da mesma semente produz exatamente a mesma sequência de totais e dados individuais.

**Validates: Requirements 3.5**

### Property 5: O Oráculo responde e dispara Evento conforme a regra dos dados coincidentes

Para todo par de dados (r, e) com r e e em [1, 6], `decideOracle(r, e)` retorna `answer = "YES"` se e somente se `r >= 4`, e `eventTriggered = true` se e somente se `r === e`.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.8**

### Property 6: Funções de conversão de total em categoria respeitam exatamente as faixas da tabela de regras

Para todo total de 2 a 12, a função de modificador de atributo e a função de Classe de Armadura retornam exatamente o valor da faixa correspondente definida em Classic Roll, e todo total nesse intervalo cai em exatamente uma faixa.

**Validates: Requirements 6.2, 6.6**

### Property 7: PV iniciais nunca ficam abaixo de 1

Para todo resultado de 1d6 e todo modificador de Físico, a função de PV inicial retorna `max(1, d6 + physical)`.

**Validates: Requirements 6.4**

### Property 8: Um Teste é bem-sucedido se e somente se o total alcança a Dificuldade

Para todo resultado de 2d6, todo modificador de atributo, todo modificador extra e toda Dificuldade (fixa ou aleatória), `resolveCheck` retorna sucesso se e somente se `roll.total >= difficulty`.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4**

### Property 9: Uma Salvaguarda é bem-sucedida se e somente se o total alcança o valor de SV

Para todo resultado de 2d6 e todo valor de `savingThrow` do Personagem, `resolveSavingThrow` retorna sucesso se e somente se `roll.total >= savingThrow`.

**Validates: Requirements 8.5**

### Property 10: A ficha salva localmente é recuperável de forma equivalente

Para todo `Character` válido com os campos obrigatórios preenchidos (e `spells` presente ou ausente), salvar no `LocalStore` e em seguida buscar pelo `id` devolve um personagem com os mesmos campos de valor.

**Validates: Requirements 6.11** (ficha simplificada conforme o prompt; divergência de campos, ver divergências.)

### Property 11: Anotações da Sessão e entradas do histórico persistidas são recuperáveis sem perda

Para toda `SessionNote` ou `JournalEntry` salva (com qualquer texto ou payload), ler a entrada pelo seu `id` devolve um registro cujo conteúdo é idêntico ao gravado.

**Validates: Requirements 4.6, 4.7, 14.2, 14.3** (adaptado para Anotações da Sessão e histórico, conforme o prompt.)

### Property 12: Reenviar o mesmo lote de operações da outbox nunca duplica nem perde efeito (idempotência por `opId`)

Para toda lista finita de `OutboxEntry` e todo número de vezes que o mesmo lote (com os mesmos `opId`) é enviado a `POST /sync`, o estado final das entidades no backend é o mesmo que o obtido enviando o lote uma única vez, e cada `opId` aparece no máximo uma vez com `result = APPLIED` em `ProcessedOperation`; reenvios subsequentes do mesmo `opId` retornam `ALREADY_PROCESSED` sem efeito adicional.

**Validates: Requirements 18.1** (requisito novo de sincronização por idempotência; numerado provisoriamente como Requirement 18, ainda não presente no requirements.md — ver divergências. Substitui a antiga Property 33 do design anterior.)

### Property 13: A reconciliação de entidades versionadas nunca perde uma escrita silenciosamente

Para toda sequência de `UPSERT` concorrentes sobre a mesma entidade versionada (`character` ou `campaign`) com `baseVersion` divergentes, o servidor aplica no máximo uma escrita por versão (incrementando a versão a cada aplicação) e retorna `CONFLICT` com a versão e o payload atuais do servidor para toda escrita rejeitada; nenhuma escrita rejeitada é descartada sem que o cliente a reveja (ela permanece como `OutboxEntry` em estado `CONFLICT`, nunca é apagada da fila automaticamente).

**Validates: Requirements 18.2** (requisito novo de sincronização por versionamento; numerado provisoriamente como Requirement 18, ainda não presente no requirements.md — ver divergências.)

### Property 14: A reconciliação de entidades append-only nunca perde eventos e preserva ordenação cronológica na leitura

Para toda combinação de `SessionNote`/`JournalEntry` criadas localmente em um ou mais dispositivos e sincronizadas em qualquer ordem de chegada ao servidor, o conjunto final de entradas no servidor contém todas as entradas enviadas (nenhuma é sobrescrita ou removida por causa de outra), e listar as entradas por `campaignId` as ordena de forma não decrescente por `createdAt`, independentemente da ordem de chegada ao servidor.

**Validates: Requirements 18.3, 14.4** (18.3 é sincronização append-only, numerada provisoriamente como Requirement 18, ainda não presente no requirements.md — ver divergências.)

### Property 15: O Backup_Local exportado e reimportado produz uma Campanha equivalente

Para toda Campanha válida com qualquer conjunto de personagens, notas e histórico vinculados, exportar um `LocalBackup` e em seguida importá-lo produz uma Campanha e um conjunto de entidades equivalentes aos originais em todos os campos de valor.

**Validates: Requirements 15.2, 15.3, 15.4, 15.5**

### Reflexão sobre redundância de propriedades

- As propriedades de `DiceEngine` (uniformidade, D66, total, semente), Oráculo, conversões de atributo/CA, PV inicial, Testes/Salvaguarda e backup local do design anterior foram mantidas sem alteração de lógica de domínio (a mudança é de stack, não de regra), apenas renumeradas para refletir a remoção das propriedades específicas de UI/estrutura de dados que não se aplicam mais (vantagem/desvantagem detalhada, entrada manual, estado de vida por nível, Reação, Moral, Surpresa e Diário com filtro por tipo ficam fora do MVP simplificado do prompt, que não lista esses campos na ficha nem nos fluxos principais; permanecem como pontos de extensão Pós-MVP, reaproveitando os mesmos padrões de propriedade quando as regras completas de combate/exploração forem implementadas).
- A antiga **Property 33** ("nenhuma chamada de rede com sync desativado") foi removida porque o novo escopo inclui backend e sincronização desde o MVP; o requisito relevante passa a ser sobre **não perda e não duplicação durante a sincronização**, formalizado nas novas **Properties 12, 13 e 14**.
- A propriedade de round-trip do antigo "Diário" (Property 9 do design anterior) foi generalizada na **Property 11** para cobrir também as novas Anotações da Sessão, já que ambas são o mesmo padrão estrutural (salvar e reler sem perda), agora incluindo o aspecto de sincronização coberto separadamente pelas Properties 13 e 14.
- A propriedade de particionamento total da ficha (modificador de atributo e CA) permanece única (**Property 6**), pois testa duas funções de conversão com a mesma garantia estrutural, mas domínios de saída distintos.

## Error Handling

Princípios gerais:

- **Erros de regra de domínio nunca lançam exceção.** Funções da camada `rules/` (cliente) e os validadores de schema (backend) retornam valores de erro explícitos (`Result<T, E>` no cliente, `HttpError`/`ValidationError` do Django Ninja no backend).
- **Erros de infraestrutura (IndexedDB, Service Worker, rede, banco de dados) são capturados na borda** (repositórios, `OutboxService`, views Ninja) e convertidos em um tipo de erro de aplicação antes de chegar à UI ou ao cliente da API.
- **Toda falha capturada no cliente é registrada no log de diagnóstico local** (store `diagnostics` no IndexedDB), nunca enviada a um servidor fora do que o jogador sincroniza explicitamente.
- **A UI nunca mostra uma `Error` ou stack trace ao jogador.** Cada código de erro mapeia para uma mensagem em português, acionável quando possível.

### Catálogo de erros e tratamento

| Origem | Erro | Causa | Tratamento |
|---|---|---|---|
| `DiceEngine` | `OUT_OF_RANGE` | Entrada manual de dado fora de 1-6 | UI rejeita o campo e mostra o intervalo válido; nenhuma rolagem é registrada. |
| `TableRegistry` | `NO_ENTRY_FOR_VALUE` | Tabela com lacuna (erro de dados ou importação) | Log de diagnóstico local; UI mostra mensagem descritiva. |
| Ficha (`Character`) | `NAME_REQUIRED` / campo obrigatório ausente | Jogador tenta salvar a ficha sem um campo obrigatório | Ficha permanece em edição; campo é destacado. |
| `BackupService` | `INVALID_JSON` / `UNKNOWN_SCHEMA_VERSION` / `INVALID_STRUCTURE` | Arquivo de backup malformado ou de versão desconhecida | Importação abortada; `LocalStore` não é tocado; mensagem descritiva. |
| `OutboxService` | Falha de envio ao `RemoteApi` | Rede instável ou backend indisponível | Entrada permanece `PENDING` na fila; novo envio com espera exponencial; jogo continua offline normalmente. |
| `OutboxService` | `CONFLICT` em entidade versionada | `baseVersion` divergente da versão atual do servidor | Entrada marcada `CONFLICT`; UI pede ao jogador para manter local ou aceitar servidor; nenhuma versão é descartada sem escolha. |
| Django Ninja (`sync/api.py`) | Erro de validação de schema Pydantic | Payload malformado enviado por um cliente desatualizado | HTTP 422 com detalhe do campo; o `opId` não é marcado como processado, permitindo correção e reenvio. |
| `LocalStore` (Dexie) | `QuotaExceededError` | Cota do navegador atingida | Serviço de aplicação captura, mantém os dados já gravados, oferece exportar `LocalBackup` imediatamente. |
| `ServiceWorker` | Falha de rede ao buscar um recurso não pré-cacheado | Recurso opcional sem conexão | Workbox usa `CacheFirst` com fallback silencioso; recursos críticos (shell, tabelas, grids base) são sempre pré-cacheados. |
| Qualquer camada (cliente) | Exceção não tratada (bug) | Erro de programação | Error boundary do Vue (`onErrorCaptured`/`app.config.errorHandler`) captura, grava no log de diagnóstico, mostra tela de recuperação que preserva acesso a Anotações e Backup. |

## Testing Strategy

### Abordagem dual

- **Testes de propriedade** cobrem a lógica pura de domínio em ambos os lados da stack:
  - **Frontend** (`fast-check`, mínimo 100 execuções por propriedade, Vitest): `DiceEngine`, `Oracle`, conversões de atributo/CA, `Check`/`SavingThrow`, round-trip de ficha/anotações/histórico no `LocalStore` (com `fake-indexeddb`), round-trip de `LocalBackup`.
  - **Backend** (Hypothesis, mínimo 100 execuções por propriedade, pytest + `pytest-django`): idempotência do endpoint `/sync` por `opId` (Property 12), resolução de conflito por versionamento (Property 13) e reconciliação append-only (Property 14), usando o ORM de testes do Django (banco de teste real, não mock) para exercitar `ProcessedOperation` de ponta a ponta.
- **Testes de exemplo e de unidade** cobrem casos concretos e pontos de integração: os campos obrigatórios da ficha simplificada, o fluxo de criação de campanha, o endpoint de login/registro, o gate de feature por `Plan` (exemplo: usuário `FREE` não enxerga tabelas de um `expansion_pack_id` não adquirido).
- **Testes de integração** (Vitest com Dexie em `fake-indexeddb` para o cliente; `pytest-django` com banco de teste para o backend; Playwright no navegador real) cobrem o `ServiceWorker` (pré-cache, atualização com confirmação, fallback offline, grids servidos sem rede), o fluxo completo de reconexão e sincronização ponta a ponta (cliente real contra uma instância de teste do Django Ninja), e a instalação como PWA.
- **Testes de snapshot e acessibilidade** (`@testing-library/vue` + `axe-core`, Playwright) cobrem layout responsivo, tamanho de alvos de toque, contraste de tema claro/escuro e `prefers-reduced-motion`.
- **Teste de orçamento de build** no CI soma os bytes do manifesto de pré-cache (shell + tabelas + grids base) e falha se o total passar de 5 MB.

### Configuração dos testes de propriedade

- **Frontend**: biblioteca `fast-check`. Cada teste roda no mínimo 100 iterações (`fc.assert(fc.property(...), { numRuns: 100 })`, ou mais quando o espaço de entrada é pequeno e vale a pena esgotar, como os 36 pares do Oráculo). Cada teste é identificado por um comentário `Feature: solo-rpg-offline-app, Property N: <enunciado>`.
- **Backend**: biblioteca Hypothesis. Cada teste roda no mínimo 100 exemplos (`@given(...)` com `settings(max_examples=100)`). Cada teste é identificado por um comentário equivalente no docstring ou comentário acima do teste.
- Determinismo: testes de propriedade do `DiceEngine` usam `createSeededSource` com a semente gerada pelo próprio `fast-check`, nunca `Math.random` nem `crypto.getRandomValues`.
- Testes de round-trip de `LocalStore` usam `fake-indexeddb` para rodar em Node sem navegador. Testes de sincronização no backend usam o banco de teste padrão do Django (transações revertidas entre testes).

### Exemplo de teste de propriedade (frontend, Property 5)

```ts
import fc from "fast-check";
import { decideOracle } from "../src/rules/oracle";

describe("Oracle", () => {
  it(
    // Feature: solo-rpg-offline-app, Property 5: the Oracle answers YES iff
    // the answer dice is 4-6, and triggers an Event iff the dice match.
    "answers YES iff the answer dice is >= 4, and triggers an Event iff the dice match",
    () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 6 }),
          fc.integer({ min: 1, max: 6 }),
          (r, e) => {
            const result = decideOracle(r as Dice, e as Dice);
            expect(result.answer === "YES").toBe(r >= 4);
            expect(result.eventTriggered).toBe(r === e);
          }
        ),
        { numRuns: 100 }
      );
    }
  );
});
```

### Exemplo de teste de propriedade (backend, Property 12)

```python
from hypothesis import given, settings, strategies as st


# Feature: solo-rpg-offline-app, Property 12: resending the same outbox batch
# never duplicates nor loses effect (idempotency by op_id).
@settings(max_examples=100)
@given(
    entries=outbox_entry_batches(), resend_count=st.integers(min_value=1, max_value=5)
)
def test_sync_is_idempotent_under_resend(db, api_client, entries, resend_count):
    first_response = post_sync(api_client, entries)
    for _ in range(resend_count):
        repeated_response = post_sync(api_client, entries)
        assert (
            repeated_response.applied_entity_state()
            == first_response.applied_entity_state()
        )
    assert ProcessedOperation.objects.filter(
        op_id__in=[e.op_id for e in entries], result="APPLIED"
    ).count() == len({e.op_id for e in entries})
```

### Mapeamento de requisitos/prompt para tipo de teste

| Área | Tipo de teste principal |
|---|---|
| PWA, offline, cache de shell/tabelas/grids | Integração (Playwright), build, acessibilidade |
| UI mobile-first, navegação inferior, Iconoir, temas | Snapshot, acessibilidade |
| `DiceEngine` | Propriedade frontend (Properties 1-4) |
| Oráculo | Propriedade frontend (Property 5) |
| Ficha (conversões, PV inicial, persistência) | Propriedade frontend (Properties 6, 7, 10) |
| Testes e Salvaguarda | Propriedade frontend (Properties 8, 9) |
| Anotações da Sessão e histórico | Propriedade frontend (Property 11) |
| Sincronização (idempotência, versionamento, append-only) | Propriedade backend (Properties 12, 13, 14) + integração ponta a ponta |
| Backup local | Propriedade frontend (Property 15) |
| Autenticação, gate de feature por plano | Exemplo/integração (backend) |
| Monetização (desbloqueio de pacotes) | Exemplo (backend, gate por `Subscription`) |
| Pipeline `drawsvg` → Cache API | Integração/smoke (não PBT) |
