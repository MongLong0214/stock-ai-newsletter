# TLI 상태·운영 SSOT

> **TLI의 현재 상태·운영·사건 이력에 대한 단일 진실 문서(single source of truth).**
> 맨땅 세션은 이 파일 하나로 현재 상태와 작업 진입점을 파악한다.
>
> **갱신 규칙**: 상태 변화·사건·계약 변경이 생기면 **새 파일을 만들지 말고 이 문서를 고치고**
> 아래 버전 이력에 한 줄을 추가한 뒤 커밋한다. 날짜 붙은 status 문서 생성은 금지 —
> 그 관행이 만든 3부작(07-07/07-14/07-22)을 이 문서가 흡수·대체했다.
> 세부 버전 관리는 git 이력이 담당한다 (`git log --follow docs/tli/SSOT.md`).

## 버전 이력

| 버전 | 날짜 | 요약 |
|---|---|---|
| v1 | 2026-07-07 | (흡수) 재구축 이전 상태·승격 로드맵 — 재구축으로 전면 대체됨 |
| v2 | 2026-07-14 | (흡수) 재구축 완료 선언, /themes P0 수정, 축적 국면 진입 |
| v3 | 2026-07-22 | (흡수) 제헌절 CI 사고, study lock, gta-v2 배선, B-Abl 활성화 |
| v4 | 2026-07-27 | 문서 통합 개시. PR #104(만기 SSOT)·#105(앵커 척도) 머지, study 시계 1주차 시작, master plan git 이동 |
| **v5** | **2026-07-29** | **Supabase egress 384% 초과 근본 수정** — 배치 feature 로더 per-theme 중복 로드 제거, 봇 방어 미들웨어, 뉴스 30일 보존 정리 |
| **v6** | **2026-09-01** | **검증되지 않은 유사 테마 표면 sunset** — 비교 UI만 숨기고 코드·API·파이프라인·데이터는 보존 |
| **v7** | **2026-09-02** | **전수 심층 리뷰(sol 적대 리뷰 포함) → P0 6건 + 기존 문제 2건(워치독 타임아웃·Clarity CSP)** — 8/10 origin false-clean 사건, origin universe fail-closed + `origin-eligibility-v2`, DataLab quota ledger/reuse/429 non-retry, 09:00 Vercel dispatch, legacy 예측 생성 중단, stale 정정(Pro·icn1·지연 실측) |
| **v8** | **2026-09-23** | **membership 전이 원자화** — 065 service-role RPC가 close와 대체 version append를 청크별 단일 트랜잭션으로 수행해 고아 이력을 방지; 같은 날 열고 다시 미관측된 매핑은 대체 행 0개의 close-only(system-time 정정) 전이로 처리 |
| **v9** | **2026-09-28** | **과거 점수 로딩 성능+정확성 수정: 테마별 최근 5건 RPC(066)** — 전체 이력 OFFSET 스캔의 8초 타임아웃(09-24 실패)과 `ORDER BY calculated_at`만 사용한 비고유 정렬의 페이지 경계 중복 692건·누락 692건(40테마 최근 5건 오류)을 해소. 새 RPC 결과 1,184행이 SQL 정답과 일치하여 해당 테마의 EMA/Bollinger/히스테리시스 입력이 설계된 최근 5건으로 바뀜 |
| **v10** | **2026-09-28** | **TLI 문서를 SSOT·master plan 두 개로 수렴 — runbook·README 유효 내용 이관, 나머지 삭제(git 이력 보존)** |
| **v11** | **2026-09-28** | **/themes 급상승 복구** — 랭킹 요약의 급상승 노이즈 필터가 앵커 척도 `raw_interest_avg`(7/27 사건 6 이후 전 테마)를 raw 임계값 4와 비교해 급상승이 항상 null이던 문제를 행별 `interest_scale` 기준 `getNoiseFloor`로 수정, 빈 구분선 제거 |
| **v12** | **2026-10-15** | **사건 10 — 일봉 공백 → Monday origin 반복 실패 + DataLab 한도 소진** — 평일 full run을 Vercel Cron 정시 dispatch(16:30/19:00 KST, intended_kst_date)로 이전하고 GitHub 평일 schedule 제거, TLI 일봉 단계를 run 맨 앞·확정 거래일 7일 range·무조건 실행으로 바꾸고 KOSPI 실패를 critical로 승격, prepare CRASH_ALERT 경로에 저장 후 best-effort 전종목 일봉 적재 추가, KOSPI 일봉 기준일 행 부재도 critical로 판정(마이그레이션 067 provenance 교정은 **보류 — Isaac 승인 대기, 별도 PR**) |
| **v13** | **2026-10-15** | **사건 10 남은 위험 ① 해소 — 평일 GitHub schedule 전면 제거** — 평일 news-only(`0 0 * * 1-6`)·Monday origin(`30 9 * * 1`)을 Vercel Cron(`/api/cron/tli-news`·`/tli-news/monday-origin`)으로 이전해 GitHub schedule은 일요일 full(`0 17 * * 6`) 하나만 남김. 7~9시간 지연된 news-only가 concurrency 슬롯을 점유하거나 대기 중인 16:30 full을 대체해 월요일 KOSPI 행이 18:00 cutoff 뒤에 생기는 경로가 사라짐 |
| **v14** | **2026-10-15** | **마이그레이션 067(KOSPI 종가 저장 시각 provenance) PR 오픈 — prod 미적용** — `stock_daily_prices.close_written_at`(nullable, 서버 `clock_timestamp()`를 트리거가 기록 — close/source/symbol/trade_date가 바뀔 때만 갱신, `created_at`은 UPDATE에서 고정, 호출자 지정값 무시) + `enroll_tli_origin` KOSPI 두 predicate를 `COALESCE(close_written_at, created_at) <= forecast_cutoff`로 교체(나머지 본문은 049와 동일). 실 PG17 리허설·sol 2라운드 통과. **prod 적용은 Isaac의 별도 명시 승인 후에만** 하며, Management API로 적용하면 `supabase_migrations.schema_migrations`에 `067` 추적 행도 함께 넣는다(059~065 관행) |
| **v15** | **2026-10-15** | **067의 두 P1 교정 — prod 미적용**: INSERT·close/source/식별자 변경은 재귀 큐잉을 막는 `DEFERRABLE INITIALLY DEFERRED` constraint trigger로 pre-commit 시각을 재기록하고, lookback은 전체 KOSPI 거래일의 21번째 날짜를 먼저 확정한 뒤 그 행의 cutoff provenance를 검사한다(늦은 중간 행으로 과거 날짜 대체 금지). COMMIT·5,000행 upsert 비교·정확 lookback 리허설을 확장했으며 PG17 실행은 오케스트레이터가 수행한다. **prod 적용은 Isaac 명시 승인 후**, Management API 적용 시 `supabase_migrations.schema_migrations`에 `067` 행도 삽입 |
| **v16** | **2026-10-15** | **067 재설계 — attested single-response KOSPI series, PR #225·prod 미적용**. v14/v15 trigger 설계는 **한 번도 prod에 적용되지 않았으며 폐기·대체**한다. `stock_daily_prices`는 변경하지 않는 가변 캐시로 남긴다. 한 KIS 응답의 날짜·종가 배열과 서버 SHA를 append-only series에 record하고, 별도 트랜잭션에서 이미 커밋된 행만 attest한다. enroll은 cutoff 이전 최신 attestation의 동일 응답 마지막/21번째 역순 원소와 series id/hash를 고정한다. full 0단계가 별도 KOSPI range 1콜 → record → attest를 실행하며 실패는 critical(종목 수집·후속 단계 계속). PG17 리허설은 오케스트레이터 실행 대상. **prod는 Isaac 명시 승인 후, 스키마 먼저 → 앱 나중**. Management API 적용 시 `supabase_migrations.schema_migrations`에 `('067', 'tli_kospi_series_attestation', '{}')` 행도 삽입 |
| **v17** | **2026-10-16** | **GT-B 라벨 일봉 조회 1,000행 잘림 수정** — full 0단계 수집 확대 후 10/06 기준일의 필요 일봉 1,294행이 PostgREST `max_rows=1000`에 잘려 KOSPI가 누락되고 만기 GT-B 717건이 pending으로 적체됨(run 38867652971). 기존 `fetchAllRows`와 `(symbol, trade_date)` 고유 정렬로 전체 일봉을 읽고, 같은 라벨 경로의 테마·비거래일 pending·gta-v2 manifest/child 무제한 조회에도 고유 정렬 페이지네이션을 적용함. GT-B `theme_stocks`·GT-A `interest_metrics` 배치 조회에 `id` 고유 정렬을 추가하고, 예측 채점용 GT-A `theme_labels` 조회도 `id` 정렬 `fetchAllRows`로 전체 페이지를 읽으며 페이지 오류 시 중단함 |
| **v18** | **2026-10-16** | **TLI 잔여 1,000행 잘림 수정** — 임계값 자동 튜닝은 최근 평가 최대 5,000행을 고유 정렬로 페이지 조회하고, prediction parity·noise/confidence 교정·baseline 보고서의 이력·피처 조회도 기존 `fetchAllRows`로 전체 페이지를 읽으며 조회 오류 시 중단함. parity·튜닝의 연관 배치 조회에 고유 `id` 정렬을 추가하고, 전수 검색에서 확인한 promotion gate 채점 이력·anchor 보고서 관심도·first-spike 보정 및 상태 백필 이력·v4 shadow run·shadow 전환 보고서·B-Abl origin 원천·옵티마이저 이력 덤프도 같은 방식으로 수정함(옵티마이저는 쿼리 배치당 최대 50,000행 유지). 1,000행 이후 데이터 반영·후속 페이지 실패 회귀 테스트 추가 |
| **v19** | **2026-11-02** | **사건 11 — gta-v2 past 결손 라벨 영구 pending → 10/12 origin ineligible** — DataLab이 0값 날짜(base 10/12)를 응답에서 생략해 past가 4개인 라벨 1건을 클라이언트는 run id를 붙여 `source_gap_sla`로 보냈으나 048 RPC는 past≠5를 grace와 무관하게 거부 → 10/26부터 매 run 실패, warning이라 무음. past 결손+grace 경과는 run id null(RPC의 미도착 경로)로 `source_gap_sla` 확정, grace 경과 라벨의 확정 실패는 critical로 승격. 마이그레이션 없음 |
| **v20** | **2026-12-30** | 현재 구성 종목·일자별 관측점수 비교, 테마별 검증 현황 도입. 상세 API와 SSR에서 연구 후보 제거. 2027년 휴장일 2건 보완. |
| **v21** | **2026-12-30** | 테마 비교 첫 화면을 점수 격차·역전·구성 차이로 개편. 현재 점수의 항목별 기여도 검산, 단일 테마 자동 짝, 단독 종목 검색, 전망 보류 시 중복 지표 제거. |
| **v22** | **2026-12-30** | 주간 연구 자료 자동 조립과 5거래일·과거 패턴 재검증. T+5 겹침 보정, 수집 품질 집계, 시점·근거가 불완전한 과거 사례의 노출 방지. |
| **v23** | **2026-12-30** | 주간 작업 최초 실행 중 과거 경로 조회 실패. 수집 ID와 관측값 분할 조회, 일시 장애 재시도, 테마 생애와 정점 근거 자동 집계. |
| **v24** | **2026-12-30** | 5거래일 관심도 상승을 대상으로 검증 가능한 주부터 매주 실제 M1을 임시 학습하고, 유사 사례 선택 효과를 동일 과거 주의 다른 테마와 대조한다. |
| **v25** | **2026-12-30** | 과거 패턴의 평가 값·통제 버전·정점 근거 불일치 차단. 운영 주간 검증 최초 성공. |
| **v26** | **2026-12-30** | 5거래일 관심도 세 방향을 별도 집계하고, 기간별 결측과 지연을 구분한다. M1 내부 학습 입력이 통째로 없을 때 다른 검증까지 멈추던 문제를 분리했다. |
| **v27** | **2026-12-30** | 테마 상세의 첫 화면을 검색 관심도 중심으로 바꿨다. 같은 테마의 과거 기록과 공개된 확률을 분리한다. |
| **v28** | **2026-12-30** | 헤더, 점수, 차트, 종목, 뉴스, 전망 등 테마 상세 화면 전체를 v26으로 복구했다. 검색 관심도 집계는 상세 API에 남겼다. |
| **v29** | **2026-12-30** | 상세의 5거래일 검색 관심도 카드에 세 방향 통계 추정을 추가했다. 정식 M1과 별도 검증·중지 조건을 둔다. |
| **v30** | **2026-12-30** | 자정부터 오전 수집 사이에 전망이 사라지는 문제를 수정했다. 거래일 오전 10시(한국시간)에 기준일을 전환한다. |

> v16 보완: KOSPI attestation 전용 조회는 요청 시작일~확정 기준일의 원본 응답에 무효 종가 행이 하나라도 있으면 record·attest 없이 critical(`indexFailed=true`)로 처리하되 기존 캐시·종목 수집은 계속한다.

## 문서 지도

