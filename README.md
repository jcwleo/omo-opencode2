# omo-opencode2

omo(Senpi 세트)의 스킬, 프롬프트, 서브에이전트, 모델별 메인 프롬프트를 OpenCode 2 플러그인으로 옮긴 프로젝트입니다.
OpenCode 2 서버 플러그인(`@opencode/plugin`)만 다루며, V1(`@opencode-ai/plugin`) 호환 코드는 두지 않습니다.

- 대상 OpenCode: 2.1.4 이상 (`@opencode/plugin`은 2.1.4로 고정, e2e는 OpenCode 2.2.0 서버에서 확인)
- 출처: omo(oh-my-openagent, Senpi)의 스킬·에이전트·카테고리·프롬프트 프리셋(MIT)·MCP 실행 파일·메모리 코드를 한 번 가져와 옮겼습니다. 이후로는 upstream을 따라가지 않고 이 저장소에서 직접 관리합니다. 가져온 파일과 고치는 곳은 아래 "관리"에 있습니다.

## 하는 일

| 기능 | 구현 | OpenCode 2 API |
|---|---|---|
| 스킬 19개 등록 (GPT-6.2용 ultrawork 변형은 내부 전용) | `src/skills/` | `ctx.skill.transform`. `skills/browser/`는 내장 `browser`와 구분해 `omo-browser` 및 `/omo-browser`로 등록 |
| `/<스킬>` 커맨드 19개 | `src/commands/` | `ctx.command.transform` → 스킬을 붙여 `ctx.session.prompt` |
| `/persistent` 지속 작업 모드 | `src/hooks/persistent*.ts`, `src/prompts/persistent.ts` | 켠 세션에서만 작업 추적, 시간 조회·대기, 비동기 메시지·질문 제공. 기존 모델·추론 강도·권한은 그대로 유지 |
| `ulw`/`ultrawork` 실행·해제 | `src/prompts/` | `ulw로 고쳐줘`는 최초 실행 시 전문, 재호출 시 알림. `ulw 쓰지 마`, `ulw 모드 해제해줘`는 활성 상태를 해제. 해제·압축 후 다시 호출하면 전문을 첨부. `ulw 사용해도 돼?` 같은 질문은 상태를 바꾸지 않음 |
| GPT-6.2 전용 ultrawork 본문 | `src/prompts/` | 스킬 첨부 메시지와 직접 `skill` 호출 결과에서 요청 모델별 본문 선택. 사용자의 인용문, 어시스턴트 응답, 파일 읽기 결과는 보존 |
| `ulw-plan`·`ulw-research` 언급 → 스킬 포인터 | `src/prompts/` | 그 턴의 사용자 메시지에 포인터를 붙이고, 이후 모든 요청의 `session.hook("context")`에서 같은 메시지(ID 기준)에 다시 붙임. ultrawork 한 줄 알림도 같음 |
| 모델별 기본 프롬프트 | `src/prompts/main-prompt.ts`, `src/prompts/presets.ts` | 자체 system이 없는 에이전트의 첫 system 부분만 그 요청의 모델·역할·실제 툴 목록(`event.tools`)에 맞게 교체. GPT 계열은 `Codex`, Claude 계열은 `Claude Code`, 나머지는 `omo` |
| 기본 에이전트 `sisyphus` | `src/agents/` | build의 설정(권한·설명·모델)을 복사한 primary 에이전트 `sisyphus`를 `editor.update`로 만들고 `editor.default`로 기본 지정. build는 지우지 않고 숨김(기존 build 세션 유지). 프롬프트는 build와 같은 모델별 메인 프롬프트. 사용자가 `default_agent`를 정하면 그 값이 우선 |
| Exa 우선 웹 검색·페이지 읽기 지침 | `src/prompts/web-research.ts` | 웹 도구가 있는 요청에만 추가 (`mainPrompt: false`여도 적용). 사용 가능한 Exa 도구를 우선하고 미설정·미인증·실패 시 기존 허용 도구 사용 |
| 서브에이전트 15개 (`omo/*`), 기본 `general`·`explore` 제거 | `agents/omo/*.md`, `src/agents/` | md의 description·permissions·본문을 읽어 `ctx.agent.transform`의 `editor.update(<새 id>)`로 등록 (문서에 `add`가 없어 update가 새 에이전트를 만드는 동작을 씀, e2e가 확인). 사용자의 `agents.<id>` 설정은 그 뒤에 적용되어 우선함 |
| 에이전트별 모델 선택 | `src/agents/` | 플러그인 옵션 `models`, 없으면 기본 폴백 체인을 `ctx.model.list()`와 맞춰 `ctx.agent.transform`으로 지정 (`omo.json[c]`의 모델 설정은 읽지 않음) |
| 내장 MCP: context7, grep_app, ast_grep (Code Mode), lsp (`lsp_*` 일반 툴) | `src/mcp/` | `ctx.mcp.transform` (같은 이름을 사용자가 설정했으면 건드리지 않음) |
| 주석 검사 (write/edit/patch 뒤) | `src/hooks/comment-checker.ts` | 기존 검사기를 사용해 같은 사용자 턴의 중복 지적을 줄임. 변경 전 내용이 없는 첫 전체 쓰기에서는 기존 주석도 표시될 수 있음 |
| LSP 편집 후 진단 | `src/hooks/lsp-diagnostics.ts` | 새 파일 오류·이전 관측과 일치하는 오류·기준 미확인 오류와 설치 안내·진단 실패를 구분. 기존 파일의 첫 진단만으로 이번 편집이 원인이라고 단정하지 않음 |
| ulw-execute 이어가기 | `src/hooks/ulw-execute-continuation.ts` | 새 계획 등록 또는 명시적인 실행·재개 요청 뒤 이 세션(`opencode2:<id>`)의 활성 계획을 이어감. 이름을 지정하면 활성 작업과 유일하게 일치할 때만 이어감. 상태 질문·중지·다른 요청으로 기존 계획을 자동 재개하지 않음. 계획 경로·다음 작업·집계가 같으면 반복하지 않고 연속 8회로 제한. `[~]`는 차단이며 `paused`는 자동 재개하지 않음 |
| omo 메모리 (Senpi와 같은 저장소) | `src/memory/` | 신원은 omo 규칙 그대로(`~/.omo/memory/agents/<id>/repo`, `OMO_MEMORY_HOME`, omo.json의 `memory.agent`/`auto_identity`). 세션 첫 턴의 HEAD로 고정한 `<memory>` 블록을 `session.hook("context")`에서 system에 추가하고 압축 뒤에만 다시 고정. `memory` 툴(7개 명령)은 `ctx.tool.transform`으로 등록하고 쓰기 잠금·git 커밋·`Omo-Session: opencode2:<id>` 트레일러·동의 확인을 Senpi와 같게 처리. 고정 뒤 바뀐 파일과 저장 넛지(`memory.nudge`, 기본 10턴)는 그 턴의 사용자 메시지 뒤에 `<memory_notice>`로 붙이고 이후 요청에서도 그 메시지에 남김. 저장소 `skills/`는 스킬로 등록 |
| 백그라운드 메모리 정리: reflection·dream (기본 켜짐) | `src/memory/curation.ts`, `src/memory/personas/` | 숨긴 primary 에이전트 `omo-memory-reflection`·`omo-memory-dream`을 `editor.update`로 만들고, `ctx.session.create({ parentID, agent, model })`로 그 세션 아래 자식 세션을 띄워 `ctx.session.prompt`·`wait`로 돌림. reflection은 최상위 세션이 지난 reflection 뒤 `memory.reflection.trigger.step_count`(기본 25) 요청을 넘기고 실행을 마쳤을 때, 그리고 압축 직전(`on_compaction`)에 대화 요약본을 받음. dream은 마지막 실행이 끝나고 `memory.dream.idle_minutes`(기본 30) 동안 새 실행이 없고, 지난 dream에서 `min_hours_between`(기본 24) 시간이 지났고, 그 뒤 메모리 HEAD가 바뀌었을 때 파일 목록·system 토큰 추정·커밋 목록을 받음. 모델은 `omo/<memory.reflection.category>`(기본 quick)의 모델, 없으면 부모 세션 모델 |
| 카테고리 프롬프트 | `src/agents/` | `omo/<카테고리>` 요청에만 `session.hook("context")`로 `<Category_Context>` 추가(agy는 Antigravity system prompt에 덧붙임). 역할별 목표와 검증 기준을 주고, quick에는 구체적인 실행 단계와 중단 조건을 제공 |

