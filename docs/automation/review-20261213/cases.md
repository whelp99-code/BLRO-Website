# 국내 사례 20건 — 2026-12-13 후속 기술 검토

기존 직접 조회의 403은 당시의 응답이다. 이번에는 공개 검색에 수록된 제조사 상세 페이지의 본문을 모두 열어 `lib/external-evidence.ts`의 개별 사실과 비교했다. 일부 페이지가 수집된 시점은 검토일보다 이르다. 원문을 확인했다는 뜻이지 현재의 운영 상태, 개인별 수행 이력, 고객명 재사용 권한 또는 BLRO 계약 실적을 확인했다는 뜻이 아니다.

아래 문장은 **제조사 공개 사례로 한정한 검토안**이다. 번호는 기존 판정표와 같다. 제조사가 명시한 요구 사항과 실제 구성, 제품 기능과 도입 효과를 구분했다. 고객명·성과는 작성자 외 확인과 사이트 소유자의 기록이 있어야 한다. 로고 사용은 포함하지 않는다.

| 번호 · 원문 | 확인 위치 | 권장 문구 | 제외하거나 별도로 확인할 점 |
|---|---|---|---|
| [01 어노테이션 AI](https://www.sangfor.com/kr/success-stories/hci-gogaeg-salye-ai-aepeullikeisyeon-seobeo-gasanghwa-tonghab-unyeong-gwanli) | Challenges 1 / Solutions | AI 애플리케이션 서버 6대와 GPU 자원을 HCI로 통합 관리 | GPU 수량·무중단 보장 제외 |
| [02 조선일보](https://www.sangfor.com/kr/success-stories/hci-seobeo-tonghab-gasanghwa-gogaeg-salye-joseonilbo) | Solutions 첫 문단 및 구매비 비교 | 물리 서버 9대를 HCI로 이전 | 제조사 표기 40%는 기존 9대 재구매 비용 대비 구매비다. 운영비·총비용 아님. 산정 시점과 가격 조건 없이는 비율 제외 |
| [03 CJ대한통운](https://www.sangfor.com/success-stories/cj-logistics) | Sangfor’s Solution / Experience | HCI 기반 aDesk로 가상 데스크톱 접근을 관리 | 전사 적용 규모·비용 절감 제외 |
| [04 대상](https://www.sangfor.com/kr/success-stories/wano-gogaeg-salye-daesang) | 본문 제목 / Solutions | 본사와 베트남·태국 법인 간 생산관리 정보 동기화에 기존 VPN망을 활용 | 제목에 비용 65%가 있으나 분모·기간 불명. 제목의 WANO와 그림 설명의 SD-WAN을 같은 제품으로 단정하지 않음 |
| [05 게임조선](https://www.sangfor.com/kr/success-stories/hci-seobeo-tonghab-gasanghwa-gogaeg-salye-geimjoseon) | 본문 제목 / Solutions | 여러 게임 서비스 서버를 HCI로 통합 관리 | 최대 확장 규모를 해당 고객의 설치 수로 해석하지 않음 |
| [06 금강종합건설](https://www.sangfor.com/kr/success-stories/ngaf-gogaeg-salye-geumgangjonghabgeonseol) | Solutions 1–2 | NGAF와 IAG를 함께 사용해 네트워크와 내부 애플리케이션을 관리 | 사고 방지·생산성 향상 보장 제외 |
| [07 GS건설](https://www.sangfor.com/kr/success-stories/vdi-gogaeg-salye-gsgeonseol) | Solutions 1–3 | 분양사무소에서 씬 클라이언트로 본사 가상 데스크톱 환경에 접속 | 전체 사업장 확대 해석 금지 |
| [08 한신대학교](https://www.sangfor.com/kr/success-stories/hanshin-university) | Solutions 첫 문단 | Dell 서버 3대와 HCI로 물리 환경을 가상화 | 3대는 구성 장비 수이며 이전한 원본 서버 수로 단정하지 않음 |
| [09 켄싱턴](https://www.sangfor.com/kr/success-stories/ngaf-case-study-kensington-hotels-resorts) | Solutions 1·3 | NGAF·IAG·ES를 연계한 XDDR 구성 | 원문 제품 약칭 유지. 현재 제품 번들로 확대하지 않음 |
| [10 KV Materials](https://www.sangfor.com/kr/success-stories/hci-seobeo-tonghab-gasanghwa-gogaeg-salye-kv-materialsgu-samseongkoning) | Challenges / Solutions | SAP ERP·MES 등을 운영하던 물리 환경을 HCI 기반 프라이빗 클라우드로 전환 | 현재 법인 관계나 인증 범위 제외 |
| [11 LG생활건강](https://www.sangfor.com/kr/success-stories/sd-wan-lgsaenghwalgeongang-guchug) | Challenges 1·3 / Solutions 1·4 | SIER로 VPN과 LTE 백업 회선을 구성하고 지점 네트워크를 중앙 관리 | 카운터 600개 이상은 접속 과제, 지점 400개 이상은 관리 대상. 합계·전수 배포 수로 쓰지 않음 |
| [12 락앤락](https://www.sangfor.com/kr/success-stories/ngaf-gogaeg-salye-lagaenlag) | [공식 목록](https://www.sangfor.com/kr/success-stories) 2024-01-03 항목 / Solutions와 NGAF 구성도 | 한국과 중국의 네트워크 연결을 위한 VPN 구성 변경 | 등록 주소 끝 `rakaenrak` 대신 공식 목록의 `lagaenlag` 사용 제안. 기존 주소가 삭제됐다고 단정하지 않음 |
| [13 롯데건설](https://www.sangfor.com/kr/success-stories/vdi-losdegeonseol) | Challenges / Solutions 1·3–5 | 플랜트 3D 업무에 HCI 기반 aDesk, GPU 공유, 2차 인증과 반출 통제 적용 | E3D·SP3D는 호환성 요구. 인증이나 전 버전 지원으로 쓰지 않음 |
| [14 LS산전](https://www.sangfor.com/kr/success-stories/wano-gogaeg-salye-lssanjeon) | 본문 제목 / Challenges / Solutions 마지막 항목 | 본사와 베트남·중국 등 해외 법인 간 ERP 전송 및 화상회의 경로 개선 | 해외 사업장 회선 비용은 제목 50%, 본문 50% 이상. 기간과 비교 요금제 미확인으로 비율 제외 |
| [15 LS메탈](https://www.sangfor.com/kr/success-stories/wano-gogaeg-salye-lsmetal) | Challenges / Solutions / 구성도 | 본사와 베트남 법인 간 데이터 전송에 WANO 적용 | LS산전의 절감률을 인용하지 않음 |
| [16 메디치이앤에스](https://www.sangfor.com/kr/success-stories/hci-gogaegsalye) | Challenges 첫 항목 / Solutions | 교육 콘텐츠 서버 가상화와 기존 VMware 가상 머신 이전 지원 | 물리 서버 가상화와 가상 머신 이전을 구분. 전량 이전 완료·파일 형식 단정 제외 |
| [17 시큐아이](https://www.sangfor.com/kr/success-stories/hci-gogaeg-salye-secui) | Challenges / Solutions 1·5 | 보안 통합운영 센터의 인프라 통합과 NFV 기반 가상 방화벽 운영 지원 | 제품 운영 지원과 실제 상시 운영을 구분 |
| [18 SK건설](https://www.sangfor.com/kr/success-stories/iam-inteonesjeobgeunjeeo-skgeonseol) | Solutions | 해외 현장의 인터넷 접근과 트래픽을 IAM으로 관리 | 당시 고객명 사용. 클라우드 계정 권한 서비스와 구분 |
| [19 유니드](https://www.sangfor.com/kr/success-stories/iam-gogaeg-salye-yunideu) | Solutions / 구성도 | IAM으로 사용자별 인터넷 접근과 업무 트래픽을 관리 | 계정 수·성과 보장 제외 |
| [20 ZWCAD](https://www.sangfor.com/kr/success-stories/ngaf-gogaeg-salye-zwcad) | Client Overview / Solutions 1 | 지더블유캐드코리아의 NGAF 기반 내부망과 서버 영역 분리 | 브랜드와 국내 법인 표기를 구분하고 탐지율 제외 |

**결정 전 확인:** 위 문구로 변경하면 기존 해시를 쓰지 않는다. 특히 12번은 원문 주소도 `lib/external-evidence.ts`, `docs/sangfor-korea-case-evidence.md`, 새 승인 기록의 `evidenceRefs`에서 맞춰야 한다. 최종 문구·주소·확인일을 확정한 뒤 `createExternalEvidenceDigest`로 계산한다. 원문은 당시 상포코리아 수행 주체에 관한 별도 증빙을 대신하지 않는다.