| 문서 | 역할 | 갱신 |
|---|---|---|
| **이 문서** (`docs/tli/SSOT.md`) | 상태·운영·사건 이력 SSOT | 살아있음 — 변화 시 즉시 |
| [`docs/tli/scientific-rebuild-master-plan.md`](./scientific-rebuild-master-plan.md) | v3 과학 재구축 실행 계약 (**동결**) — Todo 1~17, estimand, 통계 기준 | 동결 — 수정 금지. 2026-07-27 `.omo/plans/`에서 git으로 이동 (SHA-256 `641228fc…76fa`, 바이트 동일) |
| `docs/evidence/` | 과학 증거 산출물 | 보존 |
| `docs/tli/db-vacuum-2026-07-29.sql` | DB VACUUM 실행 기록 | 보존 |

그 외 TLI 문서는 2026-09-28 삭제 — 필요 시 git 이력(삭제 직전 커밋)에서 복원.

과학적 주장·실행 기준은 master plan이 우선한다. 이 문서는 그 계약 아래의 **현재 위치**를 말한다.

---

## 0. 30초 요약 (2026-12-30 검증 현황, 개별 사건 수치는 당시 기준)

- **검증 현황**. 7/27부터 적격 20주 중 12/14까지 18주 성숙, 12/21·28은 관측 중이다. 8/10은 부적격이다. 입력 3,474건 중 확정 결과 3,461건, 원천 공백 13건이다. 확정 결과는 실제 예측을 짝지어 검증한 건수나 학습 완료 횟수와 다르다.
- **관측 비교**. `/themes/compare?ids=<UUID>,<UUID>`에서 2~5개 테마의 7·14·30일 점수를 KST 날짜로 맞춘다. 관측이 없는 날은 보간하지 않는다. 공통 종목은 현재 활성 매핑의 종목 코드 교집합이며 기준 테마와 공유하는 종목 수로 정렬한다. 둘 이상과 전체 교집합은 구분한다. 239개 활성 테마 중 233개에 하나 이상 겹치는 상대가 있다. 이 기능은 사건 8의 과거 사례 추천과 독립적이다.
- **비교 표시 조건**. `days=7|14|30`(기본 7)은 마지막 집계일로부터의 달력 일수다. 최근 30일 점수와 별도로 비교 시작점을 위한 최대 3일의 앞선 관측만 읽는다. 마지막 집계일이 모두 같고 KST 오늘~이틀 전이면 선두와 격차를 표시한다. 과거 날짜가 하나라도 비면 기간 전체의 순위 변화는 표시하지 않는다. 항목 기여도는 해당 행의 가중치 합·값 범위와 보정 전 `raw_score`를 검산한 뒤 표시한다. 순위·기간 변화는 보정 후 `score` 기준이고, 두 값의 차이는 펼친 항목별 표에서만 표시한다. 보정으로 우위가 뒤바뀌면 특정 항목을 원인으로 설명하지 않는다. 새 전망과 학습 결과가 섞이지 않는다.
- **진입과 결측**. 목록에서 바로 비교하면 2차전지와 가장 많이 겹치는 테마를, 상세에서 하나를 고르면 그 테마와 가장 많이 겹치는 상대를 연다. 여러 ID가 주어진 공유 링크나 겹치는 상대가 없는 경우에는 임의로 대체하지 않는다. 종목 미등록 테마가 있으면 공통·단독 여부를 추정하지 않는다.
- **검색 관심도**. 상세 API의 `attention`에서 제공하며 기존 상세 화면에는 표시하지 않는다. 키워드 버전 1인 네이버 데이터랩의 전 거래일까지 최근 5거래일 평균과 직전 5거래일 평균을 비교한다. 최근 30일의 같은 척도에서 10% 이상 증가·감소, 그 외 보합으로 요약한다. 하루에 절반 이상이 몰리고 그날을 빼면 증가하지 않은 경우와 마지막 날 방향이 크게 바뀐 경우를 따로 설명한다. 중복일·결측을 잇거나 기준 평균 0으로 나누지 않는다.
- **같은 테마의 과거 기록**. 최근 240일 중 7/27 척도 변경 이후의 앵커 값만 쓴다. 최근 두 기간의 판단이 앵커와 일치해야 한다. 그보다 앞선 기록을 뒤에서부터 5거래일씩 잘라 앞선 두 구간이 같은 방향이었던 직후 5거래일을 센다. 결과 기간끼리는 겹치지 않으나 독립 시행으로 간주하지 않는다. 5건 이상일 때만 과거 횟수를 반환한다. 다른 테마와의 패턴 매칭이나 예측 확률로 환산하지 않는다. 상세 API에는 앵커 값과 장기 원본을 내보내지 않는다.
- **5거래일 관심도 전망**. 2026-12-30 운영자 요청으로 상세 카드에서 검색만 쓰는 통계 추정판을 제공한다. 정식 스냅샷이 없는 경우에만 `/api/tli/search-outlook?themeId=…`을 읽는다. 표시된 ‘통계 추정’은 여러 설정을 비교한 과거 재현 결과에 근거하며, 별도 실전 검증을 통과했다는 주장을 하지 않는다. 이 제품 범위 변경은 master plan의 검증 전 확률 비공개 방침과 차이가 있다. 정식 M1 공개·승격·예측 원장, 실험 자격과 L4 기준은 그대로다. 공개 스냅샷, 명시적 보류 및 조회 오류를 덮지 않는다. 과거 사례 횟수를 확률로 쓰지 않는다.
  - **계산 범위**. 거래일 오전 10시(KST)부터 오늘을 기준일 T로 사용한다. 그 전에는 오늘을 첫날로 포함하는 직전 거래일의 전망과 원래 기간을 유지한다. 휴장일에는 마지막 거래일이 기준이다. 전환 후 입력이 없으면 이전 확률을 재사용하지 않는다. T−20~T−1의 한 응답 안에서 최근 5일과 직전 5일·15일, 끝부분 변화 및 변동성을 구한다. T−4~T 평균 대비 T+1~T+5 평균의 10% 이상 증가·10% 미만 변동·10% 이상 감소가 목표다. 최신 적격 주와 검색어 해시·버전이 일치하는 활성 테마에만 제공한다. 불완전한 입력을 보간하지 않는다. 표시 합이 100%가 되도록 배분한 뒤 50%를 넘을 때만 방향을 요약한다.
  - **자동 갱신**. 요청 시 현행 연구의 성숙한 적격 주 최대 26개에서 정확히 연결된 확정 gta-v2만 쓴다. 늦어도 T일 18시까지 확인한 자료로 다항 로지스틱 회귀를 적합한다. 과도한 급등락을 제한하기 위해 학습 자료 내에서 표준화한 특성값을 ±1.5로 제한한다. 학습 결과는 기준일별 6시간, 일별 계산은 5분, 개별 응답은 CDN에서 최대 10분 단위로 재검토된다. 수집 또는 연구 테이블에 쓰지 않으며 별도 배치가 필요 없다.
  - **추정 중지 조건**. 최신 적격 주가 20거래일보다 오래되거나, 최근 8회 각각 당시 확인된 학습 주가 4개 미만이거나, 총 시험 사례가 800건 미만이면 중지한다. 당시 학습 비율을 기준으로 세 방향 합산 Brier와 상승 Brier가 모두 개선되고, 세 방향 오차가 8회 중 5회 이상 작고, 각 방향 10구간 ECE가 모두 0.10 이하여야 한다. 공개용 정식 모델의 승인 기준으로 사용할 수 없다.
  - **최초 점검**. 2026-12-30 기준 18주 3,461건으로 239개 중 191개에 입력이 있었다. 최근 8주 재현에서 1,535건 중 최빈 방향 일치 895건, 단순 학습 비율 756건이다. 주중 추가 복원은 68일·12,949건이며 목표 기간·테마가 겹친다. 설정 선택에 사용한 자료여서 독립 시험은 아니다. 운영 성능은 별도 관찰이 필요하다.