턴마다 붙이는 문구(포인터, ultrawork 알림, `<memory_notice>`)는 그 턴을 연 사용자 메시지에 붙이고, 이후에도 같은 자리에 다시 붙여 프롬프트 캐시를 유지합니다. 툴을 쓰는 동안 OpenCode가 넣는 `Instructions from:` 메시지로 옮겨 가지 않습니다. ultrawork는 세션별로 메시지 ID와 호출·알림·해제 종류를 플러그인 저장소에 기록하므로 재시작해도 복원됩니다. 압축하면 해당 기록을 지웁니다. 일반 스킬 포인터와 메모리 알림 위치는 서버 메모리에만 남습니다.

reflection·dream 세션은 사용자가 보지 않는 동안 돌기 때문에 툴 경계에서 막는 장치를 둡니다. 프롬프트 지시만으로는 모델이 따르지 않을 수 있어서입니다.
- 권한은 `memory`와 메모리 저장소 안의 `read`(`external_directory` 포함)만 허용하고 나머지는 모두 막습니다.
- `memory` 툴은 이 세션들의 `delete`, `apply_patch`의 파일 삭제, 새 스킬 추가(`skills/<이름>/SKILL.md`가 아직 없는 이름), 스킬을 `skills/<이름>/` 밖으로 옮기기, `system/boundaries.md`·`system/agreements.md` 쓰기를 거부합니다. 정리는 이동이나 `ARCHIVE.md` 요약으로 합니다.
- `source: user` 기록은 확인해 줄 사용자 응답이 없으므로 기존 동의 규칙에 따라 agent 기록으로 남습니다.
- 실행은 메모리 신원마다 하나씩 차례로 돌고(대기 중인 것은 최신 하나만 남김), `memory.reflection.timeout_minutes`(기본 15)분이 지나면 interrupt합니다.
- 이 세션들의 커밋은 자식 세션 ID로 기록되므로, 부모 세션의 다음 턴 `<memory_notice>`에 "다른 곳에서 바뀐 파일"로 나타납니다.

비용은 메인 세션 25요청마다 quick 모델 호출 한 번과 하루 한 번 이하의 dream입니다. 플러그인 옵션 `"reflection": false`·`"dream": false`나 omo 설정의 `memory.reflection.enabled`·`memory.dream.enabled`로 끕니다(omo의 `memory.agents.<id>` 덮어쓰기도 따름). dream의 다음 실행 시각과 기준 HEAD는 `~/.omo/memory/agents/<id>/runtime/opencode2-dream.json`에 남습니다. 세션 중에 고친 메모리 스킬은 서버를 다시 띄워야 스킬 목록에 반영됩니다.

키워드 감지는 따옴표·코드·인용 안의 언급, 한국어와 영어의 사용 금지 표현, 경로나 식별자의 일부를 걸러냅니다. 위임된 하위 세션에서는 동작하지 않습니다. `ulw-research` 포인터는 조사 스킬만 안내하고 브라우저가 필요한지는 출처에 따라 판단합니다.

GPT-6.3 Astra(Fast 포함)와 Claude Opus 5.5는 `src/prompts/lightweight.ts`의 경량 프롬프트를 기본으로 씁니다. 메인은 복잡한 작업의 목표와 완료 조건, 의존성과 담당자를 정하고 진행 상황과 장애물을 짧게 알립니다. 같은 파일과 공유 상태는 한 명이 맡고, 공통 계약을 먼저 확정합니다. 위임한 내용을 중복 구현하지 않고 변경과 근거를 확인해 통합한 뒤 요청과 대조합니다.

별도 system이 없는 작업자는 대체 모델에서도 메인용 보고 양식 대신 경량 작업자 프리셋을 받습니다. `quick`의 구체적인 수행 단계 등 역할별 지침은 유지합니다. `lightweightPrompts: false`는 기존 기본 프리셋으로 되돌립니다. 별도 system을 쓰는 역할과 agy 경로를 포함한 `omo/*` 작업자에는 공통 범위 지침이 적용됩니다. 작업자는 맡은 범위의 근거와 미해결 사항을 반환하고, 독립 검토 요청과 통합 검증은 메인이 맡습니다. 이는 파일 잠금이 아닙니다. 에이전트별 도구 권한과 사용자의 설정은 별도로 적용됩니다.

기존 프리셋 조립, 모델 매칭, 카테고리 분기는 `src/prompts/model-variants.generated.js`에 있습니다. GPT-6.2 계열(Astra·Sol)은 senpi v2026.11.23의 `gpt-6.2` 2판을 옮긴 `gpt-6-2`, 나머지 GPT-6 계열의 기존 프리셋은 `gpt-6-astra`입니다. 맞는 프리셋이 없는 모델은 OpenCode 기본 프롬프트를 씁니다. ultrawork 본문 선택은 경량 프롬프트와 독립적이며 GPT-6.2는 `skills/ultrawork-gpt-6-2`, GPT-6.3 Astra와 Opus 5.5 등은 `skills/ultrawork`를 씁니다.

### Persistent 모드

기본은 꺼짐입니다. 상위 세션에서 `/persistent`를 먼저 실행하고, 다음 메시지로 작업과 종료 조건을 알려 주세요. 예: “빌드가 끝날 때까지 3분 간격으로 확인하고, 실패하면 원인을 조사해 줘.”

| 명령 | 동작 |
|---|---|
| `/persistent` | 현재 세션에서 켜기/끄기 |
| `/persistent on` | 만료 시각 없이 켜기 |
| `/persistent 30m` 또는 `/persistent 6h` | 명령 시점부터 지정한 분(`m`) 또는 시간(`h`) 동안만 켜기 |
| `/persistent status` | 만료 시각(UTC), 다음 작업, 답변 대기 중인 질문, 작업별 완료 조건·상태·근거, 최근 진행 이력 조회 |
| `/persistent off` | 대기와 이 모드의 질문을 취소하고 저장한 작업 상태를 지움. 실행 자체를 멈추려면 OpenCode의 중단 기능 사용 |

모델은 중간 질문에 답한 뒤 기존 요청으로 돌아가고, 완료 전에 더 검증하거나 개선할 점이 있는지 점검합니다. 요청이 바뀌면 최신 지시를 우선합니다. 아래 도구는 사용자가 입력하는 명령이 아니라 모델이 작업 중에 사용합니다.

