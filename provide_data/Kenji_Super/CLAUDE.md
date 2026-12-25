# BREAKWATER  /  KENJI  /  赤雷・天轟波
請直接整合到現有遊戲。只替換 KENJI 的 super 雷鳴雙掌。保留 special1 赤雷氣功波、其他招式、原超必殺耗氣和重拳映射。更新選單、訓練表、CPU。預覽用空白鍵和無限氣，正式遊戲沿用 236236+HP，方向相對角色，優先於一般必殺。不要嵌入 preview.html。
## 動作
沿用 V2 motion.json animations.super 的 12 個姿勢、44 ticks（60 Hz，從 0 起算）。起手成功扣一次氣。在 elapsed 11 凍結雙方、計時器及飛行物 32 個展示步，只更新蓄力演出和招名，完成一次後解除。若已有超必殺停頓則合併。elapsed 16 雙掌伸直時生成一次，停用舊近身攻擊及原 superHit 事件。出掌前被中斷則不發射，離手後獨立更新。回合結束清空。
## 接線
以 import * as nova from './nova.mjs' 載入，與 chi.mjs 分開。以示範人物高度約 142、地面為 feetY、向下為正。若專案比例不同請統一轉換世界座標、受擊框和擊退量。
```js
// 出掌當下
shot = nova.launch(player.id, player.x, player.feetY, player.facing) // facing 為 1 或 -1
// 每個邏輯步
const result = nova.advance(shot, {id:enemy.id, hp:enemy.hp, blocking:enemy.blocking,
  invulnerable:enemy.invulnerable, boxes:enemy.hurtboxes}, stageLeft, stageRight)
shot = result.shot
if (result.event) resolveSuper(result.event)
```
hurtboxes 為世界座標 {x,y,w,h} 陣列。resolveSuper 需接上現有傷害管線，僅一次套用 damage、stun、push（帶正負方向）。滿血 1000 時直擊 320，防禦 32 且保留至少 1 HP。擊中即消耗。測試近身、左右換邊、牆角、防禦和高跳。預覽高跳高度 200，正式版依跳躍軌跡測試，勿擅改全員跳高。
## 演出
載入 nova.png，使用 novaFX(ctx,image,phase,x,y,dir,age,progress,quiet)。Canvas2D 可直接繪製，Phaser WebGL 可用動態 CanvasTexture 並在畫完後 refresh。每步清空特效層。參考 preview.html 的 draw 函式。quiet 開啟時關閉震動及額外粒子。
- charge 在掌心，progress 由 0 到 1，含凍結共 48 步。壓暗舞台，保留 HUD。
- flight 使用 shot.x、shot.y、shot.dir、shot.age，progress 0。火焰尾跡不造成傷害。
- hit 或 block 在 event.x + dir * 59、event.y，35 步內 progress 由 0 到 1。直擊紅金爆裂，防禦藍白光環。震動限制於前 11 步，HUD 保持固定。
