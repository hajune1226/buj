# 브르주 할리팔리

163층 타워의 유리창 24,348장을 리프트를 타고 닦는 3D 멀티플레이 게임.
같은 방 코드로 들어온 친구들과 한 건물을 같이 닦는다. 돈과 장비는 각자.

## 실행

```bash
npm install
npm start        # http://localhost:3000
```

## Render 배포

- New → Web Service → 이 저장소 선택
- Build Command: `npm install`
- Start Command: `npm start`
- Instance Type: Free

무료 서버는 15분 동안 접속이 없으면 잠들고, 잠들 때 서버의 저장 파일이 지워진다.
각 플레이어 브라우저에 남은 기록을 접속할 때 다시 보내므로, 친구들이 다시 들어오면 진행이 복구된다.
