# gpt-build-harness

Claude Code에서 별도의 API 요금 없이 ChatGPT **구독 쿼터**로 GPT 워커를 쓰는 스킬입니다. 백엔드 구현부터 프론트엔드 연결, i18n 카탈로그, 감사까지 ASTRA에게 먼저 맡깁니다. Daybreak Blue는 예비 백엔드 워커입니다. 화면은 Claude Opus 5.6이 맡고, 아키텍처와 설계, 결과 검증과 채택 여부는 Claude가 담당합니다.

로컬과 원격 조종 세션에서는 [ClaudeRipple](https://github.com/PBJ-2/clauderipple) 라우터를 거쳐 `Agent(astra-worker)`로 ASTRA를 부릅니다. 웹(claude.ai/code)에서는 `gpt-agent 작업서.md`를 쓰십시오.

## 무엇인가

| 일꾼 | 모델 | 맡는 일 | 부르는 법 |
|---|---|---|---|
| ASTRA | `gpt-6.3-astra` | 백엔드 구현과 단위 테스트, 프론트엔드 연결, 전문 지식이 필요한 구현, i18n 카탈로그, 감사 | `Agent(astra-worker)` |
| Daybreak Blue | `gpt-5.6-sol`에 `daybreak_blue` 접근 프로그램 | 백엔드 구현 대행과 ASTRA의 백엔드 작업에 대한 별도 검토 | `Agent(gpt-worker)` |
| ASTRA2 | `gpt-6.2-astra` | 막다른 길에서 괴상하지만 통하는 해법을 찾는 일, 속도나 메모리처럼 숫자 하나만 중요한 최적화. 평범한 작업에는 부르지 않는다 | `Agent(astra2-worker)` |
| Opus 5.6 | `claude-opus-5-6` | 화면 전부(프론트엔드를 처음 만드는 일 포함), GPT 쿼터가 바닥났을 때의 대타 | 메인 세션이 직접 하거나 Agent 도구에 `model: "opus"` |

ASTRA(6.3)의 버전 번호가 ASTRA2(6.2)보다 높은 데는 이유가 있습니다. 여러 해법을 시험하며 목표로 정한 수치를 개선하는 일은 계속 ASTRA2가 맡도록 6.2를 유지했습니다.

사용법은 [SKILL.md](SKILL.md)와 [references/](references/)에, 위임 방침은 [rules/gpt-workers.md](rules/gpt-workers.md)에 정리했습니다. 한국어로 읽으려면 파일 이름 끝에 `_ko`가 붙은 문서를 보십시오.

- 라우터 배선과 호출이 안 될 때: [routing.md](references/routing.md) ([한국어](references/routing_ko.md))
- 검증된 함정: [pitfalls.md](references/pitfalls.md) ([한국어](references/pitfalls_ko.md))
- 웹(claude.ai/code)의 클라우드 세션: [cloud.md](references/cloud.md) ([한국어](references/cloud_ko.md))
- 위임 방침: [gpt-workers.md](rules/gpt-workers.md) ([한국어](rules/gpt-workers_ko.md))
- 워커 정의: [gpt-worker.md](agents/gpt-worker.md), [astra-worker.md](agents/astra-worker.md), [astra2-worker.md](agents/astra2-worker.md) (한국어는 각 파일의 `_ko` 짝)

## 1.3.1에서 바뀐 것

- **화면과 쿼터 소진 시의 대타를 Opus 5.6으로 옮겼다(2026-12-21).** 부르는 법은 그대로 `model: "opus"`다. 이 별칭은 최신 Opus를 가리키며, Claude Code 2.1.354에서 `claude-opus-5-6`으로 나가는 것을 확인했다.
- **1M 압축을 지키는 모델에 `claude-opus-5-6`을 추가했다.** 전에 설치했다면 `context_1m_guard.py`를 새 파일로 바꾸십시오. 새 훅이 다음 세션을 시작할 때 `modelSettings`에 빠진 항목을 넣는다. Opus 5.5로 도는 세션도 있을 수 있어 `claude-opus-5-5` 항목은 남겨 두었다.

## 1.3.0에서 바뀐 것

- **Daybreak Blue를 `gpt-5.6-sol`로 옮겼다(2026-12-20).** OpenAI가 2026-12-18에 `gpt-daybreak-blue-latest`와 `gpt-daybreak-red-latest` 별칭을 폐기했고, 별칭이 아닌 `gpt-daybreak-blue`도 이제 400 `model_not_found`를 반환한다. Daybreak는 더 이상 모델이 아니라 일반 모델에 붙이는 접근 프로그램이며, 요청마다 `x-codex-cyber-access-program: daybreak_blue` 헤더로 켠다. 이 헤더를 받는 모델 가운데 5.6 Sol을 골랐다. 6 Sol은 결과물의 품질이 나쁘고, 예전 Daybreak Blue도 5.6 Sol을 튜닝한 판이었다. ASTRA와 6.1 이후의 Sol은 이 헤더를 붙이면 403을 반환한다.
- **클라우드 프록시는 `gpt-5.6-sol` 요청에만 이 헤더를 붙인다.** 옛 이름 `gpt-daybreak-blue`로 요청해도 같은 호출로 바꿔 보낸다. `gpt-check`의 기본 모델은 ASTRA로 바꿨고, `gpt-check gpt-5.6-sol`은 Daybreak 권한까지 확인한다.
- **라우터를 거치는 로컬 워커는 아직 Daybreak로 돌지 않는다.** ClaudeRipple 0.12.88은 `gpt-`로 시작하는 모델을 이름 그대로 보내고 접근 프로그램 헤더는 보내지 않는다. 그래서 `Agent(gpt-worker)`는 5.6 Sol을 일반 접근으로 실행하며, ASTRA가 작업 내용을 이유로 거절한 작업서는 이 워커도 거절할 수 있다. 라우터가 헤더를 보내기 전까지 그런 작업서는 클라우드 세션의 `gpt-agent -m daybreak`로 보내야 한다.
- **설정을 다시 합쳐야 한다.** `settings.json`의 `availableModels`, `modelPicker`, `modelSettings`와 라우터 설정의 `aliases.daybreak`, `cli.extraModels`에 남은 `gpt-daybreak-blue`를 `gpt-5.6-sol`로 바꾸십시오. `availableModels`에 없는 모델은 알림 없이 Claude로 바뀐다.

## 1.1.0에서 바뀐 것

- **ASTRA2(`gpt-6.2-astra`)를 넣었다.** 평범한 작업에는 부르지 않고 두 경우에만 부른다. 정석적인 해법을 다 써 봤는데도 막혀서 괴상하지만 통하는 해법이 필요할 때, 그리고 반드시 더 최적화해야 하는 상황처럼 숫자 하나만 중요할 때다. 목표를 숫자로 주고 채점 방법을 정해 주면 그 점수를 기준으로 해법을 고친다. 보고가 횡설수설이라 사람과 직접 말을 섞게 하지 않고, Claude가 결과를 다시 재고 걸러서 옮긴다.
- **웹(claude.ai/code)에서도 돈다.** 클라우드 세션에는 라우터가 없으므로 [cloud/](cloud/)의 프록시와 bash 런처 `gpt-agent`로 GPT를 부른다. 필요한 자격 증명은 클라우드 환경의 네트워크 비밀값에 넣은 ChatGPT 액세스 토큰 하나뿐이고, 토큰 수명인 열흘 동안 그대로 돈다. 갱신 토큰도 계정 ID도 필요 없다.
- 프록시는 Codex 판 번호 헤더를 기본으로 보내지 않는다. 낡은 판을 대면 새 모델이 거절하기 때문이다. `auth.json`에 액세스 토큰만 있어도 계정 ID를 토큰 안에서 꺼내 쓴다.

## 1.0.0에서 바뀐 것

- **네 형태와 자체 도구를 모두 뺐다.** 오라클 릴레이(`gpt-relay.ps1`과 `gpt` 에이전트), 직접 워커(`gpt-agent.ps1`), 프록시(`gpt-proxy.mjs`)와 런처(`gpt-cc.ps1`), 메인 루프 형태가 없어졌다. 요청을 ChatGPT 백엔드로 보내는 일은 ClaudeRipple이 하고, 이 저장소에는 방법론 문서와 워커 정의, 위임 방침만 남았다.
- **ASTRA는 화면을 그리지 않는다(2026-09-25).** Opus 5.5가 더 잘 그리고 맨땅에서 프론트엔드를 만드는 일도 해내므로 화면은 Claude 쪽으로 옮겼다. ASTRA는 연결과 지식이 드는 구현, i18n 카탈로그, 감사를 맡는다. i18n을 ASTRA에 남긴 것은 카탈로그에서는 문장이 자연스러운지가 관건이고, 감성적이고 꾸민 문장을 걸러내는 데는 ASTRA가 더 알맞기 때문이다.
- **GPT 쿼터가 바닥나면 Opus 5.5로 돌린다.** 두 GPT 모델은 쿼터를 함께 쓰므로 한쪽이 429 `usage_limit_reached`로 실패하면 둘 다 막힌 것이다. 이때는 같은 워커를 같은 작업서로 부르되 `model: "opus"`를 더한다. 이 인자가 에이전트 정의의 `model:`보다 우선하므로 워커의 경계 지침은 그대로 남는다.
- 옛 문서(`setup.md`, `three-forms.md`, 릴레이 에이전트의 한국어 사본)는 [references/legacy/](references/legacy/)로 옮겼다.

## 위임 방침 (2026-12-12 개정)

- **백엔드도 ASTRA에게 먼저 맡깁니다.** GPT-6.3 Astra가 Daybreak Blue보다 구독 쿼터를 덜 씁니다. 사용자가 매번 지시하지 않아도 Claude가 위임한 뒤 한 줄로 알립니다.
- **Daybreak는 예비 워커입니다.** ASTRA가 작업 내용 때문에 거절하거나 같은 백엔드 작업서로 두 번 실패했을 때만 그 작업서를 Daybreak에게 넘깁니다. 그 밖에는 ASTRA가 구현한 백엔드를 따로 검토할 때만 부릅니다. 프론트엔드는 맡기지 않습니다.
- **아키텍처와 기획, CI/CD 설계는 Claude가 맡습니다.** Claude가 인터페이스를 정하고 작업서를 작성합니다. 워커의 보고만 믿지 않고 직접 변경 사항을 검토한 뒤 빌드와 테스트를 다시 실행합니다.
- **ASTRA와 Daybreak의 기본 effort는 `high`입니다.** 정말 어려운 문제에만 `xhigh`나 `max`를 씁니다. `ultra`는 응답 엔드포인트가 받지 않으므로 라우터가 `max`로 낮춥니다.
- **자동 압축 기준은 100만 토큰입니다.** Claude Code에서 `auto`를 쓰면 서버 설정에 따라 40만 토큰 부근에서 압축하기도 합니다. 아래 설치 예시처럼 값을 직접 지정하면 `SessionStart` 훅이 세션마다 설정을 확인합니다. 자세한 내용은 [주의사항](references/pitfalls_ko.md)에 있습니다.
- 구판의 luna/sol/terra 등급표, effort 실측표, 프롬프트 A/B 시험 결과는 오류가 많아 2026-08-19부터 지침으로 쓰지 않습니다. [옛 문서](references/legacy/)에 기록만 남겼습니다.

## 문서 언어

**모델이 읽는 문서는 영어가 정본입니다.** 같은 내용을 한국어로 쓰면 토큰이 더 많이 듭니다. 그래서 `SKILL.md`, `references/*.md`, `agents/*.md`, `rules/gpt-workers.md`는 영어로만 설치합니다.

한국어 역본(`*_ko.md`)은 저장소에서 읽을 수 있습니다. 이 README는 한국어가 정본입니다. `references/legacy/`에는 구판 기록을 보존하되 호출 예시에는 현재 ASTRA의 슬러그를 씁니다.

## 설치

1. **ClaudeRipple을 설치한다.** 방법은 [ClaudeRipple README](https://github.com/PBJ-2/clauderipple#install)를 따른다. 설치하면 `~/.claude/settings.json`에 `HTTPS_PROXY`와 `NODE_EXTRA_CA_CERTS`가 들어가고, 라우터가 상시 도는 서비스로 등록된다.
2. **라우터 설정(`~/.clauderipple/config.json`)에 ChatGPT 구독을 연결한다.** `borrow-codex`는 Codex나 ChatGPT 데스크톱 앱이 남긴 `~/.codex/auth.json`의 로그인을 빌려 쓴다.

   ```json
   {
     "providers": { "chatgpt": { "type": "chatgpt", "auth": "borrow-codex", "defaultEffort": "high" } },
     "direct": [{ "prefix": "gpt-", "provider": "chatgpt" }],
     "aliases": { "daybreak": "gpt-5.6-sol", "astra": "gpt-6.3-astra", "astra2": "gpt-6.2-astra" },
     "cli": {
       "extraModels": [
         { "model": "gpt-6.3-astra", "name": "ASTRA", "contextWindow": 1000000 },
         { "model": "gpt-6.2-astra", "name": "ASTRA2", "contextWindow": 1000000 },
         { "model": "gpt-5.6-sol", "name": "Daybreak Blue", "contextWindow": 1000000 }
       ]
     }
   }
   ```

   위 예시처럼 `direct`로 `gpt-` 접두사를 지정하면 `providers.chatgpt.models`는 비워 둬도 됩니다. 이미 이 목록에 ASTRA를 등록했다면 해당 항목과 `aliases.astra`, `cli.extraModels`의 ASTRA 항목을 모두 `gpt-6.3-astra`로 바꾸십시오. ClaudeRipple은 `config.json`을 저장하면 설정을 다시 읽고 등록한 모델별로 에이전트 파일을 다시 만듭니다. 직접 작성한 `astra-worker.md`는 덮어쓰지 않으므로 파일 맨 위의 `model:`도 `gpt-6.3-astra@high`로 바꾸십시오.
3. **저장소나 [배포본](../../releases)에서 `tools/hooks/context_1m_guard.py`가 있는지 확인한 뒤 `install/install-claude-code.ps1`을 실행하십시오.** 스크립트는 기존 파일을 백업한 뒤 스킬을 `~/.claude/skills/gpt-build-harness/`에, 워커 정의를 `~/.claude/agents/`에, 위임 방침을 `~/.claude/rules/gpt-workers.md`에 설치합니다. 훅은 `~/.claude/hooks/context_1m_guard.py`로 복사합니다. 훅을 쓰려면 `python` 명령으로 Python 3.8 이상을 실행할 수 있어야 합니다.
4. **스크립트가 출력한 예시를 `~/.claude/settings.json`에 합치십시오.** 기존 설정은 그대로 두고 `hooks.SessionStart` 배열에는 아래 훅을 한 번만 추가하십시오. `availableModels`에는 실제로 쓰는 `@effort` 형태를 빠짐없이 적으십시오. 목록에 없는 모델을 지정하면 Claude Code가 경고 없이 Claude를 대신 호출합니다.

   ```json
   {
     "availableModels": [
       "opus", "sonnet", "haiku", "claude-mythos-5-2", "claude-mythos-5-1",
       "gpt-6.3-astra", "gpt-6.3-astra@high", "gpt-6.3-astra@xhigh", "gpt-6.3-astra@max",
       "gpt-6.2-astra", "gpt-6.2-astra@high", "gpt-6.2-astra@xhigh", "gpt-6.2-astra@max",
       "gpt-5.6-sol", "gpt-5.6-sol@high", "gpt-5.6-sol@xhigh", "gpt-5.6-sol@max"
     ],
     "modelPicker": {
       "options": [
         { "model": "gpt-6.3-astra@high", "label": "ASTRA - high", "behavesAs": "claude-opus-5" },
         { "model": "gpt-5.6-sol@high", "label": "Daybreak Blue - high", "behavesAs": "claude-opus-5" }
       ]
     },
     "autoCompactWindow": 1000000,
     "modelSettings": {
       "claude-opus-5-6": { "autoCompactWindow": 1000000 },
       "claude-opus-5-6@high": { "autoCompactWindow": 1000000 },
       "claude-opus-5-6@xhigh": { "autoCompactWindow": 1000000 },
       "claude-opus-5-6@max": { "autoCompactWindow": 1000000 },
       "claude-opus-5-5": { "autoCompactWindow": 1000000 },
       "claude-opus-5-5@high": { "autoCompactWindow": 1000000 },
       "claude-opus-5-5@xhigh": { "autoCompactWindow": 1000000 },
       "claude-opus-5-5@max": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-2": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-2@high": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-2@xhigh": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-2@max": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-1": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-1@high": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-1@xhigh": { "autoCompactWindow": 1000000 },
       "claude-mythos-5-1@max": { "autoCompactWindow": 1000000 },
       "gpt-6.3-astra": { "autoCompactWindow": 1000000 },
       "gpt-6.3-astra@high": { "autoCompactWindow": 1000000 },
       "gpt-6.3-astra@xhigh": { "autoCompactWindow": 1000000 },
       "gpt-6.3-astra@max": { "autoCompactWindow": 1000000 },
       "gpt-6.2-astra": { "autoCompactWindow": 1000000 },
       "gpt-6.2-astra@high": { "autoCompactWindow": 1000000 },
       "gpt-6.2-astra@xhigh": { "autoCompactWindow": 1000000 },
       "gpt-6.2-astra@max": { "autoCompactWindow": 1000000 },
       "gpt-5.6-sol": { "autoCompactWindow": 1000000 },
       "gpt-5.6-sol@high": { "autoCompactWindow": 1000000 },
       "gpt-5.6-sol@xhigh": { "autoCompactWindow": 1000000 },
       "gpt-5.6-sol@max": { "autoCompactWindow": 1000000 }
     },
     "hooks": {
       "SessionStart": [{ "hooks": [
         { "type": "command", "command": "python \"$HOME/.claude/hooks/context_1m_guard.py\"" }
       ] }]
     }
   }
   ```

5. **새 세션을 시작하십시오.** Claude Code는 세션을 시작할 때 에이전트 정의와 `availableModels`를 읽습니다. 자동 압축 기준이 빠졌거나 100만 토큰보다 작으면 훅이 설정 파일을 백업한 뒤 값을 복구하고 세션에 알립니다. 다른 설정 파일을 쓰려면 `CONTEXT_GUARD_SETTINGS`에 파일 위치를 지정하십시오. `CLAUDE_CODE_AUTO_COMPACT_WINDOW`가 100만보다 작으면 설정 파일보다 우선하므로 Claude Code를 실행한 쪽에서 이 변수를 지우십시오.

- **Claude 앱(claude.ai)**: zip 안의 `install/claude-app-skill.zip`을 claude.ai의 스킬 업로드에 넣는다. 방법론 문서만 들어 있다.
- **웹(claude.ai/code)의 클라우드 환경**: 환경 설정에서 네트워크 비밀값을 하나 만드십시오. 호스트는 `chatgpt.com`, 헤더는 `Authorization`, 접두사는 `Bearer`이고, 값은 Codex나 ChatGPT 데스크톱 앱에 로그인한 PC의 `~/.codex/auth.json`에 있는 `tokens.access_token`입니다. 그리고 환경의 설치 스크립트에 `curl -fsSL https://raw.githubusercontent.com/115dkk/gpt-build-harness/main/cloud/setup.sh | bash` 한 줄을 넣으십시오. 세션에서 `gpt-check`로 토큰을 확인하십시오. `gpt-agent 작업서.md`는 ASTRA를 부릅니다. Daybreak를 대신 부를 때는 `-m daybreak`를, ASTRA2를 쓸 때는 `-m astra2`를 작업서 이름 앞에 넣으십시오. 토큰은 열흘 뒤 만료되니 그때 비밀값만 새 토큰으로 바꾸십시오. 자세한 것은 [cloud.md](references/cloud.md)에 있습니다.
- **Codex에는 설치하지 않는다.** Codex 위의 GPT가 지침 맨 위에서 'GPT를 잡부로 부리는 하네스'를 읽으면 자기 자신을 부리려 드는 혼란이 생긴다.

## 어디서 왔나

Qt 데스크톱 앱(Equalizer APO 에디터)의 한 조각을 Tauri 웹뷰로 포팅하는 토이에서 시작했고, 이후 Tauri 2 + Rust 안드로이드 앱의 백엔드 전부를 위임하며 실전에서 다듬었다. 2026-09-19에 자체 프록시와 런처를 ClaudeRipple로 갈아탔다. 밟은 함정은 [references/pitfalls.md](references/pitfalls.md)와 [references/legacy/harness-log.md](references/legacy/harness-log.md)에 있다.

## 라이선스

MIT. [LICENSE](LICENSE) 참조. 이 저장소는 방법론 문서이며, 구독과 라우터는 사용자가 준비한다.