- `persistent_time`: 현재 UTC 시각과 지정한 제한까지 남은 초를 조회합니다. 모델 요청에도 시각을 표시하며, 지난 알림에서 1분 이상 지났을 때 다음 요청에서 갱신합니다. 시간을 알리려고 별도로 모델을 호출하지 않습니다.
- `persistent_sleep`: 완료 알림이 없는 외부 작업을 한 번에 1초~12시간 기다립니다. 대기 전에 다음 확인 내용을 기록하고, 깨어나면 지웁니다. 즉시 전달한 추가 지시(`steer`)나 질문 답변은 대기를 깨우지만 상태 조회는 깨우지 않습니다.
- `persistent_message`: 턴을 끝내지 않고 중요한 중간 답변을 세션에 알림으로 보냅니다.
- `persistent_question`: 세션에 질문 폼을 하나 열고 답변과 무관한 작업을 계속합니다. 답변이 도착하면 해당 세션에 전달하며, 이미 작업을 마쳤다면 답변으로 새 턴이 시작됩니다. 권한 승인에는 사용하지 않습니다. 서버의 `session.form` 지원이 필요하며(2.5.1 확인), 비대화형 `opencode run`은 답할 수 없는 폼을 취소하므로 대화형 세션에서 사용하세요.
- `persistent_update`: 다음 작업과 최근 진행 요약 5개, 작업별 완료 조건과 상태를 저장합니다. 작업은 ID별로 갱신하며 목록에서 빠졌다고 삭제하지 않습니다. 최대 12개까지 유지하고 자리가 필요하면 이전 완료·취소 항목부터 제외합니다. 완료에는 검증 근거, 차단에는 사유가 필요합니다. 근거가 실제로 맞는지는 모델이 검증하며 플러그인은 빈 근거만 거부합니다.

모델에 제시하는 작업 기한은 24시간이고, 12시간이 지난 뒤 다음 모델 요청 때 갱신합니다. 사용자가 지정한 만료 시각은 연장하지 않습니다. 만료되면 대기가 끝나고 다음 모델 요청부터 일반 모드로 돌아갑니다. 실행 중인 셸이나 모델 요청을 강제로 종료하는 시간·비용 제한은 아닙니다.

세션별 설정과 작업 기록은 대화 압축·서버 재시작 이후 다음 요청에 복원합니다. 사용자 중단으로 멈춘 실행의 진행 중 항목은 보류로 바뀝니다. 대기 타이머와 질문 폼은 재시작 후 복원하지 않으며, 저장된 기록만으로 새 턴을 시작하지 않습니다. 기존 `ulw-execute`의 계획 이어가기와는 별개입니다. 플러그인 옵션 `"persistent": false`로 명령과 도구 등록을 모두 끌 수 있습니다.

### 스킬 사용 원칙

- 진행 상황은 메인 에이전트가 알립니다. 스킬은 해당 작업의 판단 기준과 필요한 도구·검증 방법을 제공하며, 참조 문서는 필요한 부분만 읽습니다. 스킬 호출 자체가 커밋·병합·설치나 사용자 계정 사용에 대한 승인은 아닙니다.
- `ulw-plan`은 계획을 만들고 `ulw-execute`는 선택한 계획을 실행합니다. 로컬 작업을 기본으로 하며 `--make-pr`은 PR 주소 전달에서 끝납니다. `--ship`은 필수 검증과 승인 뒤 병합까지 포함합니다.
- `frontend`와 `visual-qa`는 작은 수정(Light), 신규 화면·공유 레이아웃(Standard), 명시적 감사·정밀 재현(Full)에 맞춰 확인 범위를 선택합니다. 실제 렌더링을 확인하고 기존 증거는 관련 변경이 있을 때만 다시 수집합니다.

Exa 우선 정책은 도구 선택 지침이며 `websearch`·`webfetch`의 구현이나 검색 공급자 설정을 바꾸지 않습니다. Exa MCP는 사용자가 `exa`라는 이름으로 연결하며, 플러그인이 자동 설치하거나 로그인을 요구하지 않습니다. Code Mode의 부분 카탈로그에 도구가 안 보이면 검색해서 확인합니다. 라이브러리 문서는 Context7 등 전용 도구를 우선하고, 원시 HTML·직접 HTTP 조회는 `webfetch`를 씁니다. 읽기 전용 에이전트에는 필요한 도구만 허용합니다: librarian은 Exa 검색·읽기, explore·plan-consultant·plan-reviewer는 Exa 읽기와 Code Mode 호출 경로를 허용하며, 다른 MCP 도구와 파일 수정 권한은 열지 않습니다. 사용자 권한 설정은 계속 우선합니다.

## 구조

```text
omo-opencode2/
├── index.ts                  # 로컬 로드용 루트 엔트리 (src/index.ts를 다시 export)
├── src/
│   ├── index.ts              # Plugin.define({ id: "omo-opencode2", setup })
│   ├── skills/               # skills/*/SKILL.md 등록, 스킬 id 상수
│   ├── prompts/              # 키워드·ultrawork 훅, 메인 프롬프트 교체, 런타임 프리셋 렌더러, 생성된 번들
│   ├── commands/             # 스킬 슬래시 커맨드
│   ├── agents/               # 모델 라우팅, 카테고리 프롬프트, routing.generated.json
│   ├── mcp/                  # 내장 MCP 서버 등록
│   ├── hooks/                # 주석 검사, LSP 편집 후 진단, ulw-execute 이어가기
│   ├── memory/               # omo 메모리: 투영, 턴 알림·넛지, memory 툴, 저장소 스킬, 백그라운드 reflection·dream과 그 페르소나
│   └── omo/                  # omo 원본 함수 번들(core.generated.js)과 공용 도우미
├── agents/omo/               # 서브에이전트 15개 정의 (frontmatter: description·permissions, 본문: system 프롬프트)
├── skills/                   # 스킬 (각 SKILL.md와 부속 파일)
├── runtime/                  # ast-grep-mcp, lsp-daemon, 메모리 git 훅 검사기 memory-hook.js (모두 JS 번들)
└── tests/e2e/                # 격리 서버 e2e: harness, 요청 기록 probe 플러그인, 대역 provider, live·scripted 테스트
```

## 관리

모든 파일을 이 저장소에서 직접 고칩니다. 이름에 `generated`가 붙은 파일도 처음에 생성했을 뿐 지금은 손으로 관리하는 원본입니다.

`skills/`의 유지보수 문서는 `MAINTAINERS.md`로 둡니다. 대소문자를 구분하지 않는 파일 시스템에서도 참고 자료가 프로젝트 지침으로 자동 주입되지 않도록 `AGENTS.md`, `CLAUDE.md`와 같은 이름을 피합니다.

| 바꿀 것 | 고칠 곳 |
|---|---|
| 서브에이전트 설명·권한·프롬프트, 에이전트 추가·삭제 | `agents/omo/<이름>.md` (추가·삭제 때는 `src/agents/routing.generated.json`에도 같은 id의 체인을 넣고 뺌. 둘이 다르면 플러그인 로드가 실패함) |
| 에이전트·카테고리별 기본 모델 폴백 체인 | `src/agents/routing.generated.json` (`providers` 중 연결된 첫 provider·`model`·`variant`, 위에서부터 처음 쓸 수 있는 것) |
| 카테고리 프롬프트(`<Category_Context>`)·모델별 메인 프롬프트 프리셋 | `src/prompts/model-variants.generated.js` (bun 번들, 주석으로 원본 파일 경로가 남아 있음), 프리셋 치환은 `src/prompts/presets.ts` |
| 스킬 | `skills/<이름>/SKILL.md`와 부속 파일 (공개 스킬 개수가 바뀌면 `tests/e2e/live.test.ts`의 19도 고침) |
| MCP 실행 파일, 메모리 훅 | `runtime/`, omo 원본 함수는 `src/omo/core.generated.js` |

고친 뒤에는 `bun run typecheck`와 `bun run test:e2e:stub`으로 확인합니다.

## 설치

OpenCode 2의 플러그인 CLI로 GitHub에서 바로 설치합니다. clone이나 `bun install`은 필요 없습니다.

필요한 것

