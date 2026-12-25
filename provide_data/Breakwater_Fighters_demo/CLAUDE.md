# BREAKWATER｜戰鬥素材接入

請先查看 preview.html、兩份 moves.json 和現有 Phaser 專案。保留其他功能、既有物理、輸入、角色狀態機、出招時序及勝負判定，將本包素材接入目前的渲染層，完成測試並交付截圖。不要把預覽頁嵌入遊戲。

## 素材

- harbor.png 是單層無人物場景，保持原始比例。建議角色基線位於可視高度 88%，站高約 55～57%。腳下陰影、特效、血條和倒數由程式獨立繪製。
- rex/ 和 rin/ 各有透明 portrait.png，供選角及 VS 使用。REX 原生朝右，RIN 朝左。反向時只鏡像人物。
- 每人 sheet.png 為三欄六列，每格 768×448，索引從左到右、從上到下，由 0 開始。原點設在每格 (384,424)。frames/ 另有相同的 18 張緊裁單幀，搭配 moves.json 使用。正式遊戲只載入其中一種，避免重複佔用記憶體。若裝置不支援大圖集，改載單格 PNG。
- moves.json 的 frames 提供 index、相對路徑、寬高及單張原點。單張用 pivotX/w 和 pivotY/h，若自行用 Canvas 鏡像，先平移到角色世界錨點，再 scale(-1,1)，於 (-pivotX,-pivotY) 繪圖。不可為每幀分別拉伸至同一高度。
- 以高清畫布顯示，平滑縮放，邏輯座標獨立。不要先壓到 480×270 再放大。若沿用低解析度物理世界，先做座標轉換並在高清渲染層繪製。

## 動作與時序

每秒 60 ticks。animations 提供建議播放順序。待機和步行為雙格循環，格擋、蹲下為定格。直拳和高踢有起手、伸展、回收三張專用圖。跳躍有起跳、騰空、落地。受擊、失衡、倒地可組合為擊倒。起身重用蹲姿與待機。這是基礎關鍵幀包，尚無專屬必殺技、超必殺技、勝利或全套中間幀。未涵蓋的狀態保留原專案對應動畫。

1. 用既有邏輯的 startup、active、recovery 對應攻擊索引 6/7/8 與 9/10/11。只在有效期顯示伸展幀。不要依 PNG 矩形決定碰撞或另外觸發傷害。
2. 跳躍時由物理控制位置，依離地、空中、著地切圖。地面角色只移動世界錨點，避免重複位移。KO 保持 down，普通起身用 getup。
3. 執行專案建置並實測雙方換邊、同角、受擊、倒地、跳躍和出招。以判定框檢查拳套、靴尖與有效距離。微調渲染偏移，不擅改平衡。檢查手機橫向及桌面。
4. 用現有專案的 base URL 載入資源，確認 GitHub Pages 子目錄可用。預覽頁與 preview-data.js 僅供開發對照。

## Phaser 3 圖集接法

以下為 JavaScript 片段。將 base 設為專案實際靜態資源目錄，包含尾端斜線。load 放在 preload 階段，建立角色放在 create 階段。

```js
for (const id of ['rex','rin']) {
  this.load.spritesheet(id+'-body',base+id+'/sheet.png',{frameWidth:768,frameHeight:448});
  this.load.json(id+'-moves',base+id+'/moves.json');
}
```

```js
function makeActor(scene,id,x,y,scale) {
  const d=scene.cache.json.get(id+'-moves');
  const body=scene.add.sprite(x,y,id+'-body',0).setOrigin(...d.origin).setScale(scale);
  return function render(frameName,faceRight,screenX,screenY) {
    body.setPosition(screenX,screenY).setFlipX(faceRight !== (d.nativeFacing==='right'));
    body.setFrame(d.frames[frameName].index);
  };
}
```
