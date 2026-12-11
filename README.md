# gpt-build-harness

OpenAI 모델 둘을 ChatGPT **구독 쿼터**로(별도 API 과금 없이) 잡부로 부리는 Claude Code 스킬. 백엔드는 Daybreak Blue가 짓고, 백엔드와 화면을 잇는 일과 i18n과 감사는 ASTRA가 한다. 화면은 Claude Opus 5.5가 그리고, 아키텍처와 설계 방향, 적용, 판정은 Claude가 쥔다.

1.0.0부터는 [ClaudeRipple](https://github.com/PBJ-2/clauderipple) 라우터를 쓴다. 모든 Claude Code 요청이 라우터를 거치므로, 어느 세션에서든 `Agent(gpt-worker)`와 `Agent(astra-worker)`를 부르기만 하면 된다.

## 무엇인가

| 일꾼 | 모델 | 맡는 일 | 부르는 법 |
|---|---|---|---|
| Daybreak Blue | `gpt-daybreak-blue` | 화면과 무관한 구현(서비스, 네이티브 코드, 스크립트, 빌드와 테스트 보조 코드)과 그 단위 테스트 | `Agent(gpt-worker)` |
| ASTRA | `gpt-6.3-astra` | 백엔드와 프론트엔드를 잇는 일, 순수 백엔드보다 지식이 더 드는 구현, i18n 카탈로그, 감사 | `Agent(astra-worker)` |
| ASTRA2 | `gpt-6.2-astra` | 막다른 길에서 괴상하지만 통하는 해법을 찾는 일, 속도나 메모리처럼 숫자 하나만 중요한 최적화. 평범한 작업에는 부르지 않는다 | `Agent(astra2-worker)` |
| Opus 5.5 | `claude-opus-5-5` | 화면 전부(프론트엔드를 처음 만드는 일 포함), GPT 쿼터가 바닥났을 때의 대타 | 메인 세션이 직접 하거나 Agent 도구에 `model: "opus"` |

ASTRA(6.3)의 버전 번호가 ASTRA2(6.2)보다 높은 데는 이유가 있습니다. 여러 해법을 시험하며 목표로 정한 수치를 개선하는 일은 계속 ASTRA2가 맡도록 6.2를 유지했습니다.

방법론은 [SKILL.md](SKILL.md)와 [references/](references/)에, 누구에게 무엇을 맡기는지는 [rules/gpt-workers.md](rules/gpt-workers.md)에 있다. 한국어로 읽으려면 각 문서의 `_ko` 짝을 본다.

- 라우터 배선과 호출이 안 될 때: [routing.md](references/routing.md) ([한국어](references/routing_ko.md))
- 검증된 함정: [pitfalls.md](references/pitfalls.md) ([한국어](references/pitfalls_ko.md))
- 웹(claude.ai/code)의 클라우드 세션: [cloud.md](references/cloud.md) ([한국어](references/cloud_ko.md))
- 위임 방침: [gpt-workers.md](rules/gpt-workers.md) ([한국어](rules/gpt-workers_ko.md))
- 워커 정의: [gpt-worker.md](agents/gpt-worker.md), [astra-worker.md](agents/astra-worker.md), [astra2-worker.md](agents/astra2-worker.md) (한국어는 각 파일의 `_ko` 짝)

## 1.1.0에서 바뀐 것

- **ASTRA2(`gpt-6.2-astra`)를 넣었다.** 평범한 작업에는 부르지 않고 두 경우에만 부른다. 정석적인 해법을 다 써 봤는데도 막혀서 괴상하지만 통하는 해법이 필요할 때, 그리고 반드시 더 최적화해야 하는 상황처럼 숫자 하나만 중요할 때다. 목표를 숫자로 주고 채점 방법을 정해 주면 그 점수를 기준으로 해법을 고친다. 보고가 횡설수설이라 사람과 직접 말을 섞게 하지 않고, Claude가 결과를 다시 재고 걸러서 옮긴다.
- **웹(claude.ai/code)에서도 돈다.** 클라우드 세션에는 라우터가 없으므로 [cloud/](cloud/)의 프록시와 bash 런처 `gpt-agent`로 GPT를 부른다. 필요한 자격 증명은 클라우드 환경의 네트워크 비밀값에 넣은 ChatGPT 액세스 토큰 하나뿐이고, 토큰 수명인 열흘 동안 그대로 돈다. 갱신 토큰도 계정 ID도 필요 없다.
- 프록시는 Codex 판 번호 헤더를 기본으로 보내지 않는다. 낡은 판을 대면 새 모델이 거절하기 때문이다. `auth.json`에 액세스 토큰만 있어도 계정 ID를 토큰 안에서 꺼내 쓴다.

## 1.0.0에서 바뀐 것

- **네 형태와 자체 도구를 모두 뺐다.** 오라클 릴레이(`gpt-relay.ps1`과 `gpt` 에이전트), 직접 워커(`gpt-agent.ps1`), 프록시(`gpt-proxy.mjs`)와 런처(`gpt-cc.ps1`), 메인 루프 형태가 없어졌다. 요청을 ChatGPT 백엔드로 보내는 일은 ClaudeRipple이 하고, 이 저장소에는 방법론 문서와 워커 정의, 위임 방침만 남았다.
- **ASTRA는 화면을 그리지 않는다(2026-09-25).** Opus 5.5가 더 잘 그리고 맨땅에서 프론트엔드를 만드는 일도 해내므로 화면은 Claude 쪽으로 옮겼다. ASTRA는 연결과 지식이 드는 구현, i18n 카탈로그, 감사를 맡는다. i18n을 ASTRA에 남긴 것은 카탈로그에서는 문장이 자연스러운지가 관건이고, 감성적이고 꾸민 문장을 걸러내는 데는 ASTRA가 더 알맞기 때문이다.
- **GPT 쿼터가 바닥나면 Opus 5.5로 돌린다.** 두 GPT 모델은 쿼터를 함께 쓰므로 한쪽이 429 `usage_limit_reached`로 실패하면 둘 다 막힌 것이다. 이때는 같은 워커를 같은 작업서로 부르되 `model: "opus"`를 더한다. 이 인자가 에이전트 정의의 `model:`보다 우선하므로 워커의 경계 지침은 그대로 남는다.
- 옛 문서(`setup.md`, `three-forms.md`, 릴레이 에이전트의 한국어 사본)는 [references/legacy/](references/legacy/)로 옮겼다.

## 방침 (2026-09-25 개정)

- **백엔드 구현은 시키지 않아도 워커에 맡긴다.** Claude가 설계와 작업서, 검토와 게이트를 쥐고 구현은 Daybreak가 한다. 해당하는 작업이면 Claude가 알아서 위임하고 그 사실만 한 줄로 알린다.
- **Daybreak는 프론트엔드에 쓰지 않는다.** 미감이 파멸적이라 사람이 쓸 수 없는 결과가 나온다.
- **아키텍처, 기획, CI/CD 설계는 Claude가 쥔다.** Daybreak는 전체 맥락을 한꺼번에 다루지 못한다. 인터페이스를 못박아 자기완결 작업서로 넘기고, 적용과 빌드, 테스트, 판정은 Claude가 한다. 워커의 자기 보고는 게이트가 아니다.
- **effort는 `high`가 기본이다.** 그 위로 `xhigh`와 `max`를 열어 두되 문제가 정말 어려울 때만 쓴다. `ultra`는 응답 엔드포인트가 받지 않으므로 라우터가 `max`로 낮춘다.
- **압축 지점은 모델마다 다르다.** Daybreak는 500k, ASTRA는 860k에서 압축하도록 라우터 설정의 `contextWindow`에 33,000을 더해 적는다(533000, 893000). 까닭은 [pitfalls.md](references/pitfalls.md)에 있다.
- 구판의 luna/sol/terra 티어표, effort 실측표, 프롬프트 A/B 배터리는 [references/legacy/](references/legacy/)에 보존만 해 두었다. 환각이 심해 지침으로서는 2026-08-19에 폐기했다.

## 문서 언어

**모델이 읽는 문서는 영어가 정본이다.** 스킬 문서와 에이전트 정의, 위임 방침은 세션마다 모델의 맥락에 올라가는데, 한국어는 같은 내용에 토큰이 훨씬 많이 든다. 그래서 설치되는 `SKILL.md`, `references/*.md`, `agents/*.md`, `rules/gpt-workers.md`는 영어로 둔다.

한국어 역본(`*_ko.md`)은 사람이 읽으라고 저장소에 나란히 남기고, 설치에는 넣지 않는다. 이 README는 사람이 읽는 문서라 한국어가 정본이다. `references/legacy/`에는 구판 기록을 보존하되 호출 예시에는 현재 ASTRA의 슬러그를 씁니다.

## 설치

1. **ClaudeRipple을 설치한다.** 방법은 [ClaudeRipple README](https://github.com/PBJ-2/clauderipple#install)를 따른다. 설치하면 `~/.claude/settings.json`에 `HTTPS_PROXY`와 `NODE_EXTRA_CA_CERTS`가 들어가고, 라우터가 상시 도는 서비스로 등록된다.
2. **라우터 설정(`~/.clauderipple/config.json`)에 ChatGPT 구독을 연결한다.** `borrow-codex`는 Codex나 ChatGPT 데스크톱 앱이 남긴 `~/.codex/auth.json`의 로그인을 빌려 쓴다.

   ```json
   {
     "providers": { "chatgpt": { "type": "chatgpt", "auth": "borrow-codex", "defaultEffort": "high" } },
     "direct": [{ "prefix": "gpt-", "provider": "chatgpt" }],
     "aliases": { "daybreak": "gpt-daybreak-blue", "astra": "gpt-6.3-astra", "astra2": "gpt-6.2-astra" },
     "cli": {
       "extraModels": [
         { "model": "gpt-daybreak-blue", "name": "Daybreak Blue", "contextWindow": 533000 },
         { "model": "gpt-6.3-astra", "name": "ASTRA", "contextWindow": 893000 },
         { "model": "gpt-6.2-astra", "name": "ASTRA2", "contextWindow": 893000 }
       ]
     }
   }
   ```

   위 예시처럼 `direct`로 `gpt-` 접두사를 지정하면 `providers.chatgpt.models`는 비워 둬도 됩니다. 이미 이 목록에 ASTRA를 등록했다면 해당 항목과 `aliases.astra`, `cli.extraModels`의 ASTRA 항목을 모두 `gpt-6.3-astra`로 바꾸십시오. ClaudeRipple은 `config.json`을 저장하면 설정을 다시 읽고 등록한 모델별로 에이전트 파일을 다시 만듭니다. 직접 작성한 `astra-worker.md`는 덮어쓰지 않으므로 파일 맨 위의 `model:`도 `gpt-6.3-astra@high`로 바꾸십시오.
3. **최신 [Releases](../../releases)에서 `gpt-build-harness-1.1.0.zip`을 받아 `install/install-claude-code.ps1`을 실행한다.** 스킬은 `~/.claude/skills/gpt-build-harness/`에, 워커 정의는 `~/.claude/agents/`에, 위임 방침은 `~/.claude/rules/gpt-workers.md`에 놓는다. 같은 이름의 파일이 있으면 `.bak-<시각>`으로 옮겨 둔 뒤 덮어쓴다.
4. **`~/.claude/settings.json`에 모델을 노출한다.** 스크립트가 끝에 아래 조각을 출력한다. `availableModels`에는 실제로 쓰는 `@effort` 형태를 빠짐없이 적어야 한다. 빠진 형태는 경고 없이 Claude 모델로 바뀌어 나간다.

   ```json
   "availableModels": [
     "opus", "sonnet", "haiku",
     "gpt-daybreak-blue", "gpt-daybreak-blue@high", "gpt-daybreak-blue@max",
     "gpt-6.3-astra", "gpt-6.3-astra@high", "gpt-6.3-astra@xhigh", "gpt-6.3-astra@max",
     "gpt-6.2-astra", "gpt-6.2-astra@xhigh", "gpt-6.2-astra@max"
   ],
   "modelPicker": {
     "options": [
       { "model": "gpt-daybreak-blue@high", "label": "Daybreak Blue · high", "behavesAs": "claude-opus-5" },
       { "model": "gpt-6.3-astra@high", "label": "ASTRA · high", "behavesAs": "claude-opus-5" }
     ]
   }
   ```

5. 새 세션을 연다. 에이전트 정의는 세션을 시작할 때 한 번만 읽힌다.

- **Claude 앱(claude.ai)**: zip 안의 `install/claude-app-skill.zip`을 claude.ai의 스킬 업로드에 넣는다. 방법론 문서만 들어 있다.
- **웹(claude.ai/code)의 클라우드 환경**: 환경 설정에서 네트워크 비밀값을 하나 만드십시오. 호스트는 `chatgpt.com`, 헤더는 `Authorization`, 접두사는 `Bearer`이고, 값은 Codex나 ChatGPT 데스크톱 앱에 로그인한 PC의 `~/.codex/auth.json`에 있는 `tokens.access_token`입니다. 그리고 환경의 설치 스크립트에 `curl -fsSL https://raw.githubusercontent.com/115dkk/gpt-build-harness/main/cloud/setup.sh | bash` 한 줄을 넣으십시오. 세션에서는 `gpt-check`가 토큰을 확인하고, `gpt-agent -m daybreak|astra|astra2 작업서.md`가 워커를 부릅니다. 토큰은 열흘 뒤 만료되니 그때 비밀값만 새 토큰으로 바꾸십시오. 자세한 것은 [cloud.md](references/cloud.md)에 있습니다.
- **Codex에는 설치하지 않는다.** Codex 위의 GPT가 지침 맨 위에서 'GPT를 잡부로 부리는 하네스'를 읽으면 자기 자신을 부리려 드는 혼란이 생긴다.

## 어디서 왔나

Qt 데스크톱 앱(Equalizer APO 에디터)의 한 조각을 Tauri 웹뷰로 포팅하는 토이에서 시작했고, 이후 Tauri 2 + Rust 안드로이드 앱의 백엔드 전부를 위임하며 실전에서 다듬었다. 2026-09-19에 자체 프록시와 런처를 ClaudeRipple로 갈아탔다. 밟은 함정은 [references/pitfalls.md](references/pitfalls.md)와 [references/legacy/harness-log.md](references/legacy/harness-log.md)에 있다.

## 라이선스

MIT. [LICENSE](LICENSE) 참조. 이 저장소는 방법론 문서이며, 구독과 라우터는 사용자가 준비한다.