- OpenCode 2.1.4 이상 (2.2.0에서 확인). 플러그인은 node 기본 모듈만 쓰고, 로컬 MCP(ast_grep, lsp)와 메모리 git 훅은 OpenCode 실행 파일로 돌아서 bun·node는 따로 없어도 됩니다.
- git: GitHub에서 플러그인 설치, omo 메모리 저장소.
- 선택 (없으면 그 기능만 빠짐, omo와 같은 조건)
  - ast-grep CLI `sg`: `ast_grep` MCP. `npm i -g @ast-grep/cli`나 `brew install ast-grep`, 또는 `OMO_AST_GREP_SG_PATH`에 바이너리 경로.
  - 언어 서버: 편집 후 LSP 진단과 `lsp_*` 툴. TypeScript 5 이하는 `npm i -g typescript-language-server typescript`. TypeScript 7 프로젝트는 lsp-daemon이 프로젝트의 `tsc --lsp`를 직접 쓰므로 따로 설치할 것이 없습니다.
  - `gh`: explore·librarian의 GitHub 조회.
  - 네트워크: context7·grep_app 원격 MCP. 주석 검사기는 기존 바이너리를 사용하며 `commentCheckerDownload: true`로 설정한 경우에만 없을 때 내려받습니다.

1. 플러그인을 설치합니다. OpenCode가 패키지를 받아 캐시에 두고 전역 `~/.config/opencode/opencode.json[c]`의 `plugins`에 추가합니다.

   ```sh
   opencode plugin add github:jcwleo/omo-opencode2
   ```

2. 같은 전역 설정에 `experimental` 두 값을 넣습니다(아래 "필수 설정"). 설정은 저장하면 바로 다시 읽으므로 재시작은 필요 없습니다.

| 할 일 | 명령 |
|---|---|
| 업데이트 확인·적용 | `opencode plugin check`, `opencode plugin update github:jcwleo/omo-opencode2` |
| 특정 버전에 고정 | `opencode plugin add github:jcwleo/omo-opencode2#<태그 또는 커밋 해시>` (전체 커밋 해시는 자동 업데이트 대상에서 빠짐) |
| 제거 | `opencode plugin remove github:jcwleo/omo-opencode2` |
| 설치 확인 | `opencode plugin list` |

플러그인 옵션을 주려면 `plugins`에 추가된 문자열 항목을 아래 예시처럼 `{ "package": ..., "options": ... }` 객체로 바꿉니다. 프로젝트 하나에만 쓰려면 CLI 대신 그 프로젝트의 `opencode.json[c]` `plugins`에 같은 문자열을 넣습니다. 예전처럼 clone한 경로를 `plugins`에 넣어 두었다면 그 항목을 지우고 위 명령으로 바꿉니다(이 저장소를 고치면서 쓸 때만 경로 방식을 씁니다, 아래 "개발").

플러그인이 `omo/*` 서브에이전트 15개를 `agents/omo/*.md`에서 읽어 직접 등록하고, 역할이 겹치는 OpenCode 기본 서브에이전트 `general`과 `explore`를 지웁니다(`explore`는 `omo/explore`, `general`은 `omo/standard`·`omo/deep`과 겹쳐 메인 에이전트가 omo 라우팅을 건너뛸 수 있음). 기본 에이전트를 남기려면 플러그인 옵션 `"removeBuiltinSubagents": false`를 줍니다. 기본(primary) 에이전트는 build 대신 `sisyphus`로 바뀌어, 에이전트 선택에 Sisyphus가 보이면 플러그인이 적용된 것입니다(내용은 build와 같고 build는 숨겨짐). 예전처럼 `~/.config/opencode/agents/omo`에 에이전트 파일을 복사해 두었다면 지웁니다(남아 있으면 같은 정의가 설정 쪽에서 한 번 더 적용됨).

**필수 설정** `experimental`의 두 값은 OpenCode 설정이라 플러그인이 바꿀 수 없으므로 직접 넣어야 합니다.

- `"todo": true`: 메인 프롬프트와 ulw 스킬이 쓰는 `todowrite` 툴이 생깁니다.
- `"subagent_depth": 2`: `standard`와 `deep`은 조사할 때 `omo/explore`·`omo/librarian`만 호출할 수 있습니다. OpenCode 기본값(1)에서는 서브에이전트가 다시 서브에이전트를 띄울 수 없습니다. 다른 레인과 explore·librarian 자신은 아무것도 띄우지 못하므로 깊이는 2를 넘지 않습니다.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "github:jcwleo/omo-opencode2",
      "options": {
        // 선택: 폴백 체인 대신 쓸 모델을 에이전트별로 지정 (`agy/<agy models id>`는 그 에이전트를 Antigravity로 실행)
        "models": { "omo/quick": "anthropic/claude-haiku-5-5", "omo/standard": "openai/gpt-6.3-astra#medium", "omo/artistry": "agy/gemini-4-neon-high" },
        // 기본 true: OpenAI Astra와 Sol에 모델별로 전체 컨텍스트 600,000토큰 적용
        "gpt62AstraLimits": true,
        "gpt63AstraLimits": true,
        "gpt62SolLimits": true,
        // 선택: false면 모델별 메인 프롬프트 교체를 끄고 OpenCode 기본 프롬프트를 씀
        "mainPrompt": true,
        // Astra 6.3·Opus 5.5 및 quick: false면 기존 기본 프리셋 사용
        "lightweightPrompts": true,
        // 검사기 다운로드는 명시적으로 켠 경우에만 허용
        "commentCheckerDownload": false,
        // 선택: 아래 기능은 각각 false로 끌 수 있음 (기본값 true)
        "mcp": true,
        "commentChecker": true,
        "lspDiagnostics": true,
        "persistent": true,
        "ulwExecuteContinuation": true,
        "memory": true,
        // 선택: 백그라운드 메모리 reflection·dream (memory가 켜져 있을 때만)
        "reflection": true,
        "dream": true,
        // 선택: false면 OpenCode 기본 서브에이전트 general·explore를 지우지 않음
        "removeBuiltinSubagents": true,
        // 선택: false면 sisyphus를 만들지 않고 OpenCode 기본 build를 그대로 기본 에이전트로 씀
        "sisyphus": true,
        // 선택: false면 agy 툴을 등록하지 않음 (PATH에 agy가 없으면 자동으로 꺼짐)
        "agy": true,
        // 선택: agy 툴이 model을 받지 않았을 때 쓸 `agy models` id
        "agyModel": "gemini-4-neon-high",
        // 선택: true면 플러그인이 띄우는 agy에도 사용자의 agy 플러그인·규칙·훅·MCP·설정을 적용 (기본은 전용 폴더로 격리)
        "agyUserCustomizations": false
      }
    }
  ],
  // 필수: 플러그인이 바꿀 수 없는 OpenCode 설정
  "experimental": { "todo": true, "subagent_depth": 2 }
}
```

### 범용 서브에이전트 선택

맞는 전문 에이전트가 없으면 파일 수보다 판단 난이도와 변경 간 의존성으로 고릅니다. 애매하면 `standard`가 기본입니다.

| 에이전트 | 맡길 일 | 기본 모델 첫 후보 |
|---|---|---|
| `omo/quick` | 오타나 정해진 문자열 치환처럼 판단이 필요 없는 수정 | `claude-haiku-5-5#medium` |
| `omo/standard` | 기존 코드와 테스트를 근거로 수행하는 기능 구현, 버그 수정, 여러 파일에 걸친 일반적인 리팩터링 | `gpt-6.3-astra#medium` |
| `omo/deep` | 설계 대안 선택, 시스템 간 계약 변경과 영향 분석, 복잡한 동시성 문제 해결 | `gpt-6.3-astra#high` |
| `omo/ultrabrain` | 알고리즘 도출이나 정확성 증명처럼 고난도 추론 자체가 핵심인 문제 | `gpt-6.3-astra#max` |

`standard`가 조사 중에 설계 판단이 필요하다고 확인하면 편집 전에 `ESCALATE: deep`으로 시작하는 보고를 돌려줍니다. 이때 부모가 원래 목표와 조사 결과를 `omo/deep`에 넘깁니다. 처음부터 복잡한 판단이 필요하면 바로 `deep`에 맡깁니다.

