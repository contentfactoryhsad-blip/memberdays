# memberdays 작업 규칙 (Claude Code 세션 공통)

**Memberdays 2027 빌더 — 박정준 책임이 관리하고, 두 사람이 함께 만드는 빌더.**
같은 GitHub·Claude 계정으로 여러 클라우드 세션(JungJun's cloud, sewon's cloud 등)과
로컬(커서 터미널의 Claude Code)에서 동시에 작업한다.
세션을 시작하면 이 파일과 `HANDOFF.md` 를 먼저 읽는다.

## 0. 지금 누가 무엇을 작업 중인가

- **박정준 책임: 로컬(커서 터미널)에서 영상 파트 작업 중.** `main` 에 직접 커밋·push 하고 있다.
  - 커밋 작성자: `박정준` (커밋 메시지는 주로 `Video: ...` 로 시작)
  - 영상 파트 파일: `public/lib/videoMode.js`, `lib/videoRender.ts`, `scripts/video/**`,
    `public/assets/memberdays/video/**`, `VIDEO-TEST-NOTES.md`
  - 함께 자주 바뀌는 파일: `public/builder-app.js`, `public/builder.css`, `public/lib/composite.js`, `server.ts`, `HANDOFF.md`

작업하는 곳은 세 군데다.

| 작업 위치 | 종류 | 커밋 작성자 | 브랜치 |
|---|---|---|---|
| 정준 로컬 (커서 터미널의 Claude Code) | 로컬 | `박정준` | 주로 `main` 직접 |
| JungJun's cloud | 클라우드 세션 | `Claude` | `claude/...` |
| Sewon's Cloud | 클라우드 세션 | `세원` | `claude/...` |

