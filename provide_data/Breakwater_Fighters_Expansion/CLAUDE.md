# BREAKWATER｜四位追加角色

請將這四位角色接入既有遊戲，保留 REX、RIN、主選單、戰鬥規則和原有素材。這是追加包，請將它放在獨立目錄。不要將新預覽頁或說明檔覆蓋到舊包。解壓後以瀏覽器開啟 preview.html，可選兩位角色、換邊、查看立繪、切換透明格、暫停、單步及調速。預覽頁只展示動作順序，沒有物理或碰撞。

## 選角與檔案

沿用第一排 REX、KENJI、RIN，第二排 VICTOR、LUNA、DIEGO。新增四個小寫資料夾，檔案路徑區分大小寫。接好基本動作和對戰流程後解除對應角色鎖定。

| id | 風格 | 識別色 |
|---|---|---|
| kenji | 空手道、白道服與黑帶 | #E34535 |
| victor | 軍用格鬥、軍綠背心與迷彩褲 | #A3B965 |
| luna | 跆拳道、金色短髮與黃黑運動外套 | #FFBC27 |
| diego | 泰拳、白色手綁帶與紅金拳褲 | #DA393B |

每個資料夾提供下列素材。

- avatar.png 為 384×384 透明頭像，供六格選角和 HUD。請另外畫 P1/P2 外框，勿在圖上烙字。
- portrait.png 為 1024×1536 透明全身立繪，供選角大圖及 VS 畫面。VS 可用容器裁成胸像。只鏡像人物，姓名牌與 UI 保持正向。
- sheet.png 為 2304×2688，三欄六列，每格 768×448。原點 (384,424)。與 REX、RIN 的索引規格相同。每位角色配有自己的 moves.json。
- frames/ 提供緊裁的 18 張透明 PNG。單張使用 moves.json 的 pivotX、pivotY，與圖集原點不可混用。低記憶體裝置或紋理尺寸受限時可以採用這組檔案。避免同時載入圖集及所有單格。
- 共用 harbor.png 是前一包的無人夕陽港口，專案已有時可沿用舊檔。preview-data.js 僅供離線檢視使用。

## 動作與渲染

索引從 0 開始，先橫後縱。0–1 待機，2 格擋，3–4 步行，5 蹲下，6–8 直拳，9–11 高踢，12–14 起跳／騰空／落地，15 受擊，16 失衡，17 倒地。起身重用倒地、蹲姿及待機。待機和步行為雙格循環，格擋和蹲下為定格。各角色的基礎動作共用時序，這一版沒有新增專屬必殺、超必殺、投技和勝利動作。正式接入時別讓未提供的招式索引指向空白格。

1. 四位原圖都向右，舊 RIN 原圖朝左。請按各自 nativeFacing 與遊戲角色面向計算 flipX。不要依 P1/P2 寫死方向。左右互換及同角對戰也要測試。
2. 以 60 ticks/s 讀 animations。起手、命中、收招對應拳腳三張圖，實際停留長度以現有戰鬥邏輯為準。既有傷害、跳躍與位移由原系統執行。不可由影像邊框估算碰撞。
3. 以統一比例渲染，不逐幀拉伸。站高約 400 素材像素，VICTOR 略高、LUNA 略矮。地面陰影與打擊特效另繪。使用高清顯示層，避免先壓到低解析度再拉大。
4. 資源依 Vite base 路徑載入。只預載頭像，在確認對戰組合後載入雙方圖集。單一圖集解碼後約 24 MiB，場景結束後釋放不用的紋理。切換同角色時共用紋理。
5. 實測選角、VS、對打、KO、再戰、左右換邊及手機橫向顯示。檢視手腳、腳底、判定框，依實際遊戲截圖微調。回報已完成與仍需補畫的動作。

## Phaser 3 圖集範例

base 指向本包所在目錄，尾端帶斜線。以下分別在資源載入與建立場景時使用。

```js
for (const id of new Set(selectedIds)) {
  if (!this.textures.exists(id + '-body')) {
    this.load.spritesheet(id + '-body', base + id + '/sheet.png', { frameWidth:768, frameHeight:448 });
  }
  if (!this.cache.json.exists(id + '-moves')) this.load.json(id + '-moves', base + id + '/moves.json');
}
```

```js
function createBody(scene, id, scale) {
  const d = scene.cache.json.get(id + '-moves');
  const body = scene.add.sprite(0,0,id + '-body',0).setOrigin(...d.origin).setScale(scale);
  return function draw(frameName, faceRight, x, y) {
    const frame = d.frames[frameName] ?? d.frames['idle-a'];
    body.setPosition(x,y).setFlipX(faceRight !== (d.nativeFacing === 'right')).setFrame(frame.index);
  };
}
```