플러그인 옵션 `models`의 이전 키 `omo/deep-low`·`omo/unspecified-low`는 `omo/standard`로, `omo/deep-high`·`omo/unspecified-high`는 `omo/deep`으로 적용합니다. 새 키가 함께 있으면 새 키가 우선합니다. 이전 ID는 별도 에이전트로 등록하지 않으므로 OpenCode `agents` 설정은 새 ID로 옮겨 주세요.

### 모델 선택

서브에이전트의 기본 라우팅과 폴백에서 GPT 후보는 모두 `gpt-6.3-astra`입니다. `plan-reviewer`는 `xhigh`(GitHub Copilot·OpenCode는 `high`), `qa-executor`는 `medium`, `gate-reviewer`는 `high`를 우선합니다. GPT를 폴백으로 쓰는 `visual-engineering`·`artistry`·`architect`는 `max`, `writing`은 `medium`입니다.

`architect`는 읽기 전용 설계 자문, `code-reviewer`는 코드 위험 검토, `gate-reviewer`는 최종 결과와 QA 근거 판정을 맡습니다. 두 리뷰어는 `git status --short`, `git diff`, `git diff --cached`만 셸에서 실행하며 보고서는 호출자에게 반환합니다. `qa-executor`는 선택적으로 실제 시나리오를 실행합니다. 편집 도구의 쓰기 대상은 `.omo/evidence/` 아래로 제한합니다. QA 셸은 기본 `ask`이며, 승인된 명령을 파일시스템에서 격리하지는 않습니다.

모델 우선순위는 플러그인 옵션 `models` → 기본 폴백 체인입니다. `omo.json[c]`의 `categories`·`agents` 모델 목록은 읽지 않습니다. 플러그인 옵션 값은 사용 가능 여부를 확인하지 않고 그대로 쓰고, 기본 폴백 체인은 연결된 모델 중 위에서부터 처음 쓸 수 있는 것을 고르며, 모델에 그 variant가 없으면 variant를 생략합니다. `standard`와 `deep`에는 위 표의 후보만 있습니다.
omo native(5.1.99)가 Gemini(`gemini-4-argon` low)를 첫 후보로 두는 `visual-engineering`과 `writing`은 맨 앞에 agy 단(`"providers": ["agy"]`)을 둡니다: `visual-engineering`은 `gemini-4-neon-xhigh`, `writing`은 native의 낮은 effort를 따라 `gemini-4-neon-low`입니다. agy를 쓸 수 없으면 이 단을 건너뛰고 그 아래 기존 체인(각각 `claude-opus-5-5#xhigh`, `claude-opus-5-5#low`부터)을 씁니다. agy 단은 체인 맨 앞에 있을 때만 쓰입니다.
설정의 `agents`에 사용자가 직접 모델을 적어 두면 플러그인은 그 값을 덮어쓰지 않습니다.
체인에 맞는 모델이 하나도 없으면 모델을 지정하지 않으므로 세션 모델을 그대로 씁니다.

`agy` 툴은 Google Antigravity CLI(`agy`)를 ACP(`agy acp`)로 띄워 Gemini 에이전트에게 작업을 맡깁니다. Antigravity 약관(2026-12-01 개정 6조)이 허용하는 "수정하지 않은 harness를 다른 harness의 subagent로 호출" 방식이며, Antigravity OAuth 토큰을 읽거나 모델 프록시로 쓰지 않습니다. `agy`로 한 번 로그인해 두면 PATH에 `agy`가 있을 때 자동으로 등록됩니다.
- 항상 백그라운드로 돌아 호출은 바로 sessionID를 돌려주고, 끝나면 `<agy>` 보고서(상태, 편집한 파일, 실행한 명령, 거부된 요청, 답변)가 부모 세션에 메시지로 들어와 세션을 깨웁니다. 같은 sessionID를 넘기면 그 대화를 이어갑니다(`session/resume`).
- Antigravity가 편집·명령·fetch 권한을 요청하면 호출한 에이전트의 OpenCode 권한 규칙(`edit`, `shell`, `webfetch`, `read`, 그 밖의 도구는 `agy`)으로 판정합니다. `omo/*` 작업자의 직접 `agy` 호출은 기본 차단합니다. 메인이 `subagent`로 특정 역할을 agy에 라우팅하는 동작은 별개입니다.
- `model`은 `agy models`의 id(예: `gemini-4-neon-high`, 모델과 thinking level)입니다. 없으면 `agyModel` 옵션, 그것도 없으면 Antigravity 기본 모델을 씁니다.
- 플러그인이 띄우는 agy(이 툴과 아래 서브에이전트)는 기본으로 `agy acp --gemini-dir $XDG_DATA_HOME/omo-opencode2/agy`(없으면 `~/.local/share/omo-opencode2/agy`)로 실행합니다. 그래서 사용자가 agy에 설치한 플러그인(스킬·에이전트·규칙·훅·MCP 서버)과 `~/.gemini`의 설정(`permissions.allow` 자동 허용 포함)이 적용되지 않고, 모든 명령은 권한 요청을 거쳐 OpenCode 규칙으로 판정됩니다. 로그인은 그대로 쓰고, 프로젝트 폴더의 지침(AGENTS.md 등)과 Antigravity 기본 제공 기능은 남습니다. 대화 기록도 이 폴더에 쌓이므로 평소 `agy` 기록에는 보이지 않고, 이어가기는 이 폴더에서만 됩니다. `--include-default-customizations=false`는 사용자 플러그인을 끄지 못해 쓰지 않습니다. 사용자 구성을 그대로 쓰려면 `"agyUserCustomizations": true`를 줍니다.

체인 맨 앞이 agy 단인 서브에이전트(기본으로 `visual-engineering`, `writing`)와, `models` 옵션에 `"omo/artistry": "agy/gemini-4-neon-high"`처럼 `agy/<agy models id>`를 준 서브에이전트는 Antigravity로 실행합니다. `models`에 그 에이전트의 다른 모델을 적으면 agy 단보다 그 값이 우선합니다(예: `"omo/writing": "anthropic/claude-opus-5-5#low"`). 메인 에이전트는 평소처럼 `subagent`로 부르고, 플러그인이 OpenCode의 `subagent` 툴을 감싸 그 에이전트 호출만 agy로 보냅니다.
- 부모 아래에 실제 자식 세션(그 에이전트, 작업 제목)을 만들고, 기존 서브에이전트와 같은 `{ sessionID, status: "running" }`을 돌려줍니다. 끝나면 부모에 `<background-result kind="subagent" ...>`를 보내 깨웁니다. 자식 세션은 OpenCode 모델을 호출하지 않고 메시지도 없습니다(OpenCode에서 실행되지 않는 세션에 넣은 메시지는 전달되지 않고 inbox에 남다가, 나중에 그 세션을 실행하면 OpenCode 모델로 넘어가기 때문입니다).
- 자식 세션 `metadata`의 `state`는 `running`, 정상 종료(`completed`), 취소(`cancelled`), 토큰 제한 등 중단(`interrupted`), 오류·거절(`failed`)을 구분합니다. `rounds`에는 작업과 시간, 결과·종료 이유 또는 오류를 기록합니다. 재개 실패는 실패한 작업으로, 부모 알림 실패는 해당 작업의 `deliveryError`로 남깁니다. 정상 종료만으로 검증을 통과한 것은 아닙니다.
- 그 sessionID로 다시 부르면 같은 Antigravity 대화를 이어갑니다. 플러그인 저장소에 연결 정보가 없으면 자식 메타데이터에서 복원하고, 복원할 수 없는 agy 세션은 일반 모델로 바꾸지 않고 오류로 알립니다. 같은 자식의 실행이 끝나기 전에는 재개할 수 없습니다.
- 에이전트의 system 프롬프트, 카테고리 지침과 공통 작업 범위를 agy의 `_meta.antigravity.systemPrompt.append`로 넘깁니다.
- Antigravity의 편집·명령 요청은 호출자가 아니라 그 서브에이전트 자신의 권한 규칙으로 판정하고, 호출자의 `subagent` 권한(어떤 에이전트를 띄울 수 있는지)도 그대로 검사합니다. 프로젝트 안의 파일은 상대 경로로 판정하되 절대 경로 제한과 심볼릭 링크의 실제 대상도 확인합니다.
- agy가 꺼져 있거나 OpenCode 서비스의 PATH에 없으면 agy 툴과 이 라우팅이 모두 꺼지고, 그 에이전트는 기본 폴백 체인(agy 단 다음부터)을 씁니다. 이때 `models`에 직접 적은 `agy/` 지정이 있으면 그 에이전트 이름과 이유(PATH에 없음, `"agy": false`)를 서버 로그에 경고로 남깁니다. 체인 맨 앞의 기본 agy 단만 있으면 경고하지 않습니다. 새 호출을 agy가 시작하지 못하면(로그아웃, 모르는 모델 id) 만든 자식 세션을 지우고 그 호출을 기존 OpenCode 서브에이전트로 실행합니다(서버 로그에 경고). Antigravity 대화를 이어가는 호출은 대신 실행할 곳이 없어 오류를 돌려줍니다.
- 그 에이전트는 Antigravity 안에서 Antigravity의 툴로 일하므로 OpenCode 스킬·MCP·LSP 진단·주석 검사·omo 메모리를 쓰지 못하고 하위 서브에이전트도 띄우지 못합니다. explore·librarian을 쓸 수 있는 `standard`·`deep`보다 visual-engineering처럼 혼자 끝내는 레인에 맞습니다.