- **공개 경계**. 공개 비교 API의 과거 유사도는 항상 null, 공개 상세의 comparisons는 빈 배열이다. `/api/tli/readiness`는 한 연구의 적격·성숙 기준 주에 정확히 연결된 테마별 확정 주 수와 최근 입력 상태만 노출한다. 예측, 결과값, 입력 원문, 내부 식별자는 반환하지 않는다. 공개 판단과 자동 승격에 사용하지 않는다. 목록·비교 API의 미관측 점수와 기준일은 null이며, 실제 0점과 구분한다.
- **최근 입력**. 12/28 운영 자료에서 239개 중 221개가 주간 입력에 포함됐다. 이 중 191개는 사용 가능하고 30개는 검색량 이력 요건 미달이다. 누락값을 0으로 채우거나 현시점 구성으로 과거를 복원하지 않는다.
- **일정**. 2027년 5/3과 7/19도 휴장이다. 변경 근거는 [국내 증시 휴장 안내](https://p.tossinvest.com/ko/post?category=52&id=27310&type=notice)이며 실제 라벨 판정에는 관측한 거래일을 쓴다.
- **clean 판정은 CI 그린이 아니라 `origin-eligibility-v2`(§2)다.** roster 기준 usable coverage ≥70% + expected ⊆ roster + (성숙 후) label accounting 100%·source-gap ≤1%. 판정은 `tli_study_origin_eligibility`(append-only)에 기록되고 dataset/평가기는 eligible origin만 읽는다(판정 없는 origin도 제외 — fail-closed).
- **DataLab 1,000/일 한도 운영**: 1 full run = 299 요청. 09:00 Vercel dispatch(`/api/cron/tli-datalab` → `datalab-only`)가 먼저 수집하고 이후 run은 동일 요청을 **재사용**한다(9/2 실측 2회차: 재사용 267 / 재요청 32 — 재요청분은 DataLab에 직전 거래일 데이터가 아직 없는 저볼륨 테마로, 신선도 하한 미달분만 다시 받는 정상 동작). DB ledger 상한 900(env로 낮출 수만 있음), 429는 그 요청을 재시도하지 않고 실패로 기록한다(루프는 계속되며 총량은 ledger가 막는다). **수동 full dispatch는 기본 reuse — `datalab_refresh=force`는 남은 한도 확인 후에만.**
- **TLI v3 재구축 = 완료·배포·축적 국면.** 정식 `/api/tli/predictions`는 검증된 champion cycle 전까지 **의도적 empty** (`dataSource:"none"` = 정상). 승격/노출 플래그(`TLI_M1_PROMOTION_ENABLED`·`TLI_M1_REGISTRATION_ENABLED`·`TLI_PREDICTIONS_V3_EXPOSURE_ENABLED`) 전부 미설정 유지.
- **gta-v2 foundation 라벨(step 4.15)·B-Abl phase 수집(step 6.5) 가동 중.** origin·라벨·B-Abl이 매일 자동 축적된다.
- **점수는 anchor 척도로 전환됨** (PR #105, 7/27 머지) — 2026-07-07 앵커 투입이 일으킨 raw_value 스케일 붕괴의 근본 수정. 점수 p50 43→58 전망, visibleThemes 회복 예상.
- **예측 채점 만기 기준 SSOT 통일 + 비거래일 고아 자기치유** (PR #104, 7/27 머지) — 만기 미채점 609→185로 적체 게이트 통과 예상.
- **legacy `theme_predictions_v3` 신규 행 생성 중단**(9/2): champion/challenger가 invalidated/blocked면 행을 만들지 않는다. watchlist canary는 containment(challenger 부재·invalidated·blocked)나 stale 예측이면 리포트 대신 `blocked` JSON + exit 2를 남긴다(실E2E에서 challenger 행 자체가 없어 크래시하던 것을 교정). parity는 0건이어도 정상 JSON + exit 2 warning이며 blocked 아티팩트를 만들지 않는다. 공개 서빙은 scientific 뷰만 읽어 UI 영향 0.
- **인프라 현재값**: Supabase **Pro**(사건 7 당시 Free), DB 약 1.13GB(append-only 단조 증가 — 월간 증가율 P1), Vercel 리전 **`icn1`**(사건 7의 `sin1`은 `99ead71`에서 복귀), GitHub 스케줄 지연 실측 **2~10시간**(자정 spillover 3회 관측). Bot Protection Challenge는 curl류만 걸리고 Googlebot 통과(GSC 실측 9/2).
- **작업 규칙**: TLI 작업 전 master plan Read. 조기 승격·노출 우회는 어떤 이유로도 금지. 코드 변경 위임 정책은 `~/.claude/CLAUDE.md`.

## 1. 무엇을 예측하는가 (estimand 요약)

시점 t 한국 거래일 장마감 후, 그 시점까지 이용 가능했던 데이터만으로 **향후 5거래일 관심도 상승확률** `P(future5_mean / past5_mean ≥ 1.10)`을 예측한다. 가격·수익·투자알파가 아니다(GT-B는 별도, 미착수). denominator 계약은 정확히 `past_mean > 0`, y = `1[ratio ≥ 1.10]`, scale-invariant. 전체 계약은 master plan 참조.

**성숙도 사다리**: L2(누수 없는 retrospective) → L3(전향 16주+ 효능) → L4(제한 공개). 현재 L2 인프라 완비 + 축적 중. L3/L4는 신호가 실제로 존재해야만 도달 — 기준을 바꿔 성공으로 만들지 않는다.

## 2. 축적 시계 — 현재 위치와 캘린더

| 날짜 | origin | usable | study 귀속 | 비고 |
|---|---|---|---|---|
| 2026-07-13 | ✅ | 0 (전량 abstain) | ✗ | 수집 미성숙기. gta-v2 전량 excluded 확정 |
| 2026-07-20 | ✅ | 198 (final 197) | ✗ | 첫 실질 origin. universal 축적 전용 |
| 2026-07-27 | ✅ | 197/221 | **✅ #1** | eligible |
| 2026-08-03 | ✅ | 196/220 | **✅ #2** | eligible |
| **2026-08-10** | ✅(퇴화) | **30/220** | **✗ ineligible** | **사건 9** — 크론 지연으로 수집이 18:00 cutoff에 걸쳐 universe가 30으로 붕괴. manifest·라벨은 보존, study 시계에서만 제외 |
| 2026-08-17 (월) | 스킵 | — | — | 광복절 대체휴일 (`isTradingMonday` 자동 스킵) |
| 2026-08-24 | ✅ | 195/222 | **✅ #3** | eligible |
| 2026-08-31 | ✅ | 194/220 | **✅ #4** | 9/8 확정 193건 |
| 2026-09-07 ~ 09-28 | ✅ | 주당 186~193 | **✅ #5~8** | 성숙·적격 |
| 2026-10-12 ~ 12-14 | ✅ | 주당 191~194 | **✅ #9~18** | 성숙·적격 |
| 2026-12-21, 12-28 | ✅ | 각각 191/221 | 잠정 #19, #20 | 성숙 후 재판정 |
| 2026-10-05 (월) | 스킵 | — | — | 개천절 대체휴일 — 동일 |
| 2027-02-08 (월) | 스킵 | — | — | 설날 연휴 |
| ~2027-02-15 | — | — | #26 | 26 clean origin 도달 예상 (8/10 제외 반영) |

이후: Todo 16 candidate cycle(사전등록·전향 최소 16주) → L3 판정(~2027 중반) → L4 canary 4주.

- lock은 소급 불가(`locked_at < first_origin_date` RPC 강제) — 7/13·7/20은 universal 축적 전용.
- **"clean" = `origin-eligibility-v2` eligible** (`scripts/tli/origins/origin-eligibility.ts`, 9/2 도입 — 사건 9). 판정 기준(outcome 비참조): ① roster(cutoff 이전 7일 내 complete single-theme DataLab run을 가진 테마, RPC `tli_origin_roster`) 대비 **usable coverage ≥70%** ② expected ⊆ roster ③ 성숙 후(horizon 5 + grace 3 거래일) expected 전 테마 label terminal(final/excluded) 100% + `source_gap_sla` ≤1%. 성숙 기준은 라벨 finalizer와 같은 함수·같은 시각이다 — KOSPI 실측에서 파생한 `deriveGtAV2Windows().graceDeadline`(horizon 뒤 3번째 거래일 **18:00 KST**). 판정은 `tli_study_origin_eligibility`에 append-only 기록, `tli_study_origin_eligibility_latest` 뷰가 최신값. dataset loader·평가기 origin schedule은 **eligible만** 읽고, 판정 행이 없는 origin도 제외한다(fail-closed). 파이프라인 6.6단계가 매 run **pending 범위**(판정 없음·미성숙·직전 ineligible·이번 origin)를 재평가하므로 라벨이 뒤늦게 완결되면 ineligible이 eligible로 회복된다. 심각도는 평가기 판정을 따른다 — 최근 7일 내 origin의 ineligible만 critical, 과거 origin의 최초 기록은 warning. **CI 그린 ≠ 시계 유지** — 이 판정이 시계다.
- study 계약: id `8c7144f8-f685-4838-8bdc-251f1716e602`, babl_algorithm_version `comparison-v4-shadow-v1`, evidence `docs/evidence/tli-v3-scientific-rebuild/studies/8c7144f8-…/`. **contract_version UNIQUE — 재발행 불가.**

## 3. 운영 파이프라인

`collect-and-score` 모드: `full` / `news-only` / `datalab-only`(9/2 신설 — DataLab interest·forecast만 수집 후 종료, 09:00 Vercel dispatch 전용).

`full` 모드 단계:

```
0 KIS 일봉(테마 종목+KOSPI, 최근 확정 7거래일 range) + KOSPI 단일 range 응답 record → 별도 RPC attest (067 스키마 적용 후 앱 배포, 둘 중 실패=critical; v16)
→ 1 DataLab 수집 → 2 뉴스 수집 → 3 종목 수집/활성화 → 3.5 교정
→ 4 점수 계산(anchor 척도) → 4.1 GT 라벨(legacy v1) → 4.15 gta-v2 foundation 라벨
→ 4.25 phase0 analog materialization → 4.5 임계값 튜닝 → 5 비교 분석
→ 6 예측 스냅샷(비거래일 스킵; legacy v3는 containment면 생성 중단) → 6.5 B-Abl phase 스냅샷 → 6.6 Monday origin manifest + origin-eligibility-v2 판정
→ 7 예측 평가(만기 SSOT) → 8 비교 검증 → 9 IndexNow
→ [사후 gate] prediction-parity · watchlist-canary (exit 3만 workflow fail)
```

**크론** (`.github/workflows/tli-collect-data.yml`, UTC — GitHub 스케줄 지연 실측 **2~10시간**, 자정 spillover 관측 8/27·8/28·8/31, 10/5~10/15는 평일 full이 **매일 7~9시간** 밀려 KST 자정을 넘김(사건 10). cutoff 민감 소스와 평일 run은 GitHub cron에 맡기지 않는다 — v13부터 평일 GitHub schedule은 **0개**이고 `schedule` 이벤트는 일요일 full(`0 17 * * 6`)에서만 발생한다):

| cron | KST | 역할 |
|---|---|---|
| **Vercel** `0 0 * * 1-6` → `/api/cron/tli-datalab` | 월~토 09:00 | **DataLab 선수집** — `workflow_dispatch(mode=datalab-only, intended_kst_date, run_key)`. 사전 완료 판정은 두지 않는다(부분 완료를 완료로 오판하면 선수집이 통째로 사라진다). 중복은 재사용과 workflow concurrency가 막는다 |
| **Vercel** `30 7 * * 1-5` → `/api/cron/tli-full` | 평일 16:30 | full 수집+점수 (`run_key=full-1630:<date>`). 0단계 일봉이 16:35경 KOSPI 확정 종가를 월 18:00 cutoff 전에 적재. DataLab은 09:00분 재사용, 신선도 미달분만 재요청 |
| **Vercel** `0 10 * * 1-5` → `/api/cron/tli-full/backup` | 평일 19:00 | full 이중화 (`full-1900:<date>`) — 월요일엔 18:00 cutoff 이후 origin 생성 담당. 요청은 대부분 재사용 |
| **Vercel** `0 0 * * 1-6` → `/api/cron/tli-news` | 월~토 09:00 | **news 수집** (+origin backfill) — `workflow_dispatch(mode=news-only, intended_kst_date, run_key=news-0900:<date>)`. 09:00~10:00 KST 창 밖의 지연 발화는 dispatch 자체를 건너뛴다. v13 이전엔 GitHub schedule |
| **Vercel** `30 9 * * 1` → `/api/cron/tli-news/monday-origin` | 월 18:30 | **Monday origin 생성 시도** — `mode=news-only`, `run_key=origin-1830:<date>`. dispatch는 18:30~19:00 KST 창 안에서만 나간다(지연 발화는 건너뜀). 대기 중 19:00 backup full에 대체되거나 실패하면 19:00 full(0단계 일봉 + 6.6단계 origin)이 origin manifest 생성을 **시도**한다(full은 DataLab 등 수집 단계 치명 실패 시 분석 단계의 origin을 건너뛰므로 보장은 아니다). 단 KOSPI 행이 18:00 cutoff 뒤에 처음 저장됐다면 manifest는 생기지만 049 enroll은 거부된다(fail-closed) |
| GitHub `0 17 * * 6` | 일 02:00 | 주말 full (테마 발견 슬롯 — 비거래일 예측 스냅샷은 스킵됨). 지연이 무해해 GitHub에 남김 — **유일한 GitHub schedule** |

`tli-weekly-learn.yml`은 토 21:00 UTC(일 06:00 KST)에 기존 실험 상태를 확인하고 읽기 전용 주간 검증을 실행한다. 주간 검증 워크플로, 입력 조립, 평가 코드가 `main`에 반영될 때도 같은 검증을 한다. 두 경로 모두 DB에 쓰지 않는다.

**매주 자동으로 확인하는 항목**

1. 기본 `inspect`에서 연구 원본 `8c7144f8-f685-4838-8bdc-251f1716e602`과 DB의 연구·라벨·특징 SHA를 대조한다. 재구성 시각 이전의 마지막 `origin-eligibility-v2` 판정이 성숙·적격인 주만 읽는다. `tli-dataset-manifest-v2`에 판정 규칙과 원천 완료 조건을 기록한다. 기준 주와 데이터 해시를 조립 전후 두 번 읽고, 누락·중복·변경 시 오류로 끝낸다. 수집 요청이나 새 원천 기록은 만들지 않는다. 각 일자 입력 상태는 수집 로그의 `forecastCoverage`에 완전·일부 누락·지연·빈 응답·검색어 없음·반올림으로 변동 소실 건수로 남긴다.
2. 주마다 동일한 확정 결과에 최근 10일 추세를 쓴 단순 모형 두 개(정수와 응답 내 정규화 소수)를 대조한다. 당시 확정 결과만 쓴다. 소수점 실험은 동결된 f1의 정수 입력과 분리한다. 별도로 직전 20거래일의 관심도 모양이 유사한 다른 테마를 기준 주별·테마별 한 번씩 5개 뽑는다. 후보의 이후 20거래일이 질의 전에 모두 관측됐고 당시 적격인 경우만 쓴다. 5·10·20일 상관과 20일 내 최고점 ±2일 적중을 같은 기준 주의 다른 테마를 균등 추출한 기대값과 대조한다. 동일 키워드·epoch의 한 응답을 사용한다. 주간 탐색 지표는 전체 생애의 정점 검증이나 공개 요건을 대체하지 않는다.
3. 13번째 기준 주인 11/9의 T+5가 11/16이다. 동결 계획대로 11/16부터 평가하면 엄격한 날짜 분리 후 학습 12주, 내부 검증 K=4로 첫 평가가 영구 불가능하다. **회고 연구용 일정 보정** `study-walk-forward-split-v2-calendar-t5`는 결과를 보기 전에 거래 달력으로 13번째 기준 주의 T+5를 지난 첫 주(11/23)부터 모든 기준 주를 평가한다. 11/16은 이후 학습 후보로 보존한다. 겹치지 않는 일정은 v1 그대로다. 모델과 단계별 기준 모형에서 동일한 일정을 재검산한다. 26주 이상, 별도 평가 13주 이상(현 일정은 총 27주 필요), 실제 비교 가능 800건·양성 100건 이상일 때만 전체 오프라인 모델 검증과 검정력 계산을 실행한다.
   - 그 전에도 평가 가능한 주부터 당시 이용할 수 있던 입력과 확정 결과만으로 매주 M1 학습을 재현한다. 전체 평가와 같은 특징·정렬·학습 행, 내부 시점 분리, Python 학습 코드와 TypeScript 확률 계산을 쓴다. 단계별 기준 모형과 날짜·건수·양성이 일치하는지 확인한다. 실행 후 학습 파일을 삭제하고 주별·전체 확률 오차와 비교 건수만 남긴다. 평가 요건이 갖춰지면 전체 검증으로 전환해 중복 학습을 피한다.
   - 같은 평가 주에 5거래일 상승을 맞히는 데 과거 20일 모양이 도움이 되는지도 측정한다. 이미 20일 경로와 5일 결과가 확인된 과거 사례 5개의 상승 횟수에 0.5를 더해 6으로 나눈다. 대조군은 선택된 과거 주마다 질의 테마를 뺀 모집단에서 하나씩 독립 추출할 때의 기대 오차와, 같은 주별 상승률에 같은 보정을 적용한 오차다. 평가 대상의 이후 20거래일은 이 계산에 필요 없다.
4. 20일 경로는 해당 주에 고정된 키워드 해시를 48개씩, 일치한 수집 ID의 관측값을 40개 ID씩 조회한다. 동일 키워드의 첫 완료 응답을 고정한다. 결측을 더 나중 응답으로 보충하거나 응답 간 척도를 섞지 않는다. 네트워크 장애·일시적 DB 오류는 해당 읽기만 최대 세 번 시도한다. 응답 원문 대신 조회 단계와 오류 코드를 남긴다.
5. 과거 사례는 생애 종료, 양쪽 경계 실측, 완료 라벨·정점·시점 일치, 승격 적격을 각각 집계한다. 같은 테마에 여러 건이 있을 수 있으므로 일치 사례의 고유 테마 수도 확인한다. 결과는 실행일 기준 재고이며 과거 특정 시점의 검증 자료로 쓰지 않는다. 공개 경로도 양쪽 경계와 라벨을 실측으로 확인하고 정점과 근거가 동일해야 한다.
6. `tli-weekly-replay.json`과 작업 요약에는 집계만 저장한다. 실험 진행 중이거나 보류 상태면 재평가를 중단한다. 표본이 모자라면 부족한 조건을 남기고 다음 주에 다시 확인한다. 사전등록된 후보의 효능 점검, 판정 기록, 자동 등록·승격·공개에는 연결하지 않는다. 연구용 재현 ID와 일정 해시는 정식 사전등록 자료가 아니다. 동결 원본은 유지하며 변경된 분할 규칙은 정식 연구에 쓰기 전에 별도 규약으로 명시해야 한다. 공개 전에는 기존 Todo 16·17을 모두 충족해야 한다.

**운영 주간 검증 첫 성공** [52674753739](https://github.com/MongLong0214/stock-ai-newsletter/actions/runs/52674753739). 12/14까지 적격 18주 3,461건. 시간 순으로 분리한 평가 4주 765건, 상승 187건. 단계 입력 냉각 1,293건, 결측 2,168건, 상승 0건이다. 이후 20거래일 첫 응답에서 유효 2,477건, 불완전 602건, 대기 382건이었다. 종료 구간 25건 중 양쪽 경계를 실측한 구간은 24건, 정점까지 일치하고 승격 적격인 구간은 2개 테마 2건이다. 이 수치는 사전 학습 도입 전 집계다.

[12/30 자동 실행](https://github.com/MongLong0214/stock-ai-newsletter/actions/runs/52679437292)에서 18개 적격 성숙 주, 검증 4주 765건(상승 187, 유지 384, 하락 194)을 확인했다. 세 방향 오차는 조건부 0.56952, 전체 기준 0.62462로 4주 모두 감소했다. 다른 테마 유사 사례 5개의 상승 확률 오차는 0.21493으로 같은 주 무작위 5개 0.21062보다 컸다. 이는 중간 진단이며 공개 승격 근거로 쓰지 않는다.

**주간 검증 v26**. [실제 학습 첫 시도](https://github.com/MongLong0214/stock-ai-newsletter/actions/runs/52676770978)에서 11/23의 13주 2,503건 학습이 중단됐다. 초기 9개 적격 주에는 단계 입력이 통째로 없어 외부 학습 자료에 일부 관측이 있어도 내부 검증 훈련 구간에는 관측이 없다. 원래 M1 일정은 이 경우 계속 차단한다. 모든 내부 훈련과 바깥 훈련에서 각 입력을 하나 이상 관측한 최초 주부터 별도 연습을 시작한다. 그 뒤 실패하는 주는 건너뛰지 않는다. 미관측 입력을 임의로 대체하지 않는다. 기준 모형도 같은 주와 같은 행에서 비교한다. 이 연습은 정식 실험의 일정·요건·판정을 변경하지 않는다.

- 세 방향 진단은 같은 검증 표본에서 원래의 상승 라벨(5거래일 평균 +10% 이상)을 그대로 유지하고, 나머지를 저장된 로그 비율이 log(0.90) 이하인 하락과 그 사이인 유지로 나눈다. 동일 응답 내 T−10~−6 대비 T−5~−1 흐름에 따른 과거 빈도를 전체 빈도 20건만큼 수축한 값과 전체 빈도를 비교한다. 분모가 0인 경우 전체 빈도를 쓴다. 평가 시점 전에 확정된 정답만 훈련에 쓰며 세 범주 제곱오차 합의 평균은 이진 점수와 직접 비교하지 않는다. 개별 테마 확률은 게시하지 않는다.
- 첫 20거래일 응답의 끝부분만 비면 같은 키워드·기간의 최초 완전한 별도 응답을 실제 도착 시각에 쓴 결과를 추가로 보고한다. 중간 결측, 서로 다른 척도·버전은 이어 붙이지 않는다. 원래 첫 응답 점수는 유지한다. 단계 결측은 입력에 고정된 이유를 합산한다. 종료 구간은 양 경계가 관측된 후의 첫 제외 사유를 건별로 한 번만 집계한다.

**과거 패턴 공개 전 확인**. 다섯 개 사례의 실측 시작일·정점일·종료일로 정점까지 걸린 일수와 전체 기간을 검산한다. 관측된 하락폭 0과 결측을 구분하고 비교 대상보다 짧은 구간을 제외한다. 같은 사례의 가중치로 지니계수·최대 비중·품질을 다시 계산해 기록과 대조한다. 공개 평가에 유효하지 않은 표본 수·오차·가중치가 하나라도 있으면 정상 행이 충분해도 전환을 추천하지 않는다. 운영 버전과 복구 버전은 모두 유효하고 서로 달라야 한다. 이 검사는 승인된 공개 자료를 대신할 수 없다.

**DataLab quota 운영 (사건 9)**: 1 full run = 299 요청(interest 배치 60 + forecast 테마별 239), 한도 1,000/일(KST 자정 리셋 가정). ① 동일 `request_sha256`가 오늘 complete + fresh(source_max_date ≥ min(window end, 직전 거래일))면 API 호출 없이 저장 응답을 재사용 ② DB ledger `tli_datalab_quota_ledger` + RPC `reserve_tli_datalab_quota`가 **HTTP 시도 단위**로 원자 예약, 상한 `TLI_DATALAB_DAILY_CEILING`(기본이자 관리 상한 900 — env로 낮출 수만 있다) ③ 429 `Query limit exceeded`는 `NaverDatalabQuotaError`로 그 요청의 재시도를 중단(재시도 0)하고 실패로 기록한다 — 루프 자체는 계속되며 총량은 ledger가 막는다. **수동 dispatch는 기본 reuse** — `-f datalab_refresh=force`는 남은 한도를 확인한 뒤에만.

**관측 갭 워치독 (9/2 교정)**: news-only run이 `tli_interest_observations`의 **최신 거래일**을 보고 2거래일 이상 뒤처지면 warning을 낸다. 이전에는 "오늘 날짜에 행이 있는가"를 물었는데 ①DataLab은 당일 데이터를 주지 않아 구조적 오탐이고 ②`count(*) where trading_date=X`가 7.3초로 PostgREST 8초 타임아웃에 걸려 매 실행 실패했다(취소 오류는 메시지가 비어 진단도 막혔다). 마이그레이션 062의 `(trading_date DESC)` 인덱스로 973ms→3.9ms. 수집 실패 자체는 커버리지 게이트가 즉시 critical로 잡으므로 이 워치독은 조용한 누적 갭의 백스톱이다.

**운영 특성**: 발화 안 하면 `gh workflow run tli-collect-data.yml -f mode=full|news-only|datalab-only` 수동 dispatch(reuse 기본이라 quota 안전). Monday origin은 cron+backfill 이중 안전망(PIT-파생이라 늦은 생성도 payload 동일). 과학 런타임 고정: uv 0.9.25 + CPython 3.13.11 + frozen lockfile + PYTHONHASHSEED=0. **이중 lockfile**: 의존성 변경 시 `pnpm-lock.yaml`(Vercel)+`package-lock.json`(Actions) 동시 갱신.

**Legacy label finalization**: `gta-v1` GT-A와 `gtb-v1` GT-B는 버전 포함 전체 identity로 만기 처리한다. 최신 완료 거래일에서 5거래일 전을 cutoff으로 삼아 비거래일에도 현재 cutoff의 누락·pending만 재시도하고 terminal 행은 건너뛴다. 이전 pending 날짜는 전체 페이지를 훑어 재시도하며, terminal 쓰기는 500행씩 나눠 migration 054의 exact-update RPC로 처리한다(일부 또는 0행 매치면 배치 실패). GT-A 만기 결과 0건과 GT-B 가격 부족 pending은 경고한다. 적체 감시는 `gta-v2`를 포함한 전체 버전을 센다.

**Naver Finance 종목 수집**: HTML 테이블 스크레이프 대신 `m.stock.naver.com/api/stocks/theme/{no}` JSON API를 사용한다. 기대 행 수는 `totalCount`, 시장은 `stockExchangeType.name`을 우선 사용한다.

## Scientific Promotion and Exposure Freeze

- Current state: promotion and exposure are frozen. All legacy M1 models are `invalidated` / `blocked`; B-Abl is `unvalidated` / `blocked`.
- Promotion remains blocked unless `TLI_M1_PROMOTION_ENABLED === 'true'` and the frozen candidate cycle passes the master plan's prospective gate. The flag alone does not unlock promotion.
- Exposure remains empty unless `TLI_PREDICTIONS_V3_EXPOSURE_ENABLED === 'true'`, the registry row has `status='champion'`, `scientific_claim_status='eligible'`, and `scientific_release_status='public'`, and the prediction exactly joins that registry row by `experiment_cycle_id`, model version, and `role='candidate'`. The flag alone does not unlock exposure.
- Unfreeze condition: complete master plan Todos 16-17 for the same frozen candidate, including Todo 16 data-floor, power simulation, preregistration, and cycle start, followed by Todo 17's full prospective and four-canary gates. Any failed or incomplete gate keeps promotion and exposure blocked.

## 4. 상태 점검 방법

```bash
# CI 최근 실행
gh run list --workflow=tli-collect-data.yml --limit 3 --json status,conclusion,createdAt

# API 헬스 + containment (empty가 정상)
curl -s "https://stockmatrix.co.kr/api/tli/predictions" | grep -o '"dataSource":"[a-z]*"'   # → "none"

# ★ 테마 목록 실제 렌더 (API만 보지 말 것 — 사건 1 교훈)
curl -s "https://stockmatrix.co.kr/themes?v=$(date +%s)" | grep -oE 'visibleThemes\\":[0-9]+'
```

프로덕션 DB 실측(read-only)은 `scripts/tli/shared/supabase-admin` 재사용, 임시 스크립트는 실행 후 삭제. 핵심 쿼리:

```sql
-- 시계: origin·study-origin
SELECT origin_date, expected_theme_count FROM tli_forecast_origin_manifests ORDER BY origin_date;
SELECT count(*) FROM tli_study_origin_manifests;                     -- 7/27부터 매주 +1
-- ★ clean 시계 (eligible만 셈 — 사건 9)
SELECT origin_date, verdict, usable_theme_count, roster_theme_count, usable_coverage, reasons
FROM tli_study_origin_eligibility_latest WHERE rule_version='origin-eligibility-v2' ORDER BY origin_date;
-- DataLab quota 사용량 (오늘)
SELECT * FROM tli_datalab_quota_ledger ORDER BY kst_date DESC LIMIT 7;
-- gta-v2 라벨 분포
SELECT base_date, label_status, scientific_use_reason, count(*)
FROM theme_labels WHERE labeler_version='gta-v2' GROUP BY 1,2,3 ORDER BY 1;
-- B-Abl 축적 (lock 이후 매일 증가)
SELECT count(*) FROM tli_babl_phase_observations;
-- 계약 확인
SELECT id, first_origin_date, babl_algorithm_version, locked_at FROM tli_attention_study_contracts;
```

마이그레이션 리허설: 로컬 스크래치 PG (`prod-schema.sql` 덤프 + postgres:17 컨테이너, `env -u JWT_SECRET`). 배포 순서: **스키마 먼저 → 앱 나중.**

054·055 리허설은 각각 `scripts/tli/e2e/rehearse-migration-054.sh <prod-schema-through-048.sql>`와 `env -u JWT_SECRET scripts/tli/e2e/rehearse-migration-055.sh <prod-schema-through-048.sql>`로 실행한다. `load_tli_latest_public_scientific_predictions_v3`를 호출하는 예측 로더 배포 **전에 migration 055를 적용**한다.

## 5. 사건 이력 (누적)

### 사건 1 — /themes 빈 화면 P0 (7/14 수정, `dc3855b`)
SSR ranking 쿼리가 anon RLS statement_timeout으로 throw → 빈 initialData가 '신선'으로 하이드레이션 → 클라 refetch 차단 → 영구 빈 화면. API·CI만 보고 실제 렌더를 안 봐서 며칠 놓침. 수정: SSR service-role 전환 + 빈 initialData 하이드레이션 제외.

### 사건 2 — 제헌절 재지정 미반영, Monday origin 반복 실패 (7/21 수정, `e37a0e6`+`945014a`)
2026년부터 제헌절(7/17)이 18년 만에 공휴일 재지정됐으나 `HOLIDAYS_2026`에 누락 → 앱 캘린더 창(6/22~7/17) ≠ RPC의 KOSPI 실측 창(6/19~7/16) → "exact latest 20 slots" 예외 반복. 1차(휴일 추가)로 불충분 — `tradingDatesEndingAt`의 offset-0이 휴일 baseDate를 그대로 반환해 오염 run이 계속 선택됨. 2차로 비거래일 baseDate를 직전 거래일로 내려 RPC 의미와 일치. 검증은 재유도가 아니라 **실제 로더 dry-run(198/198)** 후 배포.

### 사건 3 — 비교 차트 빈 곡선 회귀 (7/20 수정, `b01b77a`)
7/18 Phase0 첫 가동으로 완결 아날로그 서빙이 켜졌는데, 후보 22개가 관심도 데이터 사실상 0인 좀비 테마(lifecycle_scores 0행) → 차트에 빈 비교선. 곡선 실재하는 후보만 서빙 + 전량 탈락 시 활성 피어 폴백.

### 사건 4 — B-Abl 고정 × 스냅샷 교체 충돌 (7/22 수정, `92085cc`)
study lock이 켠 스냅샷 고정(FK ON DELETE RESTRICT)과 v2 저장기의 교체 패턴(새 UUID upsert + 광역 delete)이 같은 날 재실행(cron 이중발화)에서 충돌 — 183건 FK 거부. fail-loud가 조용한 PIT 오염을 막아준 것. 수정: 23503을 "고정 행=PIT 원본 유지"로 처리(`deleteUnpinnedSnapshots` 등).

### 사건 5 — parity gate critical, 혼합 빈티지 (7/23 수정, `683a5ef`)
사건 4의 여진: 재실행이 후보는 교체하고 스냅샷은 고정 유지 → "스냅샷=f(저장 후보)" 재계산 계약이 성립 불가한 78행 박제 → parity gate가 8/5까지 매일 critical일 상황. 수정: 후보 created_at > 스냅샷 created_at인 행을 계약 대상에서 제외(`staleInputExcludedCount` 보고) + 고정된 run은 후보 교체도 스킵. **PIT 고정은 행 단위가 아니라 빈티지 단위.**

### 사건 6 — 앵커 척도 회귀: 점수 붕괴 + 채점 적체 (7/27 머지, PR #104 `6807ef4` · #105 `6bb2ec8`)
2026-07-07 DataLab 앵커 투입이 `raw_value` 스케일을 ~7배 압축(그룹 통합 max=100 정규화, 반올림에 48%가 0), 절대 임계값 기반 점수 계산이 붕괴 — 감쇠 대상 36.9%→88.1%, p50 51→31, visibleThemes 45+→38. 별개로 예측 채점 만기 기준이 라벨과 달라(비거래일 2거래일 어긋남) + 주말 크론이 라벨 불가능한 비거래일 예측을 매주 생성 → 만기 미채점 609건으로 게이트 폭발.
수정: **#104** 만기 기준 `getLatestMaturedBaseDate` SSOT 통일 + 비거래일 스냅샷 차단 + 고아 자기치유(excluded). **#105** 절대 수준을 `anchor_scaled_value`로 전환 — 척도를 런 단위 확정(`lib/tli/interest-scale.ts` SSOT), `MIN_ANCHOR_INTEREST=0.003`은 감쇠 대상 비율(36.9%) 역산, stage 8거래일 재생으로 0/241 변동 확인. 진단 전문은 git 이력 참조.

### 사건 7 — Supabase egress 384% 초과 (7/29 수정, `b6c391a` + DB 정리)

**증상**: Supabase Free 조직이 이전 주기 egress 초과(19.18/5GB=384%) → grace 종료 7/31, 이후 402 위험. DB도 670/500MB=141%.

**근본 원인 (CLI `inspect db`로 실측)**: public 트래픽·MCP 아님. **배치 코드**였다. `theme-predictions-v3`·`replay-audit-scoring`이 `loadFeatureInputsForBaseDate`를 테마별 루프에서 호출 → base_date에만 의존하는 interest/news/price/snapshot 20일 창을 테마 200개마다 중복 로드(O(themes)). stock_daily_prices가 전체 DB 시간 22%, interest_metrics 12.6% 차지. MCP는 `mcp_analytics` 마지막 이벤트 7/01·DB 직접 접근 0으로 무혐의.

**수정**: ①공유 로드를 base_date당 1회로 hoist(`loadSharedFeatureRows`/`loadThemeScopedFeatureRows` 분리, replay는 base_date별 메모이즈) → egress ~90%↓ ②봇 방어 미들웨어(악성 스크레이퍼 16종 엣지 403) ③`theme_news_articles` 30일 보존 정리(305,272행 삭제, display 전용이라 과학 PIT 무관) + `pruneStaleNewsArticles` 파이프라인 배선. DB VACUUM FULL 실행 완료(Management API, `docs/tli/db-vacuum-2026-07-29.sql`): 658→468MB. 이어서 미사용 인덱스 2개 드롭(056: idx_blog_posts_fts·candidate_run, index-stats 0 scans + 코드 미사용 확인) → **최종 455MB (141%→91%)**. 리전을 `sin1`로 이동(vercel.json, DB co-locate) → 테마상세 콜드 6~10초→0.56초. parity 게이트 lifecycle_scores 윈도우 바운드로 잔여 배치 egress 제거.

**잔여 리스크**: 이번 주기 egress는 이미 초과라 되돌릴 수 없음. Phase A로 다음 주기부터 5GB 한도 내 복귀 → Fair Use 하드 제한 가능성 낮음. Pro 업그레이드는 당시 Isaac이 거절.

**현재값 정정 (2026-09-02 실측)**: 이후 조직은 **Pro로 전환됨**. DB는 약 **1,134MB**(tli_interest_observations 236MB · stock_daily_prices 231MB · tli_news_observations 226MB · tli_collection_runs 86MB — 전부 append-only라 단조 증가, 월간 증가율 산출은 P1). 위 455MB·Free·`sin1`은 사건 당시 수치다. 리전은 SEO 감사 커밋 `99ead71`에서 **`icn1`로 복귀**했다.

**교훈 (불변 규칙 ⑭)**: 참조 데이터를 테마/엔티티 루프 안에서 로드하지 말 것 — base_date/전역 단위로 1회 로드 후 재사용. 루프 안 로드는 egress가 O(N)으로 조용히 폭증한다. 정기적으로 `supabase inspect db outliers|calls|traffic-profile`로 쿼리 프로파일을 점검.

### 사건 8 — 검증되지 않은 유사 테마 표면 sunset (9/1, v6)

**실측**: `analog_candidates_v1`에서 무관 테마 쌍에도 similarity 1.000이 표시됐다(희귀금속↔무선충전기술 등). 표본 1,000건 중 177건(17.7%)은 selection score가 표시 pillar와 불일치했다. 원인은 순위→백분율 변환(`exp(-DTW)`, Mutual Rank)과 3-surface max 집계다.

**계약 판정**: 3월 analog PRD는 역사 문서이며, master plan은 comparison L4를 범위 밖에 둔다. 자동 유사 테마 카드는 어느 현행 계약에도 미래 예측 계약이 없으므로 검증 전 노출 금지 원칙에 따라 sunset한다.

**조치**: 비교 카드 섹션·헤더 칩·선택 유사도 표시를 숨겼다. 코드·API·데이터는 보존해 git revert 한 번으로 복원 가능하다. 파이프라인 step 4.25, analog 테이블, study 경로는 변경하지 않았다.

**재개 조건**: L4 공개 gate 통과와 Isaac의 Layer 2 evidence UX 승인 후, analog가 Layer 2 확률에 incremental value를 갖는지 새 버전으로 검증한 뒤에만 복귀한다. raw similarity 노출은 영구 포기한다.

**재개 경로 상세 (2026-09-01 Isaac 확인 — "데이터가 차면 자동 부활"이 아니다)**:

이 기능은 TLI 데이터 수집이 완성되면 자동으로 살아나는 것이 아니라, 3단계 관문을 순서대로 통과해야 한다.

1. **데이터 축적 (필요조건, 자동 진행 중 — 추가로 켤 것 없음)**
   - 완결 episode 25 → **50** 필요. 테마가 죽어야(notSeen≥30d + 14d 저점수) 늘어난다.
     2026-07 백로그 일괄 25개 이후 6주간 +0 — 시장 국면(테마 사망률)에 종속된 무기한 지표다.
   - matured PIT-valid eval rows 264 → **5,000** 필요. 주간 origin 축적(~194~200테마/주,
     `tli_forecast_origin_manifests`, study용으로 이미 가동 중)이 재료다. 별도 snapshot builder는
     만들지 않는다(제2 PIT 저장면 금지 — 기존 immutable manifest 체계와 중복).
   - 앵커 backfill로 과거(7/07 이전)를 부풀리는 것은 불가 판정: raw_value가 정수 반올림값 +
     앵커는 당시 요청의 7일 중앙값 의존이라 정확 복원이 안 된다(규칙 12). 축적은 forward-only.
2. **검증 통과 (관문 — 자동 아님, 별도 작업)**
   - 누수 없는 미래 경로 라벨 구축: 단위는 (query episode, cutoff t), horizon 5/10/20거래일,
     candidate의 미래 20일이 query cutoff 이전에 전부 관측된 것만. rolling-origin, train-only 정규화,
     weekly cohort block bootstrap (analog PRD §12 계약 그대로).
   - retrieval gate(analog PRD §13.3, replay holdout 기준 — 당시 예측 저장 없이도 평가 가능):
     FuturePathCorr@5 하한 +0.02, PeakHit@5 하한 +0.03 (price-only kNN·legacy 양쪽 대비).
   - **여기서 떨어지면 영구 종료** — "곡선이 닮아 보임"에 미래 예측력이 없다고 판명되는 것이며,
     기준을 바꿔 통과시키지 않는다(§9).
3. **제품 복귀 (형태 변경)**
   - 옛 형태(유사도 %·등급·순위)로는 복귀하지 않는다. 복귀 형태는 L4 공개 예측 기능의
     **evidence 컴포넌트**(검증된 확률 + 근거 사례 + 불확실성) — analog PRD §2.1의 원래 계약.
   - 현실적 시점: 빨라야 2027(축적 ~2027-02 + L3 판정 ~2027 중반과 맞물림).

**폐기된 우회로 (재시도 금지, 각 사유 실증됨)**: ① composite.ts 섹터 패널티 수정 — 화면은
analog_candidates_v1을 읽어 무효 ② 서빙 단일화 + 분포기반 abstention — 125/239 빈 화면으로
사건 1·3 충돌(PR #170 폐기) ③ 부분 주장 제거만 — 선택 상태·헤더 칩·SEO 메타에서 누출 실증
④ 섹터 사전 확장 — analog 경로에 sectorMatch 자체가 없어 무효, 완결 corpus 25개 중 21개가 etc라
확장해도 대응 후보 부재.

### 사건 9 — 8/10 study origin universe 붕괴(false-clean) + DataLab 한도 초과 (9/2 수정, v7)

**실측**: 8/10 origin `expected_theme_count=30`(다른 주 194~198). 원인은 크론 지연 — 16:30 full run이 17:57에 시작해 테마별 forecast-interest 수집이 **18:00 cutoff에 걸쳤고**, origin builder(`origin-sources.ts`)가 "cutoff 이전 eligible run을 가진 테마"만 universe로 삼아 살아남은 30테마가 곧 universe가 됐다. completeness는 30/30=100%, 평가기 clean 판정(`!row.abstain`)도 통과 → **false-clean**. 8/24·8/31은 각각 당일 run 17:19 완료·주말 run 재사용으로 운 좋게 살았다. 별건으로 9/1에는 8/31 지연 크론의 자정 spillover(598) + 수동 run(299) + 정규 run이 겹쳐 DataLab 1,000 cap 도달, 256건 429 → critical #174(데이터 손실은 없음 — 수동 run이 이미 완료). 실측: 평일 16:30·19:00 full 크론이 **완전히 동일한 299개 요청을 두 번** 보내고 있었다(8/25 distinct sha 299 / total 598).

**계약 판정 (sol 적대 리뷰 합의)**: master plan은 expected universe 보존·전체 label accounting·source 결손 시 critical incident를 요구한다. 현 구현은 이 의미를 뒤집었으므로 **계약의 집행 수정**이며 study contract 재잠금 대상이 아니다. 8/10은 outcome과 무관하게 universe identity 결손으로 탈락한다. manifest·라벨은 삭제·수정하지 않는다.

**조치 (P0 6건, 브랜치 `fix/tli-p0-universe-quota-dispatch`)**:
1. **universe fail-closed** — roster(RPC `tli_origin_roster`: cutoff 이전 7일 내 complete single-theme run 보유 테마)에 있지만 eligible run이 없는 테마를 `interest_run_unavailable` abstain child로 manifest에 명시. expected universe ≈ roster(~220)로 안정화.
2. **`origin-eligibility-v2`** — §2 기준. 마이그레이션 059(`tli_study_origin_eligibility` + latest 뷰 + roster RPC) + 061(roster RPC가 관측 테마 1개뿐인 **배치** run을 single-theme으로 오인하던 것을 request payload의 비앵커 그룹 수=1 조건으로 교정 — 프로덕션 드라이런에서 발견). `npm run tli:origins:eligibility`로 전 origin 재판정(8/10만 ineligible, 나머지 coverage 87.8~89.1%). dataset loader·평가기 origin 목록은 eligible만. 6.6단계 직후 자동 판정, ineligible은 critical.
3. **DataLab quota** — 마이그레이션 060(ledger + 원자 예약 RPC), 동일 요청 재사용, 429 non-retry, 수동 dispatch 기본 reuse(`datalab_refresh=force` 예외).
4. **09:00 Vercel dispatch** — `/api/cron/tli-datalab` → `datalab-only`. intended_kst_date가 runner의 KST 날짜와 다르면(지연 발화) 워크플로를 실패시키지 않고 조용히 skip한다. cutoff와 9시간 거리.
5. **legacy 예측 생성 중단** — champion/challenger containment(invalidated/blocked)면 `theme_predictions_v3` 신규 행 0. watchlist·parity는 `blocked` 아티팩트(exit 2).
6. **SSOT 정정** — 본 v7.

**시계 영향**: clean 확정 3(7/27·8/3·8/24) + 8/31 pending. #26 = **2027-02-15**(기존 02-01 대비 2주 — 8/10 손실 1주 + 2027-02-08 설날 1주).

**최종 리뷰에서 추가로 걸러낸 것 (sol NO-SHIP → 수정 후 재판정)**: ①09:00 dispatch가 complete run 1건만 보고 선수집 전체를 생략하던 오판 → 사전 판정 제거(중복은 재사용·concurrency가 막는다) ②eligibility 성숙 판정이 계산 캘린더·날짜 단위라 계약(18:00 KST)보다 최대 9시간 일렀고 그 오판이 고착 → 라벨 finalizer와 동일한 KOSPI 실측 `graceDeadline` 사용 + 직전 ineligible도 재평가 대상 ③roster 파싱 실패를 warn 후 드롭 → fail-closed throw ④과거 origin의 최초 ineligible까지 무조건 critical → 평가기 severity 존중 ⑤challenger 행 부재 시 watchlist 크래시(실E2E 발견) → `challenger_missing` blocked. 덤으로 KOSPI 거래일 로더의 PostgREST 1,000행 절단 방어.

**교훈 (불변 규칙 ⑮⑯⑰)**: 분모는 "성공한 것"이 아니라 "의도한 것"이어야 한다. 외부 API 한도는 코드가 아니라 DB 원장으로 공유 관리한다. cutoff 민감 수집은 지연이 상습인 스케줄러에 맡기지 않는다.

### 사건 10 — 일봉 공백 → Monday origin 반복 실패 + DataLab 한도 소진 (10/15 수정, v12)

**증상**: 9/28 이후 workflow 실패 9회(9/28·9/29×2·10/12~10/15×6). 두 갈래 — ①`create_tli_forecast_origin_manifest` "forecast origin Monday is not an observed Korean trading date"(news-only에선 critical) ②DataLab "local ceiling 900 초과"로 critical 33~36건 → 4.25~8단계 전체 생략.

**근본 원인 (CI 로그·prod DB 실측)**:
1. **GitHub schedule 상습 지연** — 10/5~10/15 평일 `30 7`·`0 10` full이 매일 **7~9시간** 밀려 KST 00:11·02:22 등 다음 날에 시작했다. v7은 DataLab 선수집만 Vercel로 옮겼고 평일 full은 GitHub에 남아 있었다.
2. **TLI 일봉 단계가 달력 날짜를 수집** — `collectDailyStockPricesForDate(getKSTDateString())`(1일). 자정 이후 run은 미확정 세션을 요청해 전 종목 `empty` → 0행, 경고 1건으로 끝났다(10/12~10/14 run 4회 모두 489/489 실패). DataLab critical·비거래일 조건에 걸려 아예 생략되기도 했다.
3. **실질 유일 writer가 뉴스레터 prepare** — prepare는 CRASH_ALERT 날 `collectDaily` 전에 반환한다. 10/12 폭락(KOSPI -3.65%) 이후 연속 CRASH_ALERT → `stock_daily_prices` 전 종목이 **10/08 이후 0행** → KOSPI 10/12 부재 → 046 RPC 거부. 9/28 실패도 같은 사슬(KOSPI 9/28 행이 9/29 06:31 prepare에서야 생성).
4. **spill이 DataLab 재사용을 무력화** — 자정 이후 run은 DataLab에 직전 거래일 데이터가 아직 없어 신선도 하한 미달 → 299건 전량 신규. 두 spill run + 09:00 선수집 = ledger **897(10/9·10/13), 900(10/14)** → 같은 날 정상 run이 한도에 막혀 critical.
5. **잠재(Todo 16 차단 요인)** — 049 `enroll_tli_origin`은 KOSPI base close의 `created_at <= forecast_cutoff`(월 18:00 KST)를 요구한다. 7/13 이후 월요일 11개 중 cutoff 전 생성은 **3개뿐**(7/13·8/24·8/31). 046 universal manifest는 존재만 보므로 지금까지 드러나지 않았다.

**조치**:
1. **평일 full을 Vercel Cron 정시 dispatch로 이전** — `/api/cron/tli-full`(16:30)·`/backup`(19:00) → `workflow_dispatch(mode=full, intended_kst_date, run_key)`, 공용 핸들러 `lib/tli/collect-cron-dispatch.ts`(tli-datalab도 사용). GitHub 평일 schedule 2개 제거. 늦은 dispatch는 기존 stale 판정이 조용히 skip → 자정 spill 자체가 사라진다.
2. **TLI 일봉 = 0단계** — full 모드면 무조건(휴장·DataLab 실패 무관), run 맨 앞에서 `getLastFinalizedTradingDate()` 기준 최근 7거래일 range(테마 종목+KOSPI, 심볼당 1콜, 멱등 업서트)를 적재한다. 놓친 날은 다음 run이 자기치유한다. **KOSPI 실패(기준일 행 부재 포함)·적재 throw는 critical**, 종목 일부 실패는 warning. 대상 종목 로더 `loadActiveThemeStockSymbols`는 활성 `theme_stocks` 5,877행을 PostgREST 1000행 상한 너머까지 `fetchAllRows`로 읽는다(이전엔 .range 없이 읽어 테마별 top-5가 잘린 행에서 계산됐다; 실측 top-5 합집합 647종목 + KOSPI < 예산 1000). KOSPI는 먼저 조회되지만 저장은 테마 종목 조회(~490콜) 후 한 번에 일어나며(16:30 시작 기준 약 5분 후) 0단계에는 deadline이 없다 — 18:00 cutoff 전 적재는 정시 dispatch의 결과이지 코드가 보장하는 것이 아니므로 월요일 KOSPI 행 시각을 감시한다(§8).
3. **prepare CRASH_ALERT 경로가 자기 입력을 보장** — `scripts/prepare-newsletter.ts`는 폭락 판정 시 `collectDaily` 전에 반환해 `stock_daily_prices`가 멈췄다. 뉴스레터 저장 **이후** `backfillDailyPricesAfterCrash`가 전종목 7거래일 range를 best-effort로 적재한다(deadline 안에서만, 예외·불완전 적재는 summary warning — prepare를 실패시키지 않는다). 뉴스레터 본문·저장 시각·발송(07:27 KST)은 불변: 폭락 경로 실측 ~1.5분 + 적재 ~20분 = prepare 시작(06:10)+~22분으로 38분 deadline·워치독(07:05)·발송 안에 들어간다. 이미 NORMAL 수집을 마친 뒤 재평가로 CRASH가 된 경우(`collection != null`)는 재수집하지 않는다.
4. **DataLab 한도 소진은 1번으로 해소** — 재사용 신선도 하한은 `min(요청창 끝, 직전 거래일)`(`naver-datalab-reuse.ts isReusableRun`)이고 같은 KST 날짜의 complete run만 재사용한다. 평일 full이 당일 16:30/19:00에 시작하면 09:00 선수집(source_max_date=전일)이 하한을 넘겨 재사용되고(신선도 미달 저볼륨 테마 ~36건만 재요청), 자정 spill이 없어 같은 날 신규 299건이 두 번 생기지 않는다. 기대 일일 시도 ≈ 299(09:00) + ~36 ≤ 600. 코드 변경은 필요 없다.
5. **PR #225·prod 적용 대기 — attested single-response KOSPI regime provenance (067, v16)** — `stock_daily_prices`는 upsert되는 가변 캐시이며 regime provenance에서 제외한다. v14/v15의 `close_written_at`·BEFORE/deferred trigger는 한 번도 prod에 적용되지 않았고 폐기했다. 트리거 실행 시각은 커밋 시각을 증명하지 못하고(prod `track_commit_timestamp=off`, `SET CONSTRAINTS ... IMMEDIATE` 조기 실행), 가변 캐시의 `OFFSET 20`은 중간 공백·가짜 날짜에 lookback을 바꾼다. 새 `067_tli_kospi_series_attestation.sql`은 캐시의 컬럼·트리거를 전혀 바꾸지 않는다. `record_tli_kospi_close_series`가 한 KIS KOSPI daily-range 응답의 오름차순 날짜·유한 양수 종가(≥21개), 서버 `recorded_at`, 서버 계산 `payload_sha256`을 append-only `tli_kospi_close_series`에 저장한다. hash canonical UTF-8은 `kis|YYYY-MM-DD,...|close,...`(배열 순서, 공백·끝 개행 없음, close=`trim_scale(NUMERIC)::text`)다. 앱은 이 RPC 완료 뒤 **별도 RPC 요청/트랜잭션**으로 `attest_tli_kospi_close_series`를 호출한다. attest는 행 가시성 + `recorded_at < now()`(이 트랜잭션 시작 시각)를 요구해 같은 트랜잭션 record를 거부하며, `attested_at ≥ SELECT statement snapshot time ≥ series commit time`을 증명한다(동일 트랜잭션의 `recorded_at`은 `clock_timestamp() ≥ now()`). attestation 자신의 커밋 시각을 증명한다는 뜻은 아니다. 두 테이블은 append-only/RLS, service_role은 SELECT만, 쓰기는 두 SECURITY DEFINER RPC만 가능하다. enroll은 `finalized_through = origin_date`이고 `attested_at <= forecast_cutoff`인 최신 attestation(동률 series id 오름차순)의 **동일 응답 마지막 원소와 cardinality−20 원소**를 고정하며, 기존 두 `KOSPI|date|kis` id 뒤에 `KOSPI_SERIES|id|sha256`을 붙여 input hash에도 포함한다. 기존 2-id manifest는 보존하고 새 3-id manifest를 허용한다(평가 DB 로더도 호환). regime 수익률·±3%·finite 검사·sequence/role/canary·함수 ACL은 049 그대로다. full 0단계는 기존 helper·phantom 필터·확정 거래일을 재사용해 90 calendar days KOSPI range 1콜을 추가하고, 동일 KIS 예산·rate limit 안에서 record→attest한다. fetch/검증/record/attest 실패·예산 부족은 기존 `indexFailed`처럼 critical로 표시하되 종목 수집·후속 단계는 계속한다. 비거래일엔 직전 확정 거래일 series를 기록해도 되며, enroll은 Monday origin과 마지막 날짜가 같은 series만 쓴다. PG17 리허설은 오케스트레이터 실행 대상이며 이 세션에서 DB 통과를 주장하지 않는다. 049 정의 교체는 부록의 사전 증거 보존·restore probe를 지킨 뒤 **Isaac의 별도 명시 승인 후에만 prod 적용, 스키마 먼저 → 앱 나중**이다. Management API로 적용할 때는 `INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('067', 'tli_kospi_series_attestation', '{}');`도 함께 실행한다. Todo 16 cycle 전에 적용 결정을 마쳐야 한다.
6. 복구: 배포 후 첫 full run이 10/12~ 공백을 채우고, 같은 run 6.6단계 backfill이 10/12 origin을 만든다(PIT 파생이라 payload 동일. 단 이 origin의 KOSPI 행은 cutoff 이후 생성이라 049 enrollment 대상은 아니다 — cycle 미가동이므로 영향 없음).

**남은 위험 (실측 근거 있음)**: ①~~GitHub 평일 news-only(`0 0 * * 1-6`)가 7~9시간 지연돼 16:30~17:30에 실행 중이면 workflow `concurrency`(대기 1개만 유지)가 16:30 full dispatch를 19:00 dispatch로 대체할 수 있다 — 그 경우 월요일 KOSPI 행이 18:00 cutoff 뒤에 생겨 enroll이 거부된다(fail-closed).~~ **해소(v13, 2026-10-15)** — GitHub 쪽 skip guard는 concurrency가 큐 진입 시점에 적용되므로 해결책이 못 된다. 근본 수정은 평일 GitHub schedule 자체를 없애는 것: news-only(09:00)·Monday origin(18:30)을 Vercel Cron dispatch로 옮겼다(`/api/cron/tli-news`, `/api/cron/tli-news/monday-origin`). 평일 슬롯 점유자는 전부 정시 dispatch(09:00 datalab+news → 16:30 full → 월 18:30 news-only → 19:00 backup full)이고, news-only dispatch는 핸들러가 자기 시간 창(09:00~10:00, 월 18:30~19:00 KST) 밖이면 dispatch하지 않으므로(intended_kst_date skip은 run이 큐를 통과한 뒤에야 작동하므로 대체를 막지 못한다) 대기 중인 full을 대체할 수 있는 뒤늦은 news-only가 존재하지 않는다. 모든 run은 `timeout-minutes: 120`이라 runner가 즉시 배정되는 한 09:00 두 run이 순차로 돌아도 13:00에는 끝나 16:30 full은 즉시 시작한다(timeout은 runner 대기 시간을 제한하지 않으므로 GitHub 큐 지연은 가정이며 §8 월요일 KOSPI 행 시각 감시가 백스톱이다). 슬롯이 16:30에 이미 점유돼 있을 유일한 정상 경로는 **수동 dispatch**다 — 월요일 14:30~19:00 KST에는 수동 dispatch 금지. 18:30 news-only가 19:00 backup에 대체되는 방향만 가능하며 backup full이 origin 단계를 수행한다. 월요일 KOSPI 행 시각 감시(§8)는 계속 둔다. ②prepare 폭락 적재가 실패해도 뉴스레터는 정상 발송되고 summary warning만 남는다(의도). ③7거래일 넘는 연속 폭락 중 prepare 자체가 하루 전체 실패하면 전종목 공백은 남는다 — TLI 0단계는 테마 종목(+KOSPI)만 적재한다. ④KOSPI 0단계가 실패해도 점수·IndexNow 등 KOSPI 비의존 단계는 계속 돈다(run은 critical로 실패 표시, origin 단계는 자체 fail-loud).

**교훈 (불변 규칙 ⑱⑲)**: 과학 입력의 writer가 다른 파이프라인의 조건부 경로에만 있으면 안 된다. 수집 대상일은 달력 오늘이 아니라 확정 거래일이다.

### 사건 11 — gta-v2 past 결손 라벨 영구 pending → 10/12 origin ineligible (11/2 수정, v19)

**실측**: 10/12 origin이 성숙 후(10/22) `label_accounting_incomplete`로 ineligible — terminal 222/223, pending 1, source_gap 1. pending은 '재난/안전(지진/화재 등)' 1건. frozen keyword group의 최신 complete DataLab run(10/01~10/30) 응답에 **10/12(거래일, base date) 행이 없다**(10/09 한글날은 휴장이라 정상 부재). DataLab은 0값 날짜를 생략하는 것으로 보인다. past 4개(10/02·10/06·10/07·10/08).

**근본 원인 — 클라이언트와 048 RPC의 계약 불일치**: `resolveGtAV2Finalize`는 past/future 어느 쪽이 부족해도 grace 경과 시 run id를 붙인 payload로 `source_gap_sla`를 기대했다. 048 `finalize_tli_gta_v2_label`은 run id가 있으면 **past 정확히 5개를 grace와 무관하게 요구**하고 future 부족만 grace 뒤 `source_gap_sla`로 처리한다 → 매 run `requires exactly five past observations` 예외, 라벨은 terminal이 될 수 없다. 4.15단계 실패가 warning이라 3주간 무음(전 run success). master plan Todo 7 계약("3번째 거래일 18:00에도 미달이면 source_gap_sla")상 결론은 excluded다.

**조치**: past 결손 + grace 경과는 run id/hash null payload로 RPC의 "source 미도착" 경로에 보내 `source_gap_sla`로 확정(같은 origin의 다른 1건이 10/22 이 경로로 정상 확정된 실증 있음). future 결손은 기존대로 run id를 붙인다. grace 경과 라벨의 확정 실패는 `graceExpiredFailures`로 집계해 **critical**(시계 손실), grace 이내 실패는 warning 유지. 마이그레이션 없음. 배포 후 첫 full run에서 해당 라벨 excluded → 6.6단계가 직전 ineligible을 재평가해 10/12 eligible 회복 기대(terminal 223/223, source_gap 2/223=0.9% ≤1%) → #26이 2027-02-22에서 **2027-02-15**로 복귀.

**교훈 (불변 규칙 ⑳)**: 서버 RPC가 독립 재검증하는 계약은 클라이언트 분기와 경계(past/future, grace 전후)가 1:1로 같아야 한다. 같은 이유로 매 run 반복되는 실패는 일시 오류가 아니라 영구 결함이며, study 시계에 닿으면 warning이 아니라 critical이다.

## 6. 불변 규칙 (사고 이력에서 나온 것 — 재발 방지)

1. **실제 페이지 렌더를 확인하라** — API·CI green ≠ 사용자 화면 정상 (사건 1).
2. **fail-loud를 신뢰하되 근본을 봐라** — 경보가 잡은 원인은 복수일 수 있다.
3. **마이그레이션은 실 PG 리허설** — SQL 텍스트 테스트로 못 잡는 문법·trigger 바인딩.
4. **배포 순서: 스키마 먼저 → 앱 나중.**
5. **민감일엔 프로덕션 변경 게이트** — 단 원인 명확한 사용자 P0는 즉시.
6. **날짜 창은 계산 캘린더가 아니라 시장 실측(`stock_daily_prices` KOSPI)에서 파생하라** — 휴일 테이블은 법 개정을 모른다 (사건 2). 신규 코드는 `deriveGtAV2Windows` 패턴.
7. **수정 검증은 재유도가 아니라 실코드 경로로** — 실제 함수·실데이터 dry-run 후 배포 (사건 2).
8. **"구현 완료"와 "가동 중"은 다르다** — 각 구성요소의 가동은 **DB 행 수로** 확인 (gta-v2 배선 갭).
9. **일회성·비가역 계약(lock)은 자유도를 최소화하고 fail-closed에 기대라** (study lock).
10. **append-only 관측이 FK로 원본을 고정하기 시작하면 기존 writer 전수 점검** — 활성화 이벤트의 영향 범위는 "이제 금지되는 것"을 포함한다 (사건 4).
11. **PIT 고정은 빈티지 단위** — 스냅샷을 고정했으면 파생 입력도 함께 고정, 재계산 게이트는 고정 행을 명시적으로 제외(제외 수 보고) (사건 5).
12. **절대 임계값은 척도에 붙어 있다** — 데이터 척도를 바꾸는 변경(앵커 투입 등)은 그 척도로 교정된 모든 임계값·상수의 재역산을 동반해야 한다. 척도는 런 단위 SSOT로 한 번만 정한다 (사건 6).
13. **만기·마감 같은 시간 기준은 한 함수로** — 두 곳에서 각자 계산하면 비거래일에 어긋난다 (`getLatestMaturedBaseDate` SSOT) (사건 6).
14. **참조 데이터는 루프 밖에서 1회 로드** — base_date/전역 단위 데이터를 테마·엔티티 루프 안에서 읽으면 egress가 O(N)으로 조용히 폭증한다. `supabase inspect db outliers|traffic-profile`로 주기 점검 (사건 7).
15. **completeness의 분모는 intended universe다** — "성공한 소스"에서 universe를 파생하면 결손이 100%로 위장된다(false-clean). 결손 테마는 명시적 abstain으로 기록하고 coverage는 roster 대비로 판정 (사건 9).
16. **외부 API 일일 한도는 DB 원장으로 공유 예약** — runner·Vercel·수동 실행 사이에 프로세스 메모리·파일 카운터는 공유되지 않는다. 시도 단위 원자 예약 + 한도 오류는 재시도 금지 + 동일 요청 재사용 (사건 9).
17. **cutoff 민감 수집은 지연 상습 스케줄러와 분리** — GitHub cron은 2~10시간 밀린다. 다른 인프라(Vercel Cron)에서 dispatch하고 intended date를 함께 보내 잘못된 날짜 실행을 거부 (사건 9; 뉴스레터 체인과 동일 원칙). 평일 full도 동일(사건 10).
18. **소비자가 자기 입력을 보장한다** — 과학 입력(KOSPI 일봉 등)의 writer가 다른 파이프라인의 조건부 경로(prepare의 CRASH_ALERT 분기)에만 있으면 그 조건이 곧 장애가 된다. 입력 적재 실패는 경고가 아니라 critical (사건 10). 소비자가 사용자 콘텐츠 발송을 책임지는 경로(prepare)는 콘텐츠 저장 이후 best-effort로 적재해 발송을 인질로 잡지 않는다.
19. **수집 대상일은 달력 오늘이 아니라 확정 거래일** — `getLastFinalizedTradingDate()` 기준 range로 적재해 지연 run·놓친 run을 자기치유한다. 달력 날짜 1일 수집은 자정 spill에서 조용히 0행이 된다 (사건 10).
20. **클라이언트 분기와 서버 재검증 RPC의 경계를 일치시켜라** — 서버가 거부하는 payload를 grace 뒤에도 계속 보내면 라벨이 영구 pending에 갇힌다. grace 경과 라벨의 반복 실패는 critical (사건 11).

## 7. 아키텍처 지도 (작업 진입점)

| 영역 | 경로 |
|---|---|
| 과학 계약 (동결) | `docs/tli/scientific-rebuild-master-plan.md` |
| 마이그레이션 | `supabase/migrations/045~066_*.sql` (067 `tli_kospi_series_attestation`은 PR #225·prod 미적용, 059 origin eligibility·roster RPC, 060 DataLab quota ledger, 061 roster RPC dedicated-run 필터, 062 관측 trading_date 인덱스, 065 membership close+append 원자화 RPC, 066 테마별 최근 5건 점수 조회 RPC) |
| 수집기 | `scripts/tli/collectors/` |
| origin 생성 | `scripts/tli/origins/` (`lock-study-contract.ts`는 **재실행 금지**) |
| origin clean 판정 | `scripts/tli/origins/origin-eligibility.ts`(규칙) · `origin-roster.ts`(RPC) · `run-origin-eligibility.ts`(`npm run tli:origins:eligibility`) · `study-origin-eligibility-source.ts`(dataset/평가기 공용 필터) |
| DataLab quota/reuse | `scripts/tli/collectors/naver-datalab-quota.ts` · `naver-datalab-reuse.ts` · `naver-datalab-api.ts`(`NaverDatalabQuotaError`) |
| TLI dispatch (Vercel Cron) | `lib/tli/collect-cron-dispatch.ts`(공용) · `app/api/cron/tli-datalab/route.ts` · `app/api/cron/tli-full/route.ts` · `app/api/cron/tli-full/backup/route.ts` · `app/api/cron/tli-news/route.ts` · `app/api/cron/tli-news/monday-origin/route.ts` · `vercel.json` crons |
| 일봉(KIS) | `scripts/tli/prices/kis-daily-price-collector.ts` `collectRecentFinalizedStockDailyPrices`(0단계) · 수동 `scripts/tli/ops/run-stock-daily-price-ingest.ts` · 전종목은 prepare(`scripts/prepare-newsletter.ts`, 폭락 경로는 `backfillDailyPricesAfterCrash`) |
| KOSPI regime provenance (067) | `tli_kospi_close_series` · `tli_kospi_close_series_attestations` · RPC `record_tli_kospi_close_series` → 별도 요청 `attest_tli_kospi_close_series`; full 0단계 `collectRecentFinalizedStockDailyPrices`가 range 1콜 추가·record+attest, `enroll_tli_origin`이 cutoff 이전 동일 응답 base/lookback·id/hash 고정 |
| 라벨 gta-v2 | `lib/tli/labels/gt-a-v2.ts` · `scripts/tli/labels/finalize-gt-a-v2.ts` · `scripts/tli/labels/gta-v2-daily.ts`(step 4.15) |
| 만기 SSOT | `lib/tli/trading-calendar.ts` `getLatestMaturedBaseDate` |
| 점수 척도 SSOT | `lib/tli/interest-scale.ts` (+ `score-config.ts` `getNoiseFloor`) |
| B-Abl 수집 | `scripts/tli/collectors/babl-phase-snapshot.ts` (step 6.5) |
| 비교 서빙 (곡선 필터/고정 보존) | `app/api/tli/themes/[id]/comparison-v4-reader.ts` · `scripts/tli/comparison/v4/shadow.ts` |
| parity gate | `scripts/tli/comparison/prediction-parity-loader.ts` · `scripts/tli/ops/scientific-gate-exit.ts` |
| 휴장일 테이블 | `app/archive/_utils/market/_constants/holidays.ts` — **매년 12월 갱신 + 임시공휴일 즉시** |
| 예측 API (containment) | `app/api/tli/predictions/prediction-loader.ts` |
| 테마 목록 (사용자 화면) | `app/themes/(list)/page.tsx` → `useGetRanking` (SSR `get-ranking-server.ts`) |
| e2e 드라이버 | `npm run tli:e2e:dry-run` |
| study evidence | `docs/evidence/tli-v3-scientific-rebuild/studies/` |
| 런타임 | `npm run tli:run` — 전체 수집·점수·비교·예측·평가 |
| 비교 재생성 | `npm run tli:compare` — phase0 아날로그·v4 후보 재생성 |
| Level-4 교정 | `npm run tli:level4:calibrate` — 인증 등급 교정 산출물 |
| Level-4 가중치 | `npm run tli:level4:weights` — 평가 행 기반 가중치 선택 |
| Level-4 drift | `npm run tli:level4:drift` — drift·hold 판정 |
| Level-4 인증 | `npm run tli:level4:certify` — 서빙 상태·산출물 인증 리포트 |
| v4 승격 | `npm run tli:v4:promote -- <run-id> [run-id...]` — 게이트 검증 후 승격; `TLI_COMPARISON_V4_PRODUCTION_VERSION`, `TLI_COMPARISON_V4_CALIBRATION_VERSION`, `TLI_COMPARISON_V4_WEIGHT_VERSION`, `TLI_COMPARISON_V4_DRIFT_VERSION` 필요 |
| phase0 산출물 | `npm run tli:phase0:materialize` — episode/query/label/analog 산출물 구축 |
| phase0 bridge | `npm run tli:phase0:bridge` — parity·전환 준비 검증 |
| 상태 이력 보정 | `npm run tli:state-history:backfill` — episode 구축 전 테마별 baseline 확보 |
| 첫 급등일 보정 | `npm run tli:first-spike:repair` — 기본 대상 `2026-02-06`, `TLI_FIRST_SPIKE_REPAIR_DATES`로 변경 |
| 앵커 안정성 | `npm run tli:anchor:stability -- --as-of=YYYY-MM-DD` — 14일 `interest_metrics.raw_value / anchor_scaled_value` 관측, 백업 후보는 `--observations=path/to/observations.json`; 후보 미제공 시 `primary_only_report`, 낮은 CV 후보는 `issueProposal` (리포트만으로 T-106 완료 아님) |
| shadow 전환 | `npm run tli:shadow:transition -- --as-of=YYYY-MM-DD` — champion shadow 14일·metrics 7일·archived/rolled_back 복귀 대상 확인; `ready_for_operator_cutover`도 서빙 전환은 하지 않음 |

## 8. Watch / 예정

| 시점 | 항목 | 판정 기준 |
|---|---|---|
| **오늘(7/27) 저녁** | full run: 채점 적체 게이트, 척도=anchor 로그, Monday origin `study-origin=1` | 만기 미채점 609→185(<500), 점수 p50 상승 |
| 7/28경 | 7/20분 gta-v2 라벨 확정 | pending 198 → final 전환, `source_gap_sla` 급증 시 조사 |
| 매일 | step 4.15 실패=0, B-Abl observations 일 단위 증가 | §4 쿼리 |
| 수시 | `/themes` visibleThemes 45+ 회복 (사건 6 수정 효과) | 미회복 시 재조사 |
| 8/5 이후 | parity `staleInputExcludedCount` 증가 정지 (사건 5 혼합 빈티지 창 이탈) | 계속 늘면 사건 5 재발 |
| **12월** | **2027 휴장일 KRX 공식 발표 대조** | 테이블은 이미 존재(잠정값) — 공식 발표와 diff |
| **매주 월요일 저녁** | `tli_study_origin_eligibility_latest` 최신 origin `eligible` | 신규 ineligible이면 critical 이슈(회귀는 나이 무관 critical) + 사건 9 재발 조사. 기존 ineligible의 재기록은 pass다 |
| 매일 | `tli_datalab_quota_ledger` attempts ≤ 600 | 600 초과면 reuse 실패/spillover 조사 |
| **매주 월요일** | 067 적용·앱 배포 후, 마지막 날짜가 Monday origin과 같고 `attested_at ≤ 월 18:00 KST`인 KOSPI series가 존재 | 아래 SQL의 `attested_series_exists`가 true. false면 16:30 dispatch·0단계 range/record/attest·예산·concurrency 조사. 캐시 row timestamp는 regime provenance가 아니다. 067 전 prod는 기존 049 계약이므로 이 SQL은 스키마 적용 후 사용 |
| 매일 | 평일 run이 Vercel dispatch run_key(`datalab-0900`·`news-0900`·`full-1630`·`full-1900`, 월요일은 `origin-1830` 추가)`:<date>`로 당일 KST에 시작 (`origin-1830`은 19:00 backup에 대체돼 시작하지 않을 수 있음 — 그 경우 `full-1900`의 origin 단계 로그 확인) | **평일에 `schedule` 이벤트 run이 하나라도 보이면 회귀**(일요일 02:00 KST full만 허용). `gh run list --workflow=tli-collect-data.yml --event schedule` |
| **적용 대기 (Todo 16 cycle 시작 전)** | v16의 단일 응답 record+별도 트랜잭션 attest로 v14/v15 미적용 trigger 설계를 대체. 확장 PG17 리허설은 오케스트레이터 실행 후 확인; prod는 Isaac 명시 승인·부록 증거 보존 후 적용, 스키마 먼저 → 앱 나중 | Management API 적용 시 `supabase_migrations.schema_migrations (version, name, statements)`에 `('067', 'tli_kospi_series_attestation', '{}')` 삽입. 적용 전 prod는 기존 049 |
| 배포 후 첫 평일 | 16:30 KST run_key `full-1630:<date>` 시작, KOSPI 10/12~ 행 복구, 10/12 origin manifest 생성, ledger ≤600, 다음 폭락 날 prepare summary의 일봉 적재 warning 유무 | 사건 10 검증 |
| 9/8경 | 8/31 origin 라벨 final → 성숙 후 재판정 eligible 유지 | `label_accounting_incomplete`면 라벨 파이프라인 조사 |
| 매일 | 관측 갭 워치독: 최신 `trading_date`가 2거래일 이상 뒤처지지 않음 | 뒤처지면 warning — DataLab 수집 중단 여부 조사 |
| P1 | legacy 4,880 exclusion reason backfill(추측 금지, 복원 불가는 명시) · flywheel consumer + GSC/GA4 귀속 · DB 월간 증가율 | — |
| 비차단 후속 | 완결 아날로그 곡선 materialize · 옵티마이저 anchor 척도 과제(#105 문서 권고) | — |
| 조사 종결 | ~~7/18 27테마 오비활성화~~ — **정상 확인(2026-07-29)**: 28개 비활성 테마 전부 lifecycle_scores 이력 0(truncation 피해 아님), 25개는 interest 데이터 전무, naver_seen_streak=1(<2 임계값). 저신호 테마의 정상 비활성이며 강제 재활성은 순손해(DataLab 낭비+즉시 재비활성). 조치 불필요. | — |

067 적용 후 Monday watch SQL (target의 DATE를 확인할 거래 가능한 월요일로 바꿔 실행):

```sql
WITH target(monday) AS (VALUES (DATE '2026-10-19'))
SELECT EXISTS (
  SELECT 1
  FROM public.tli_kospi_close_series AS s
  JOIN public.tli_kospi_close_series_attestations AS a ON a.series_id = s.id
  CROSS JOIN target
  WHERE s.finalized_through = target.monday
    AND s.trade_dates[cardinality(s.trade_dates)] = target.monday
    AND a.attested_at <= ((target.monday + TIME '18:00') AT TIME ZONE 'Asia/Seoul')
) AS attested_series_exists;
```

## 9. 성공/완료의 정의 (착각 금지)

- 테스트 green·좋은 retrospective metric·많은 pending prediction·예쁜 차트는 **완료 증거가 아니다.**
- L3(모델 효능)은 사전 고정된 전향 gate(최소 16주)를 **실제로** 통과해야만 인정. 실패 시 효능을 기각하고 L2 유지 — 기준을 바꾸거나 재탐색해 성공으로 만들지 않는다.
- 가격·수익·투자알파 주장은 GT-B(별도, 미착수) 전까지 금지.

# 부록 — 마이그레이션 복구

## Migrations 045–052 Forward Recovery

These migrations define one scientific schema generation. Once any of them has committed, recovery is forward-only. **Never run a down migration** or reconstruct a prior function, trigger, grant, threshold, or scientific state from memory. A transaction wrapper protects an uncommitted migration; it is not a post-deploy rollback mechanism.

### Evidence to preserve before deployment

Create a release directory named by the application Git SHA and record all command exits. Keep the directory outside the deployment host.

1. Record the application Git SHA, migration file SHA-256 values, PostgreSQL version, and the current rows in `supabase_migrations.schema_migrations`.
2. Take both a `pg_dump --schema-only` snapshot and a `pg_dump --data-only` snapshot. Encrypt and access-control the data snapshot because it can contain production data.
3. Export row counts and the exact rows affected by 045 from `model_registry` and `theme_labels`; this is the required preimage for deterministic state recovery.
4. Export `pg_get_functiondef` for TLI functions, `pg_get_triggerdef` for TLI triggers, and `information_schema.role_table_grants` for affected public tables. Preserve the output checksum beside the dump checksums.
5. Confirm the snapshots restore into an isolated PostgreSQL 17 instance before changing production.

Do not continue if a dump is incomplete, its checksum cannot be reproduced, the restore probe fails, or the running application Git SHA is not the reviewed release SHA.

### Migration recovery matrix

| Migration | Preserve and verify | Compatible recovery action |
| --- | --- | --- |
| 045 | Exact pre-change `model_registry` and `theme_labels` rows; revoked legacy RPC grants | Keep containment active. Repair only from the preserved preimage with a reviewed forward-fix; never re-enable legacy promotion RPCs as a rollback shortcut. |
| 046 | Source snapshot parent/observation counts, hashes, functions, and deferred triggers | Retain immutable rows. Restore the canonical function/trigger definitions with a forward migration and re-run byte-equivalence checks. |
| 047 | Membership-history row counts, interval bounds, and current-as-of results | Append or correct history through a reviewed forward-fix; do not collapse history back into current membership. |
| 048 | Versioned label identity, GTA-v2 rows, immutability trigger, and indexes | Keep the five-column identity. Resolve any old-key collision explicitly before considering an older application binary. |
| 049 | Cycles, evidence, attestations, origin manifests, release events, prediction identities, functions, triggers, and grants | Preserve the cycle graph and release ledger. Repair definitions additively; do not drop cycle/evidence rows or restore the old prediction identity. |
| 050 | Collection append function, Git-attestation behavior, observation counts/hashes, and table/function grants | Restore the reviewed exclusive append RPC and exact ACLs through a forward migration; do not reopen direct collection inserts. |
| 051 | Observation validator definition and its parent/row trigger binding | Reapply the reviewed binding fix and validate both parent and observation paths; do not restore the stale `NEW` binding. |
| 052 | Abstain-sentinel guard function/trigger, rejected fixture behavior, and grants | Reapply the canonical guard through a forward migration and repeat malformed-sentinel negative probes. |

### Application rollback decision

An application binary may be rolled back only when its recorded compatibility manifest supports the already-committed database generation. In particular, an application that assumes the pre-048 label identity, the pre-049 prediction identity, direct collection inserts before 050, the stale 051 trigger binding, or no 052 sentinel guard is incompatible. Keep traffic on the current compatible binary or deploy a reviewed compatibility hotfix; do not change the database backward to fit an older binary.

Before choosing an application rollback, compare the candidate binary's Git SHA and database assumptions with the preserved release manifest in a restored PostgreSQL copy. Exercise collection, scientific scoring, lifecycle, canary failure, public hold/resume, and public-view fail-closed behavior there. Production remains frozen if any path is unproved.

### Verification queries

Capture results and checksums before deployment, after deployment, and after any forward-fix.

```sql
SELECT version, name
FROM supabase_migrations.schema_migrations
WHERE version BETWEEN '045' AND '052'
ORDER BY version;

SELECT p.proname, pg_get_functiondef(p.oid)
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname LIKE '%tli%'
ORDER BY p.proname;

SELECT c.relname AS table_name, t.tgname, pg_get_triggerdef(t.oid)
FROM pg_trigger AS t
JOIN pg_class AS c ON c.oid = t.tgrelid
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT t.tgisinternal
  AND (c.relname LIKE 'tli_%' OR c.relname IN ('model_registry', 'theme_labels', 'theme_predictions_v3'))
ORDER BY c.relname, t.tgname;

SELECT table_name, grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('model_registry', 'theme_labels', 'theme_predictions_v3',
                     'tli_collection_runs', 'tli_collection_observations')
ORDER BY table_name, grantee, privilege_type;
```

#### 045 deterministic state recovery

Compare the preserved preimage with the post-045 rows by primary key and write an explicit reviewed repair set. If the preimage was not captured, deterministic restoration of the overwritten scientific state is impossible: stop, keep containment active, and escalate instead of guessing prior values.

#### 048/049 identity collision check

Run this on the restored copy before any older application is considered. Any returned row proves the old four-column label identity cannot represent the current data and blocks application rollback.

```sql
SELECT theme_id, base_date, horizon_days, label_type, count(*) AS versions
FROM public.theme_labels
GROUP BY theme_id, base_date, horizon_days, label_type
HAVING count(*) > 1;
```

Also verify that every scientific prediction still joins its exact cycle, origin, model version, role, and label version. Never delete a colliding version to make this query empty.

#### 050–052 function, trigger, and ACL verification

Diff the normalized `pg_get_functiondef`, `pg_get_triggerdef`, and `role_table_grants` outputs against the reviewed release evidence. Then run the collection append, trigger-binding, Git-SHA compatibility, and abstain-sentinel negative rehearsal suites. A definition-only match without executable probes is insufficient.

### Forward-fix procedure

1. Freeze TLI collection, scientific scoring, promotion, canary, and public-release writers. Keep public exposure fail-closed when release state is uncertain.
2. Restore the preserved schema-only and data-only snapshots into isolated PostgreSQL 17 and reproduce the incident with the exact application Git SHA.
3. Author the smallest additive forward migration from the checked-in 045–052 definitions. Do not edit an already-applied migration and do not change formulas, thresholds, scientific identities, or immutable evidence.
4. Apply the forward-fix to the restored copy. Run the verification queries, affected migration tests, collection rehearsal, lifecycle rehearsal, and public-view probes. Compare counts, hashes, definitions, triggers, and ACLs with the preserved evidence.
5. Take a fresh production backup and checksum, apply the reviewed forward migration once, repeat the same gates, and retain all receipts with the incident record.
6. Unfreeze only the writers whose exact probes pass. Promotion and exposure remain frozen until every scientific gate for the same cycle is again evidenced.

### Stop conditions

Stop the recovery and keep the system fail-closed when any preimage or checksum is missing; the 048/049 collision query returns unexpected rows; a function, trigger, or ACL differs from the reviewed definition; immutable row counts or hashes change; an application binary lacks an explicit compatibility record; a rehearsal fails; or a repair would require editing an applied migration, deleting evidence, or changing a formula, threshold, identity, or scientific state contract.
