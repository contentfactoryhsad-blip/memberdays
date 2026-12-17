# memberdays 작업 규칙 (Claude Code 세션 공통)

이 저장소는 같은 계정의 여러 클라우드 세션(JungJun's cloud, sewon's cloud 등)과 로컬 터미널 Claude Code에서 함께 작업한다.
세션을 시작하면 이 파일과 `HANDOFF.md` 를 먼저 읽는다.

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
- 작업은 세션의 작업 브랜치(`claude/...`)에서 하고, push 한 뒤 **Draft PR** 로 올린다. merge 는 사용자가 한다.

## 4. 여러 세션이 함께 작업할 때

- 작업 시작 전에 최신 `main` 을 받아서 시작한다.
- 다른 세션의 PR 이 먼저 merge 되면, 내 브랜치에 최신 `main` 을 합친 뒤 이어서 작업한다.
- 같은 파일·같은 영상(data.json key)을 동시에 고치지 않도록, 맡은 범위 밖의 파일은 꼭 필요할 때만 고친다.
- 작업이 끝나면 `HANDOFF.md` 의 "지금까지 끝난 것 / 남은 것" 을 갱신한다.

## 5. 설명 방식

- 사용자에게는 한국어로, 쉬운 말로 설명한다 (git 용어는 짧게 풀어서).
- `source/` (AE 원본)는 git 에 없어서 클라우드에서는 쓸 수 없다. AE 렌더가 필요한 일은 사용자에게 알린다.