`gpt62AstraLimits`는 GPT-6.2 Astra(일반·Fast·Ultrafast), `gpt63AstraLimits`는 GPT-6.3 Astra(일반·Fast), `gpt62SolLimits`는 GPT-6.2 Sol(일반·Fast·Ultrafast)에 적용됩니다. 세 옵션은 `openai`에 등록된 해당 모델의 `limit`을 전체(`context`) 600,000, 입력(`input`) 472,000, 출력(`output`) 128,000토큰으로 설정합니다. 다른 모델과 provider는 변경하지 않습니다. OpenCode의 기존 한도를 쓰려면 해당 모델의 옵션을 `false`로 설정하세요. `opencode.json`에 모델별 `limit`을 명시하면 그 값이 플러그인 설정보다 우선합니다.

## 개발

```sh
git clone https://github.com/jcwleo/omo-opencode2.git ~/omo-opencode2
cd ~/omo-opencode2 && bun install
bun run typecheck
```

고친 내용을 바로 써 보려면 `plugins`의 `github:jcwleo/omo-opencode2`를 clone 위치의 절대 경로(`/Users/<you>/omo-opencode2`)로 바꿉니다. 로컬 경로 플러그인은 파일을 저장하면 다시 읽고, 반영이 안 되면 `opencode service restart`를 합니다. 커밋을 push한 뒤에는 다시 `github:` 항목으로 돌아가 `opencode plugin update`로 받습니다.

## 테스트

```sh
bun run test:e2e        # 실제 opencode/glm-5.3-flash-free로 live 테스트 + GPT 전용 경로 scripted 테스트
bun run test:e2e:stub   # 같은 live 테스트를 테스트 프로세스 안의 대역 모델로 (무료 한도·네트워크 모델 호출 없음)
OMO_E2E_MODEL=opencode/deepseek-v4.1-flash-free bun test tests/e2e/live.test.ts   # 다른 모델로
OMO_E2E_MODEL='openai/gpt-6.2-sol#high' bun test tests/e2e                          # 실제 OpenCode에 연결한 provider로
OMO_E2E_KEEP=1 bun run test:e2e:stub                                                # 샌드박스(서버 로그, probe.jsonl) 남기기
bun run eval:static -- --base <커밋> [--out <파일.json>]                              # 프롬프트 크기를 그 커밋과 비교
```

`eval:static`은 대역 모델로 메인과 카테고리 8개의 실제 요청을 기록해 시스템 프롬프트, 도구 정의, 훅의 추가 문구를 글자 수/4로 추정합니다. `--base`는 지정한 커밋과 비교합니다. 모델의 응답 품질을 평가하지는 않습니다.

`bun run eval:live -- [--model anthropic/claude-opus-5-5] [--base <커밋>] [--reps 3] [--tasks t1-explain,...] [--out <파일.json>]`은 설명, 버그 수정, 확인이 필요한 정리, 이름 변경, 환경 변수 조사, `omo/standard` 리팩터링 과제로 통과율과 토큰·비용·도구 호출·서브에이전트 수·시간을 비교합니다. 실행 오류는 평균에서 제외하고 따로 셉니다. 실제 자격 증명과 과금이 적용되며, `--model stub/<id>`는 대역으로 실행 경로만 확인합니다.

