// 브라우저 코드에서도 쓴다. lib/site는 환경 변수 검증(zod)을 끌어오므로 여기서 가져오지 않는다.
export const company = {
  name: "주식회사 베를로",
  representative: "박재민",
  registrationNumber: "420-87-02727",
  address: "경기도 하남시 미사강변중앙로7번안길 25, C동 314호",
  phone: "010-8896-1260",
  email: "jm.park@blro.co.kr",
  since: "2023년 8월",
  partnership: "Sangfor 플래티넘 파트너",
  replyWithin: "영업일 1일 이내",
} as const