- **Sewon's Cloud 는 커밋 작성자를 `세원` 으로 남긴다.** 세원님은 4squad 계정에서 지금 계정으로 넘어와 작업한다.
  세션을 시작하면 (환경 이름이 Sewon's Cloud 이거나, 사용자가 세원이라고 하면) 커밋 전에 먼저 설정한다.
  컨테이너가 새로 뜨면 이 설정이 사라지므로 세션마다 다시 한다.

  ```bash
  git config user.name "세원"
  git config user.email "sewon@sewon"
  ```

- JungJun's cloud 는 커밋 작성자가 `Claude` 라서 커밋만 보고는 다른 클라우드와 구분이 안 될 수 있다.
  그래서 **클라우드 세션은 PR 설명 맨 위에 `작업 위치: <환경 이름>` 을 적는다**
  (환경 이름은 세션 정보에서 확인한다. 예: `작업 위치: Sewon's Cloud`).
- 다른 클라우드의 작업을 파악할 때는 열린 PR 의 `작업 위치` 줄과 바뀐 파일을 본다.
- 담당이나 작업 위치가 바뀌면 이 절을 고친다.

## 1. 수정은 memberdays 에만

- **수정·커밋·push·PR 은 `contentfactoryhsad-blip/memberdays` 에만 한다.**
- 다른 저장소는 모두 **참고용(읽기 전용)** 이다. 코드를 읽고 가져다 쓰는 것은 괜찮지만,
  그 저장소에는 파일 수정·커밋·브랜치 생성·push·PR·이슈 작성을 하지 않는다.
- 참고 저장소의 코드를 가져올 때는 memberdays 안에 복사해서 맞게 고친다. 참고 저장소 쪽은 그대로 둔다.
- 참고 저장소를 고쳐야 할 것 같으면 직접 고치지 말고 사용자에게 먼저 묻는다.

## 2. 참고 저장소는 필요할 때 받아서 본다

클라우드 환경에는 `memberdays` 만 등록한다. 사용자가 "트레이드인 참고해서 ○○ 해줘" 처럼 말하면,
그때 해당 저장소를 받아서(clone) 읽는다. 사용자는 별명으로 부를 수 있다.

| 사용자가 부르는 말 | 저장소 | 공개 여부 |
|---|---|---|
| 트레이드인, 트레이드인업 | `contentfactoryhsad-blip/trade-in-up-builder` | 공개 |
| 크리스마스, 크리스마스 빌더 | `contentfactoryhsad-blip/christmas-builder` | 공개 |
| 블프, BF, 블랙프라이데이 | `contentfactoryhsad-blip/lg-bf-builder` | 공개 |
| 빌더 허브, 허브 | `contentfactoryhsad-blip/builder-hub` | 공개 |
| 배너 스튜디오 | `contentfactoryhsad-blip/lge-d2c-banner-studio-v2` | 비공개 |

- 표에 없는 이름이면 계정의 저장소 목록에서 찾고, 비슷한 이름이 여러 개면 사용자에게 어느 것인지 묻는다.
- 공개 저장소는 읽기만 가능한 방식으로 받는다 (세션에 연결하지 않는다).
- 비공개 저장소는 세션에 연결해야 받을 수 있다. 연결해도 규칙 1 은 그대로 — 읽기만 한다.
- 큰 저장소(lg-bf-builder, trade-in-up-builder 는 수백 MB)는 `--depth 1` 로 받는다.
- 어떤 저장소의 어느 부분을 참고했는지 작업 설명(커밋·PR)에 적는다.

## 3. main 에 직접 push 하지 않는다

- `main` 에 push 하면 Railway 가 바로 실제 사이트(`lg-md-builder.lge-d2c.com`)에 배포한다.
- 클라우드 세션은 작업 브랜치(`claude/...`)에서 작업하고, push 한 뒤 **Draft PR** 로 올린다. merge 는 사용자가 한다.
- 로컬에서 박정준 책임이 직접 `main` 에 올리는 것은 담당자 판단이다. 이 경우에도 push 전에 4절의 확인은 한다.

## 4. 커밋·push 전에 "지금 누가 올리고 있는지" 먼저 확인한다

작업을 시작할 때, 그리고 **커밋·push 하기 직전마다** 아래를 확인한다.

```bash
git fetch origin
# 1) main 에 최근 누가 올렸나 (작성자·시각·메시지)
git log -10 origin/main --format='%h %an %ad %s' --date=format:'%m-%d %H:%M'
# 2) 내가 시작한 뒤 main 에 새로 들어온 것
git log --oneline HEAD..origin/main
# 3) 그 커밋들이 내 변경과 같은 파일을 건드렸나
git diff --name-only $(git merge-base HEAD origin/main) origin/main
git diff --name-only $(git merge-base HEAD origin/main) HEAD
# 4) 다른 세션의 작업 브랜치와 열린 PR
git branch -r --sort=-committerdate | head
gh api 'repos/contentfactoryhsad-blip/memberdays/pulls?state=open' --jq '.[] | "#\(.number) \(.head.ref) \(.title) | \(.body // "" | split("\n")[0])"'
```

판단 기준:

- **최근(대략 몇 시간 안) 박정준 책임의 커밋이 있고, 내 변경이 영상 파트 파일과 겹치면 → push 하지 말고 사용자에게 먼저 알린다.**
  누가 언제 어떤 파일을 올렸는지, 내 변경 중 어디가 겹치는지 보여주고 어떻게 할지 묻는다.
- 겹치지 않으면 → 최신 `main` 을 내 브랜치에 합치고(merge), 다시 확인한 뒤 push 한다.
- 다른 `claude/...` 브랜치나 열린 PR 이 같은 파일을 고치고 있으면 → 사용자에게 알리고, 먼저 merge 할 쪽을 정한 뒤 진행한다.
- 합칠 때 충돌이 나면 상대 쪽 변경을 지우지 않는다. 어느 쪽을 남길지 모르면 사용자에게 묻는다.
- PR 설명과 최종 보고에 "push 직전 확인 결과" 를 한 줄 적는다
  (예: `main 최신 커밋: 박정준 12-17 10:51 Video: ... — 겹치는 파일 없음`).

## 5. 여러 세션이 함께 작업할 때

- 작업 시작 전에 최신 `main` 을 받아서 시작한다.
- 다른 세션의 PR 이 먼저 merge 되면, 내 브랜치에 최신 `main` 을 합친 뒤 이어서 작업한다.
- 영상 파트는 박정준 책임 담당이다. 클라우드 세션에서 영상 파트 파일을 고쳐야 하면 먼저 사용자에게 묻는다.
- 같은 파일·같은 영상(data.json key)을 동시에 고치지 않도록, 맡은 범위 밖의 파일은 꼭 필요할 때만 고친다.
- 작업이 끝나면 `HANDOFF.md` 의 "지금까지 끝난 것 / 남은 것" 을 갱신한다.

## 6. 설명 방식

- 사용자에게는 한국어로, 쉬운 말로 설명한다 (git 용어는 짧게 풀어서).
- `source/` (AE 원본)는 git 에 없어서 클라우드에서는 쓸 수 없다. AE 렌더가 필요한 일은 사용자에게 알린다.
