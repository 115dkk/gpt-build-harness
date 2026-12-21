> `references/cloud.md`의 한국어 역본입니다. 모델이 읽을 때 토큰이 훨씬 덜 드는 영어를 정본으로 삼으며, 한국어 역본은 저장소에만 두고 설치하지 않습니다.

# 클라우드 세션 (claude.ai/code)

Claude Code 클라우드 세션에서는 ClaudeRipple 라우터가 돌지 않고, 호스팅 환경이 세션의 API 연결을 관리합니다. 따라서 `Agent(gpt-worker)`, `Agent(astra-worker)`, `Agent(astra2-worker)`를 호출해도 GPT로 가지 않고, 아무 경고 없이 Claude 모델에서 돕니다. 클라우드 세션에서는 대신 `cloud/`의 도구 묶음을 씁니다. 하네스가 ClaudeRipple 이전에 쓰던 Anthropic-to-codex 프록시와, 각 GPT 작업을 그 프록시에 연결한 자식 `claude -p`로 실행하는 런처입니다.

## 인증 정보 하나, 열흘

환경은 ChatGPT 액세스 토큰을 **네트워크 시크릿**으로 보관합니다. 호스트는 `chatgpt.com`, 헤더는 `Authorization`, 접두사는 `Bearer`로 지정하십시오. 값은 Codex나 ChatGPT 데스크톱 앱에 로그인한 컴퓨터의 `~/.codex/auth.json`에서 `tokens.access_token`을 가져오십시오. Anthropic의 에이전트 프록시는 chatgpt.com으로 보내는 요청이 VM을 떠난 뒤 토큰을 추가하므로, VM 안의 파일에는 토큰을 저장하지 않습니다. 이 도구 묶음에는 갱신 토큰, id 토큰, 계정 id가 필요 없습니다.

2026-12-01에 클라우드 세션에서 측정했습니다. `Authorization` 헤더가 없는 요청, `Bearer placeholder`를 넣은 요청, 틀린 `chatgpt-account-id`를 넣은 요청이 모두 200을 반환했습니다. 에이전트 프록시는 클라이언트의 헤더를 덮어쓰며, 백엔드에는 워크스페이스 id를 보낼 필요가 없습니다. 따라서 프록시는 `GPT_PROXY_AUTH=none`으로 실행하고 두 헤더 모두 보내지 않습니다.

액세스 토큰의 유효 기간은 열흘입니다. `gpt-check`나 워커가 401 `token_expired`를 보고하면 시크릿에 새 토큰을 붙여 넣으십시오. 로그인한 컴퓨터에서 Codex를 한 번 실행하면 그 컴퓨터의 `auth.json`에 있는 토큰을 갱신합니다.

## 설치

환경의 설치 스크립트에 한 줄을 추가하십시오.

```
curl -fsSL https://raw.githubusercontent.com/115dkk/gpt-build-harness/main/cloud/setup.sh | bash
```

이 스크립트는 `/opt/gbh/gpt-proxy.mjs`, `/opt/gbh/gpt-agent`, `/opt/gbh/gpt-check`를 설치하고 두 명령의 링크를 `/usr/local/bin`에 만듭니다. 태그를 고정하려면 `bash` 앞에 `GBH_REF=<태그>`를 붙이십시오. Daybreak를 쓰려면 v1.3.0 이상이어야 합니다. 설치 스크립트는 raw.githubusercontent.com에 접속할 수 있어야 합니다. chatgpt.com에 시크릿을 등록하면 네트워크 제한 설정에 관계없이 그 호스트에 접속할 수 있습니다. 스크립트는 세션마다 실행하지 않고 환경 캐시를 다시 만들 때 실행합니다. 스크립트나 네트워크 설정을 바꾸면 캐시를 다시 만들며, 바꾸지 않아도 약 7일마다 다시 만듭니다.

## 자동 압축 기준을 100만 토큰으로 유지하는 법

`gpt-agent`는 Daybreak를 비롯한 모든 자식 프로세스에 `CLAUDE_CODE_AUTO_COMPACT_WINDOW=1000000`과 `CLAUDE_CODE_MAX_CONTEXT_TOKENS=1000000`을 지정합니다. 부모 세션의 설정은 바꾸지 않습니다.

`cloud/setup.sh`는 `~/.claude/settings.json`을 수정하거나 훅을 설치하지 않습니다. Claude Code가 이 파일을 읽는 환경이라면 저장소의 `tools/hooks/context_1m_guard.py`를 `~/.claude/hooks/`에 복사하십시오. 저장소 README의 예시에서 `autoCompactWindow`, `modelSettings`, `hooks.SessionStart` 항목을 가져와 기존 설정에 추가하고 다른 훅은 그대로 두십시오. `autoCompactWindow`는 최상위와 모델별 항목에 모두 `1000000`으로 지정하십시오. 대상은 Opus 5.6과 5.5, Mythos 5.2와 5.1, ASTRA, ASTRA2, Daybreak이며 `@high`, `@xhigh`, `@max`를 붙인 이름도 포함합니다. 훅 명령은 `python "$HOME/.claude/hooks/context_1m_guard.py"`입니다. 필요하면 `python` 대신 `python3`를 쓰십시오. 설정을 마치면 새 세션을 시작하십시오. 값이 빠졌거나 더 작으면 훅이 설정 파일을 백업한 뒤 값을 복구합니다. 환경 변수로 더 작은 값을 지정했다면 경고만 합니다.