- 각 테스트 파일은 임시 폴더에 HOME·XDG·`OMO_MEMORY_HOME`을 따로 두고 `opencode serve`를 띄웁니다. 픽스처 프로젝트에는 AGENTS.md(루트·하위), `.omo/omo.jsonc`, TypeScript가 들어 있습니다. 마지막 테스트가 픽스처 세션과 자식 세션 ID, 프로젝트 경로, 메모리 저장소를 기준으로 실제 환경에 유출된 기록이 없는지 확인합니다.
- 검증은 모델의 답이 아니라 `tests/e2e/probe` 플러그인이 `session.hook("http.request")`로 기록한 실제 요청(system, 툴 결과, 사용자 메시지)과 저장소·파일 상태로 합니다. 모델에 의존하는 테스트는 "이 툴을 이 JSON 입력으로 정확히 한 번 호출하라"고 지시하고, 모델이 따르지 않으면 실제로 본 툴 호출 목록과 함께 실패합니다.
- `live.test.ts`(27개, ast-grep CLI가 없으면 ast_grep 응답 테스트 1개는 건너뜀): 스킬·커맨드 등록, MCP 4개 연결, `models` 라우팅과 omo.jsonc 모델 설정 무시, 기본 에이전트 sisyphus·숨긴 build, 플러그인의 omo 에이전트 등록·기본 general/explore 제거, glm 프리셋, ultrawork(최초·알림·압축 뒤 재무장), ulw-plan·ulw-research 포인터, 스킬 커맨드, explore 읽기 전용 툴, quick·standard·deep 카테고리 프롬프트, 주석 검사, LSP 편집 후 진단과 `lsp_diagnostics`, Code Mode 카탈로그의 ast_grep·context7·grep_app와 ast_grep 실제 응답, 하위 AGENTS.md, memory 7개 명령·동의·변경 알림·압축 뒤 재고정·넛지, 포인터·변경 알림·넛지·`Instructions from:`이 섞인 턴들에서 모든 요청이 직전 요청의 system과 대화를 그대로 반복하는지(프롬프트 캐시 안정성), ulw-execute 이어가기로 계획 완료, 격리 확인.
- `live.test.ts`는 백그라운드 reflection·dream을 끄고 돌립니다(무료 한도와 메모리 커밋 순서를 지키기 위해). 이 둘은 `curation.test.ts`(3개)가 대역 provider로 확인합니다: 압축이 띄운 reflection의 요약본·페르소나·툴 제한·부모 세션 연결·커밋 트레일러, 스텝 수로 띄운 reflection에서 삭제·새 스킬·boundaries 쓰기·저장소 밖 읽기 거부와 부모의 `<memory_notice>`, 유휴 dream의 입력과 상태 파일.
- `scripted.test.ts`: 대역 provider로 GPT와 Opus의 메인·작업자 프롬프트, ULW 호출·오탐과 모델별 본문 교체, patch 툴 구성, patch 추가·수정의 주석 검사와 LSP를 확인합니다.
- `agy.test.ts`: `tests/e2e/fake-agy`(ACP 대역)로 직접 호출·위임 권한, 모델 우선순위와 폴백, 격리 디렉터리, 역할 지침, 부모 알림과 자식 `metadata`, 비어 있는 inbox, 대화 재개와 이력, 취소·중단·실패를 확인합니다. 실제 Antigravity 호출은 하지 않습니다.
- `continuation.test.ts`, `lsp-feedback.test.ts`, `comment-checker.test.ts`: 재개 조건과 중복 방지, 진단 출처와 환경 오류 구분, 주석 반복 알림과 다운로드 정책을 확인합니다. 검사기가 없으면 내려받지 않고 로컬 대역을 사용합니다. 설치된 검사기가 있으면 전용 테스트에서 대역과 실제 바이너리를 모두 확인합니다.
- `web-research.test.ts`: 실제 격리 서버와 대역 provider·Exa 도구로 공통 지침 전달, `mainPrompt: false`, Exa 미등록 상태의 기존 도구 유지, 읽기 전용 에이전트의 Code Mode 호출과 사용자 권한 우선순위를 확인합니다. 실제 Exa OAuth나 모델의 자율적인 도구 선택을 검증하는 테스트는 아닙니다.
- `test:e2e:stub`의 대역 모델은 모델 id가 `glm-5.3-flash-free`라 프리셋·카테고리 경로가 실제 glm과 같고, 프롬프트의 JSON 지시를 그대로 수행합니다(`tests/e2e/stub-provider.ts`). 플러그인 동작은 확인하지만 실제 모델이 지시를 따르는지는 `test:e2e`만 확인합니다.
- `opencode`가 아닌 provider를 고르면 실제 OpenCode에 저장된 그 provider의 자격 증명을 읽기 전용으로 가져와 `credential.create` API로 샌드박스 서버에 등록합니다. OAuth는 access 토큰만 넘기고 refresh 토큰은 비웁니다(샌드박스가 토큰을 갱신하면 실제 로그인이 풀리므로). access 토큰이 1시간 안에 만료되면 시작하지 않습니다.
- OpenCode 무료 모델은 머신(또는 IP) 단위로 하루 사용량이 정해져 있고 00:00 UTC에 초기화됩니다. 한도에 걸리면 `test:e2e`는 남은 시간과 함께 실패합니다.
- LSP 테스트는 dev 의존성 `typescript-tsserver`(`npm:typescript@^5`)를 픽스처의 `node_modules/typescript`로 씁니다. TypeScript 7 프로젝트(이 저장소 포함)에서는 lsp-daemon(omo 5.1.83 번들)이 `typescript-language-server` 대신 프로젝트의 `tsc --lsp`로 진단합니다. omo 5.1.48 번들은 TypeScript 7에 `tsserver.js`가 없어 "TypeScript 설치를 찾을 수 없음"만 냈습니다.

## 옮기지 않은 것과 OpenCode 2에서 달라지는 것

| 스킬 | 이유 |
|---|---|
| mass-ulw, dag-library | Senpi의 workflow DAG 엔진 필요 |
| ulw-loop | Senpi goal 툴(create_goal/update_goal)과 루프 런타임 필요 |
| visualize | show_html_page 툴 필요 |
| lsp-setup | omo 자체 LSP 툴 설정용, OpenCode 2는 읽지 않음 |
| onboarding, give-me-tips | OmO Native 전용 |

OpenCode 2에 없는 Senpi 기능은 프롬프트에서 이렇게 바꿨습니다.
- team 툴(`team_create`, `task_send`, ...): 멤버마다 백그라운드 `subagent`를 띄우고 `sessionID`로 다음 라운드를 보냄. 공유 상태는 파일로 관리.
- `todo` 툴: OpenCode 2의 `todowrite`는 설정 `experimental.todo: true`일 때만 생깁니다. 있으면 그것을, 없으면 응답 속 체크리스트(ultrawork는 노트패드의 `## Todo`)를 쓰도록 안내합니다.
- Senpi의 읽기 전용 실행기(explore, librarian, plan-consultant, plan-reviewer): shell은 `gh` 조회 명령(`gh search`, `gh repo|issue|pr view`, `gh release view|list`, GET만 하는 `gh api`)만 허용하고, HTTPS 조회는 `webfetch`로 옮겼습니다. `gh api`의 `-X`·`-f`·`--input` 같은 변경 플래그는 막지만, 권한 패턴 기반이라 Senpi 실행기의 인자 검사만큼 엄격하지는 않습니다.
- eval 커널, `tool.monitor`: 병렬 툴 호출 묶음, `shell`/`subagent`의 `background: true` 완료 알림.
- ulw-execute 세션 ID: shell의 `OPENCODE_SESSION_ID`로 알 수 있다고 스킬에 안내하고, boulder.json에는 `opencode2:<id>`로 적습니다.
- ulw-loop SDK, OmO Desktop 브라우저: 없음으로 명시하고 대안 안내.
- omo 메모리: kibitzer recall, facts·agreements·people 백그라운드 추출, `/memory`·`/reflect`·`/dream` 같은 커맨드, 동기화는 옮기지 않았습니다. Senpi의 in-process 러너와 `senpi -p` 자식 프로세스가 있어야 동작하기 때문입니다. reflection과 dream은 OpenCode 자식 세션으로 다시 만든 경량판만 있습니다. reflection은 transcript 저널 대신 대화 요약본을 받고, 샌드박스 worktree·merge·park 없이 `memory` 툴로 바로 커밋합니다. dream은 여러 대화, 사용량 원장, 구조 감사, people 추론 없이 저장소 통합과 스킬 감사(보고만)를 합니다. 그래서 컴파일된 리마인더의 "`<recalled-memory>`가 저절로 온다"는 문장은 "`read`로 읽으라"는 문장으로 바꾸고, OpenCode 툴이 펼치지 않는 `$MEMORY_DIR`의 실제 경로를 `<memory_metadata>`에 넣습니다. 세션 고정과 사용자 턴 수는 서버 메모리에만 있어서, 서버를 다시 띄우면 다음 턴에 HEAD로 다시 고정하고 턴 수도 0부터 셉니다. 저장소의 `memory-discipline` 스킬은 저장소 데이터를 그대로 등록하므로 Senpi 커맨드(`/reflect` 등)를 언급합니다.
- Senpi의 주석 검사는 apply_patch에 파일 경로만 넘기는데, 이 검사기는 경로만으로는 주석을 찾지 못합니다. 그래서 patch는 파일마다 새 파일이면 write(전체 내용), 수정이면 edit(이전→이후)로 바꿔 검사합니다.
- plan-consultant·plan-reviewer의 plan-gate는 강제하지 않고 지시문으로만 남김.

일부러 남긴 표현: `omo/*` 에이전트 이름과 `.omo/plans`·`.omo/evidence` 같은 산출물 경로(스크립트 계약이고 Senpi와 계획 파일을 공유), coding-agent-sessions의 검색 대상 플랫폼 이름(senpi, OMO), refactor·debugging에서 "team 툴이 있을 때만" 적용되는 섹션.

## OpenCode 2.1.4·2.2.0에서 확인한 사실

