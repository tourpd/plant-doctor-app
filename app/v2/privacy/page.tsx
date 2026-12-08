// 포토닥터 농사일지 개인정보 처리방침
export const metadata = { title: "개인정보 처리방침 · 포토닥터 농사일지" };

const h = { fontSize: 20, fontWeight: 900, marginTop: 22 } as const;

export default function Privacy() {
  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: 18, fontSize: 17, lineHeight: 1.6, color: "#17261c" }}>
      <a href="/v2" style={{ color: "#1f6b3b", fontWeight: 800 }}>← 농사일지로 돌아가기</a>
      <h1 style={{ fontSize: 26, fontWeight: 900, marginTop: 12 }}>개인정보 처리방침</h1>
      <p>펀토리(한국농수산TV, 이하 &quot;회사&quot;)는 포토닥터 농사일지에 가입한 분의 개인정보를 아래와 같이 다룹니다. 가입하지 않고 쓰는 분의 밭 정보와 일지는 그분 휴대폰에만 저장되며 회사가 모으지 않습니다.</p>

      <h2 style={h}>1. 모으는 것</h2>
      <ul>
        <li>가입할 때: 이름, 휴대폰 번호, 본인이 정한 숫자 4자리(알아볼 수 없게 바꿔 저장)</li>
        <li>앱을 쓰면서: 밭 이름, 밭 위치(지번·경계), 작물, 면적, 재배 방식, 쓰는 장비, 휴대폰 알림 주소</li>
        <li>선택 동의한 분만: 판매·행사 안내 수신 동의 여부와 동의한 날</li>
      </ul>

      <h2 style={h}>2. 쓰는 곳</h2>
      <ul>
        <li>밭 정보를 보관해 휴대폰을 바꿔도 그대로 보여 드리기</li>
        <li>위성 사진으로 밭 상태를 확인하고, 이상이 보이면 알림 보내기</li>
        <li>영농 상담과 서비스 안내 연락</li>
        <li>선택 동의한 분께만: 한국농수산TV의 농자재·행사 안내(문자·전화)</li>
      </ul>

      <h2 style={h}>3. 보관 기간</h2>
      <p>탈퇴할 때까지 보관하고, 탈퇴하면 바로 지웁니다. 앱의 &quot;내 정보 → 탈퇴&quot;에서 직접 지울 수 있습니다.</p>

      <h2 style={h}>4. 맡겨서 처리하는 곳</h2>
      <ul>
        <li>Google(Firebase): 가입 정보와 밭 정보 저장</li>
        <li>Vercel: 앱 서버 운영</li>
      </ul>
      <p>위 회사의 서버는 국외에 있을 수 있습니다. 회사는 가입 정보를 다른 곳에 팔거나 넘기지 않습니다.</p>

      <h2 style={h}>5. 가입한 분의 권리</h2>
      <p>언제든 내 정보를 보거나 고치거나 지워 달라고 할 수 있고, 판매·행사 안내는 언제든 끊을 수 있습니다. 동의하지 않아도 가입 없이 앱을 쓸 수 있습니다.</p>

      <h2 style={h}>6. 문의</h2>
      <p>펀토리(한국농수산TV) 대표 조세환 · tourpd@naver.com · 010-8216-1253</p>

      <p style={{ color: "#5b6b60", marginTop: 22 }}>시행일: 2026년 12월 8일</p>
    </main>
  );
}