## 워커 호출

SKILL.md의 작업서 규칙에 따라 작업서를 파일로 쓰고 Bash에서 `gpt-agent brief.md`를 실행하십시오. 기본 모델은 ASTRA이고 effort는 `high`입니다. 백엔드 구현, 프론트엔드 연결, 전문 지식이 필요한 구현, i18n 카탈로그와 감사를 맡습니다.

아래 예시에서 `-m daybreak`는 예비 워커를 직접 지정하는 옵션입니다. ASTRA가 작업 내용을 이유로 거절하거나 같은 백엔드 작업서로 두 번 실패했을 때만 그 작업서를 Daybreak에게 넘기십시오. ASTRA가 구현한 백엔드를 따로 검토할 때는 `gpt-agent -m daybreak -t Read review.md`로 검토만 맡기십시오. Daybreak에게 프론트엔드를 맡기지 마십시오. 런처는 모델을 자동으로 바꾸지 않습니다.

```
gpt-agent brief.md                      # ASTRA, high (기본)
gpt-agent -m astra -e xhigh brief.md    # ASTRA, effort 지정
gpt-agent --bash brief.md               # ASTRA가 직접 검사를 실행하게 하십시오
gpt-agent -m daybreak brief.md          # 백엔드 폴백, high
gpt-agent -m daybreak -t Read review.md # ASTRA가 만든 백엔드의 2차 의견
gpt-agent -m astra2 brief.md            # 막다른 길과 단일 지표 최적화만, xhigh
```

오래 걸리는 작업은 백그라운드로 실행하고 끝나면 출력을 읽으십시오. `-t`로 목록을 바꾸지 않으면 워커의 도구는 Read, Edit, Write, Grep, Glob, WebSearch, WebFetch입니다. `--bash`는 Bash를 추가하고, `GPT_AGENT_EXTRA_TOOLS`는 도구를 더 추가합니다. 프록시 하나가 모든 작업을 처리하므로 여러 작업을 나란히 실행할 수 있습니다. ASTRA2를 여럿 나란히 실행하고 그중 하나에 문샷 작업서를 주는 방식도 여기서 그대로 쓸 수 있습니다.

`gpt-agent`의 자식 프로세스는 일반 `claude -p`이므로 에이전트 파일의 지침을 받지 않습니다. 고쳐도 되는 파일, 해서는 안 되는 일, 보고 형식처럼 필요한 제약은 작업서에 적으십시오. ASTRA2에는 숫자로 정한 목표, 재는 명령, 기준선, 불변식도 적고 정석에서 벗어난 시도를 하라고 분명히 지시하십시오.

## 실패했을 때

- 먼저 `gpt-check`를 실행하십시오. `OK`가 나오면 인증 정보는 정상이며 문제는 다른 곳에 있습니다. 기본으로는 ASTRA에게 묻고, `gpt-check gpt-5.6-sol`은 Daybreak 권한까지 확인합니다.
- `-m daybreak`는 `gpt-5.6-sol`을 부르며, 프록시는 이 모델에만 `x-codex-cyber-access-program: daybreak_blue` 헤더를 붙입니다. 이때 로그에는 `->gpt-5.6-sol+daybreak_blue`가 남습니다. `+daybreak_blue`가 없는 줄은 이 키트보다 오래된 프록시가 남긴 것이므로, 그 프록시를 멈추고 `gpt-agent`가 새로 띄우게 하십시오. 403 `Daybreak isn't available for this model`이나 `... not authorized for this workspace`는 모델이나 계정의 Daybreak 권한이 없어졌다는 뜻입니다. `pitfalls_ko.md`를 보십시오.
- `gpt-check`나 워커가 401 `token_expired`를 반환하면 네트워크 시크릿을 갱신하십시오.
- 프록시 로그는 `/tmp/gpt-proxy-8788.log`입니다. 요청마다 `req model=... effort=...` 한 줄을 남기고, 호출이 실패하면 업스트림의 상태를 기록합니다.
- 백엔드의 400 응답에 모델 이름이 있으면 슬러그를 바꾸기 전에 Codex 버전부터 확인하십시오. 프록시는 기본적으로 `version` 헤더를 보내지 않습니다. ASTRA(`gpt-6.3-astra`)를 쓸 때 `GPT_CODEX_VERSION`을 지정한다면 0.177.1 이상으로 설정하십시오.
- 쿼터 소진(429 `usage_limit_reached`) 시 `gpt-agent`는 Opus로 대체 실행하지 않습니다. 같은 작업서를 Claude 서브에이전트에게 주십시오.
