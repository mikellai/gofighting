# BREAKWATER ｜ REX 與 RIN 遠距離必殺技
請直接修改現有遊戲，先檢查動作狀態機、技能表、資源載入、輸入緩衝、碰撞與 CPU。只更換以下兩招，保留 KENJI、所有超必殺、其他角色與原按鍵。不要把預覽頁嵌入遊戲。將本包放在獨立目錄，避免覆蓋專案根目錄的 CLAUDE.md。
## 玩法
- REX special1 改為「破浪拳・蒼雷穿波」。面向右時 ↓↘→＋輕拳。沿用 9/5/17 共 31 步，elapsed 9 從拳面射出藍白雷光，速度 8、飛行距離 480、判定半徑 13，傷害 85、防禦 8。雷電尾跡與壓縮環不造成傷害。
- RIN special2 改為「回風架・碧潮輪」。面向右時 ↓↙←＋輕拳。沿用 3/10/22 共 35 步，elapsed 3 從掌心推出青綠水輪，速度 4.5、距離 510、判定半徑 24，傷害 75、防禦 7。持續旋轉，命中化為水花，只扣血一次。停用舊架招、反擊或防禦事件（若有）。
- 兩招均不耗超必殺能量。面向左時鏡射輸入。維持超必殺優先。停用原近身判定。每位玩家場上限一枚本招飛行物，鏡像對戰按玩家 ID 各自管理。射出前受擊取消，離手後獨立飛行，收招後可自由移動。
## 實作
1. 載入 rex.png、rin.png 與 waves.mjs。原透明角色動作使用 V2 motion.json 或附帶 poses 和 poses.json 的腳底軸心。REX 原生朝右，RIN 原生朝左，只翻轉一次。飛行物方向以世界座標為準。以 60 Hz、站立高度約 142、滿血 1000 為基準，專案尺寸不同時統一換算。起始座標為人物腳底中心，Y 向下。
2. 使用下面的介面，依專案替換變數名稱。每次進入招式初始化 emitted=false。僅在該招施放時建立物件，後續更新放在世界迴圈，即使角色回到待機仍持續執行。凍結時暫停所有邏輯步。
```js
import * as W from './waves.mjs'
const m = W.skills[player.character]
if (m && player.move === m.slot && elapsed === m.release && !emitted && !shot) {
  shot = W.launch(player.character, player.id, player.x, player.feetY, facing)
  emitted = true
}
// 每一固定步，facing 為 1 或 -1
if (shot) {
  const r = W.advance(shot, {
    id:enemy.id, hp:enemy.hp, blocking:enemy.blocking,
    invulnerable:enemy.invulnerable, boxes:enemy.hurtboxes
  }, stageLeft, stageRight)
  shot = r.shot
  if (r.event) resolveWave(r.event)
}
```
3. hurtboxes 使用世界座標 {x,y,w,h} 陣列。自行實作 resolveWave 接入既有傷害系統，僅一次套用 damage、stun、push（含正負方向），防禦至少留 1 HP。事件保留 18 步供演出。回合切換、KO、重開和離場時清除。
4. Canvas2D 使用 W.drawWave(ctx,images[shot.id],shot,quiet) 與 W.burst(ctx,event,age,quiet)。若遊戲使用 Phaser WebGL 可用透明 CanvasTexture 並在繪製後 refresh，注意不要重複鏡射。飛行主體必須使用原 PNG。參照 preview.html 的起手光效、旋轉、水滴、雷光和防禦金色光圈。預覽的空白鍵、固定站距與自動跳躍僅供測試。
5. 更新招式表、訓練說明和 CPU，讓 REX 在中遠距離快速截擊、RIN 用慢速水輪掩護前進。CPU 同樣遵守收招、輸入、射程和場上數量限制。
6. 執行 node test.mjs，再進入遊戲驗證換邊、貼身、防禦、跳躍、鏡像對戰、起手中斷、收招移動、切場清理、超必殺優先和 KENJI 回歸。請直接完成整合並回報修改檔案、實測結果與尚未確認的項目。
