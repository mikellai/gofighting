# BREAKWATER｜KENJI 赤雷氣功波

請在現有 Phaser 專案直接修改 KENJI 的 special1。保留 V2 的其餘招式、角色、輸入、立繪及動作圖。preview.html 是獨立視覺示範，請勿以 iframe 取代遊戲。

1. 先檢查目前技能註冊表與 motion.json。將震岳掌改名赤雷氣功波，更新訓練招式表、CPU 及所有 UI。沿用面向相對方向 236 + LP（右向 ↓↘→ + F，左向 ↓↙← + F，改鍵跟隨 LP）。保留超必殺優先權。單一玩家場上已有氣功波時不能再發射，依玩家 ID 判斷，兩位 KENJI 互不共用限制。
2. 將 chi.mjs 引入戰鬥邏輯。以 480×270、60 步/秒為單位，保留 special1 原始 8/5/16 時序。進入時鎖定面向，起手階段受擊則取消。elapsed 從 0 開始，第一次到 8 時只發射一次。移除舊掌擊的近戰判定與固定時間命中效果，避免重複扣血。保留 V2 六張施放動作。每次技能實例單獨保存 emitted 旗標。
3. 固定步進時依下方流程實作。p.x 和 feetY 為腳底世界座標，dir 是 1 或 -1。boxes 是對手當步的世界受擊矩形陣列，欄位 x,y,w,h，原點左上。防禦沿用遊戲的一般攻擊格擋規則，包含站防與蹲防，依來波方向判定。invulnerable 包含倒地無敵。投射物獨立更新至命中、消失或回合結束。暫停及打擊停頓時凍結。新回合、切場、重置、訓練重來均清空。預設雙方飛行物互穿，能同時命中。
~~~js
import {launch,advance,skill,anchor} from './chi.mjs'
// 使用者進入 special1 時確認沒有未消失的波
if (p.character === 'kenji' && p.move === 'special1' && p.elapsed === skill.release && !p.emitted) {
  p.emitted = true
  shots.set(p.id, launch(p.id,p.x,p.feetY,p.lockedDir))
}
// 狀態機之外，每模擬步每顆只跑一次
for (const [owner,shot] of shots) {
  const enemy = getEnemySnapshot(owner)
  const result = advance(shot,enemy,stage.left,stage.right)
  if (result.shot) shots.set(owner,result.shot)
  else shots.delete(owner)
  if (result.event) events.push(result.event)
}
~~~
4. 將示例中的名稱適配現有專案。event 包含 type、owner、target、x、y、damage、stun、push。用原系統統一結算連段、能量、擊退和 KO，避免二次削血。每波只命中一次，直擊 90，格擋 9 並保留至少 1 HP。核心半徑 13，速度每步 5.5，最大飛行距離 460。需要調整時修改 chi.mjs 的 skill。近身使用掃掠碰撞。AI 在對方中遠距離且無在途波時可使用，仍須走一般輸入流程。
5. 載入 chi.png 為 3 欄 2 列透明圖集，每格 512×512。用 Phaser load.spritesheet。第 3 格為集氣，顯示於前掌；0–2 為飛行，frame = Math.floor(shot.age/3)%3，顯示寬高 63 邏輯單位，球體中心為 shot.x、shot.y。向左時 setFlipX(true)，原點 X 使用 1-anchor[frame]，朝右用 anchor[frame]，Y 固定 0.5。命中後第 4 格 6 步、第 5 格 8 步，大小 83，格擋縮小至 43。渲染時套用世界鏡頭與高清縮放，碰撞不含尾焰。
6. 執行 node test.mjs 及專案測試。實測近距離、遠距離、兩種朝向、格擋、跳過、鏡像對戰、出手前被打斷、發出後被打斷、連按與回合重置。提供截圖和實測結果。