- 로컬 플러그인 디렉터리는 `package.json`의 `exports`/`main`을 무시하고 루트 `server.ts` 또는 `index.ts`만 읽습니다. 없으면 로그 없이 건너뜁니다.
- `opencode plugin list`는 전역 패키지 플러그인만 보여 주고 백그라운드 서비스를 띄웁니다. 로드 확인은 아래처럼 합니다.
- `event.subscribe`에 문서의 `types` 필터가 없어 직접 거릅니다.
- 본문이 빈 에이전트 md는 OpenCode 기본 프롬프트를 유지하고, 본문이 있으면 system을 대체합니다.
- OpenCode도 자체 모델별 기본 프롬프트(GPT, GPT-Astra, Claude, Kimi 등)로 첫 system 부분을 바꾸지만, 설정 플러그인의 context 훅이 그 뒤에 실행되므로 이 플러그인의 프리셋이 최종 적용됩니다.
- 모델 ID에 `gpt-`가 들어가고 `oss`·`gpt-4`가 아니면 OpenCode가 `edit`/`write`를 빼고 `patch`를 줍니다. 그 밖의 모델에는 `patch`가 없습니다.
- 권한 규칙은 마지막에 맞는 규칙이 이기고, shell 규칙은 명령마다 검사합니다.
- 실행이 끝나면 `session.execution.succeeded`(또는 `failed`/`interrupted`)가 오고 `session.idle`은 오지 않습니다.
- MCP 서버는 `codemode: true`면 Code Mode 카탈로그(`tools.<server>.<tool>`)로, `false`면 일반 툴로 들어갑니다. 일반 툴은 MCP 툴 이름 그대로 노출되고 권한 action도 그 이름입니다(`lsp_diagnostics`).
- shell 명령에는 `OPENCODE_SESSION_ID` 환경변수가 있습니다.
- 플러그인은 `ctx.tool.transform`의 `add`로 툴을 직접 만들 수 있습니다(`options.codemode: false`면 일반 툴). execute에서 던진 오류는 모델에 `{"error":{"message":"<툴 이름>: ..."}}`로 전달됩니다.
- 하위 디렉터리의 파일을 읽으면 OpenCode가 그 디렉터리의 AGENTS.md를 `Instructions from: <경로>` 사용자 메시지로 스스로 넣습니다. 그래서 Senpi의 nested-agents-md는 옮기지 않습니다(한때 옮겼더니 같은 내용이 두 번 들어갔습니다).
- ChatGPT 계정으로 연결한 `openai` provider는 Responses API를 WebSocket으로 보냅니다(`session.hook("http.request")`가 아니라 `experimental.ws.send`/`receive`). 프레임은 `previous_response_id`로 이어 가서 새 입력 항목만 실립니다.
- 서버는 세션의 모델을 프로세스 cwd가 아니라 `PWD` 환경변수가 가리키는 위치의 설정에서 찾습니다. 다른 폴더에서 `opencode serve`를 띄우면 프로젝트 `opencode.jsonc`에만 있는 provider는 `model.list`에 보여도 실행 때 `provider.no-route`로 실패합니다.
- Code Mode 카탈로그는 툴이 많아지면 일부만 싣고("The catalog is partial"), 나머지는 `execute` 안에서 `search({ namespace })`로 찾습니다. 하이픈이 든 툴 이름은 `tools.context7["resolve-library-id"]`처럼 쓰입니다.
- `session.compact` API는 바로 돌아오고, 압축은 뒤이어 `compaction` 종류의 모델 요청과 실행 종료 이벤트로 끝납니다. `session.command` API는 빈 응답을 돌려줍니다.
- (2.2.0) 에이전트 editor에는 `add`가 없지만 `editor.update(<없는 id>)`가 새 에이전트를 만듭니다(기본 mode `primary`). 플러그인 transform은 설정보다 먼저 적용되어, 사용자의 `agents.<id>` 값이 이기고 권한 규칙은 플러그인 규칙 뒤에 붙습니다. `editor.remove`는 기본 에이전트도 지웁니다.
- (2.2.0) 모든 에이전트의 권한 맨 끝에 `browser *: deny`와 `skill browser: deny`가 붙습니다. 그래서 `*: deny`로 시작하는 에이전트(omo/explore 등)에도 `skill` 툴이 목록에 남지만, 호출은 앞의 `*: deny`로 모두 거부됩니다.
- (2.2.0) `opencode plugin add <git 지정자>`는 저장소를 npm 패키지처럼 받아 `~/.cache/opencode/npm/` 아래에 설치합니다. 이때 `package.json`의 `files`(index.ts, src, skills, agents, runtime)만 들어가고 `dependencies`도 함께 설치됩니다. 격리된 XDG에서 `git+file://` 지정자로 설치해 플러그인 로드, 에이전트 등록, MCP 4개 연결을 확인했습니다.
- (2.2.0) 로컬 stdio MCP 서버가 스스로 종료하면 상태가 `failed`("MCP server process exited with code 0")가 되고, 그 서버의 툴은 Code Mode 카탈로그에서 빠집니다. 호출해도 다시 띄우지 않으며 `/mcps`에서 다시 연결해야 돌아옵니다. 그래서 ast_grep MCP의 유휴 종료(omo 기본 10분)는 `OMO_AST_GREP_IDLE_TIMEOUT_MS=0`으로 끄고(사용자가 이 환경변수를 정하면 그 값을 씀), lsp MCP도 같은 이유로 유휴 종료가 꺼져 있습니다. OpenCode가 끝나면 두 서버 모두 부모 감시로 함께 종료됩니다.
- 플러그인 설정은 `experimental.*`(예: `subagent_depth`, `todo`)를 바꿀 수 없습니다. 플러그인 `Context`에 설정 영역이 없고, 클라이언트 `config.update`도 `shell`만 받습니다.
- (2.2.0) 플러그인 `ctx.session.create`는 `parentID`·`agent`·`model`·`metadata`를 받고, 이어서 `ctx.session.prompt`를 보내면 그 세션의 실행이 시작되며 `ctx.session.wait`가 끝날 때까지 기다립니다. `mode: "primary"`·`hidden: true`로 만든 에이전트는 `subagent` 툴 목록에 나오지 않습니다.
- (2.2.0) 프로젝트 밖 경로는 `read` 규칙보다 먼저 `external_directory`(정규화한 절대 경로 `<dir>/*`)로 검사합니다. `*: deny`로 시작하는 에이전트가 메모리 저장소를 읽으려면 두 action을 모두 허용해야 합니다.
- 플러그인 등록 시점의 `agent.transform` 목록에는 프로젝트 `.opencode/agents`의 파일 에이전트가 없을 수 있어, 메인 프롬프트 교체는 요청마다 `ctx.agent.get`으로 판단합니다.

```sh
# 격리된 XDG로 서버를 띄워 실제 opencode.db를 건드리지 않는다
export XDG_CONFIG_HOME=/tmp/oc2/config XDG_DATA_HOME=/tmp/oc2/data XDG_STATE_HOME=/tmp/oc2/state XDG_CACHE_HOME=/tmp/oc2/cache OPENCODE_PASSWORD=dev
opencode serve --hostname 127.0.0.1 --port 48731 &
opencode api --server http://127.0.0.1:48731 agent.list --param directory=$PWD >/dev/null   # 첫 요청에 플러그인 로드
opencode api --server http://127.0.0.1:48731 plugin.list --param directory=$PWD            # omo-opencode2 active
opencode run --server http://127.0.0.1:48731 -m opencode/deepseek-v4.1-flash-free ulw what is 2 plus 2 < /dev/null
```

`opencode run`에 메시지를 따옴표 하나로 넘기면 CLI가 따옴표째 저장해서, 키워드 감지가 그 메시지를 인용으로 보고 무시합니다. 단어별 인자로 넘기세요.

## 참고 문서

- 플러그인: https://opencode.ai/v2/docs/build/plugins , https://opencode.ai/v2/docs/build/plugins/server/
- V1에서 마이그레이션: https://opencode.ai/v2/docs/build/plugins/migrate-v1/
- 에이전트: https://opencode.ai/v2/docs/agents/ · 스킬: https://opencode.ai/v2/docs/skills/ · 플러그인 설정: https://opencode.ai/v2/docs/plugins/
