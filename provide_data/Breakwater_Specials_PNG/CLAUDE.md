# BREAKWATER｜六人必殺技與勝利演出

請直接接入現有 Phaser 專案。先檢視原本的角色 ID、動畫狀態、判定、輸入與資源路徑。保留原本兩個基礎包、普攻、碰撞規則及 UI，把這一包放在獨立的 specials/ 資料夾。這是人物和打擊特效素材，不含完整遊戲或傷害判定資料。缺少基本角色時用原先的 Fighters 與 Expansion 兩包補足。

## 先預覽

解壓縮後直接開啟 preview.html。點選角色、招式，或單獨檢視兩種特效。可換向、切換透明格、暫停、逐格與變速。示範中所有招式會重複，自動顯示一次預設的命中效果。這些位置及相對時間僅供看圖。正式戰鬥須由碰撞結果與角色物理位置驅動。harbor.png 沿用舊包場景，只為預覽。preview-data.js 是預覽用的資料副本。

## 每個角色資料夾

| 檔案 | 規格及用法 |
|---|---|
| sheet.png | 2304×2688，三欄六列，每格 768×448。原點 (384,424)，Phaser setOrigin(0.5,424/448) |
| frames/ | 同一組 18 張緊裁透明單格，用各自 pivotX/w 和 pivotY/h 作原點 |
| effects.png | 1536×1024，三欄兩列，每格 512×512，中心原點 |
| fx/ | 0.png 至 5.png，與特效圖集對應 |
| specials.json | 招式名稱、指令、每格 ticks、幀索引、原始面向與特效資料 |

所有索引由 0 起算，先橫後縱。圖集和單張擇一載入，選角確認後才載入對戰雙方。若 GPU 無法支援 2688 高度，改用單格圖。高清渲染保持統一縮放倍率，不把每格強行拉伸到相同的可見身高。地面陰影獨立繪製。

| 人物索引 | 用途 |
|---|---|
| 0–2、3–5、6–8 | special1、special2、special3 各自的起手、主動作、收招 |
| 9–11 | victory 勝利。最後一格保持到轉場，停用攻擊判定 |
| 12–17 | super 超必殺。每兩格依序對應起手、有效、收招，實際遊戲可重新分配 |

## 接入規則

1. RIN 原生朝左，其餘朝右。原圖在左右換邊時由程式鏡像。畫面朝向與開始出招時的方向保持一致。以圖集固定腳底錨點繪製。單張使用 Canvas 時先平移至世界錨點，鏡像後從 (-pivotX,-pivotY) 開始畫。
2. 每秒 60 ticks。moves 的 phaseTicks 是起手、有效及收招建議值。animations 是預覽用關鍵幀時序。遊戲已有相同招式時以現有出招指令、取消窗口、傷害與停頓邏輯為準。不要以播放完成事件追加傷害。新角色的指令為預設建議，超必殺優先且須滿能量。數字依角色面向，2 下、6 前、4 後、3 下前、1 下後，LP/HP/LK/HK 分別為輕拳、重拳、輕腳、重腳。
3. RIN 的回風架先作格反判定，成功才接反擊；沒有格反時不生成掌擊火花。多段超必殺按現有段 ID 觸發，前段用 hit，最後一段用 superHit。單次命中事件僅生成一個效果。揮空時不顯示，格擋沿用既有防禦效果。
4. 讀 fx.animations 與 fx.ticks，普通命中索引 0–2、超必殺命中索引 3–5。中心對準世界座標的碰撞交疊中心，放在人物前方、HUD 後方。以一般透明混合開始，播放完回收。previewPoint、previewAt、previewLift 僅供預覽，遊戲中不要再疊加跳躍高度。
5. 新資源名稱使用角色專有前綴，避免與原包同名。保留 GitHub Pages 子目錄支援。實際演示六位的所有招式、勝利、鏡像與再戰，檢查出招時序、判定位置、特效清除、人物縮放及手機橫向，回報已測和待修項目。

## Phaser 3 範例

以下 root 指向本資料夾，含尾端斜線。對戰雙方相同 ID 僅載入一次，場景更換時檢查快取。

```js
function loadSpecials(scene, root, id) {
  const key = id + '-sp', path = root + id + '/';
  if (!scene.textures.exists(key)) scene.load.spritesheet(key,path+'sheet.png',{frameWidth:768,frameHeight:448});
  if (!scene.textures.exists(key+'-fx')) scene.load.spritesheet(key+'-fx',path+'effects.png',{frameWidth:512,frameHeight:512});
  if (!scene.cache.json.exists(key)) scene.load.json(key,path+'specials.json');
}
function setSpecialPose(scene, body, id, move, index, facingRight) {
  const key = id + '-sp', d = scene.cache.json.get(key);
  const list = d.animations[move];
  const f = list[Math.max(0, Math.min(index, list.length-1))];
  body.setTexture(key, d.frames[f.frame].index).setOrigin(...d.origin);
  body.setFlipX(facingRight !== (d.nativeFacing === 'right'));
}
```

招式結束時切回基本圖集與其原點。人物及特效檔名對照另見 roster.csv。
