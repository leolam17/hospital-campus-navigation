# 全院樓層平面圖重設實作計畫

**Goal:** 重畫 A、B、C 座全部 25 層，讓每層有符合功能的房間配置、連續走廊、明確門口與交通核心入口，並讓 2D、3D 和路線共享這些幾何資料。

**Architecture:** `campus.json` 描述各層輪廓、房間、設備、走廊及核心入口。`campus.py` 以同一幾何建立 POI、連通圖並驗證門口和交通核心。`MapView.tsx` 與 `Campus3D.tsx` 共用 floor plan 幾何，渲染房間、連續走廊邊界及交通入口。

**Tech Stack:** Python, FastAPI, React, TypeScript, SVG, pytest, Vite.

## Global Constraints

- 三棟大樓共 25 層全部重新分區，室外院區及跨樓連接保持可用。
- 所有可到達房間、獨立等候空間、店舖、育嬰室、祈禱室及親子洗手間都有明確房間輪廓與走廊門口。
- 飲水機、販賣機、ATM 和服務櫃台仍作設備或服務點，貼牆或放入凹位。
- 每個樓梯與升降機核心都有面向通道的入口，路線節點落在門口。
- 2D 圖、3D 樓層及路線圖共用同一份幾何和拓樸資料。
- 不新增外部執行依賴。

---

### Task 1: 建立全樓層空間一致性測試

**Files:**
- Modify: `tests/test_multicore_layouts.py`
- Modify: `tests/test_redrawn_layouts.py`
- Modify: `tests/test_frontend_geometry.py`

- [ ] 測試 25 層都有獨立 footprint，房間、走廊及交通核心落在 footprint 範圍內。
- [ ] 測試所有房間有門口方向與所屬走廊，門口位於房間邊界並接觸該走廊。
- [ ] 測試等候室、家屬休息室、育嬰室、祈禱室、親子洗手間及店舖建成房間 POI。
- [ ] 測試設備類 amenities 仍使用點位，且不在走廊主通行面中心。
- [ ] 測試全部樓梯／升降機入口點落在核心外牆邊界並接上公開或受限指定走廊。
- [ ] 先執行新測試，確認失敗原因是現行資料和輸出缺少上述條件。

### Task 2: 擴充樓層資料載入與拓樸驗證

**Files:**
- Modify: `campus.py`
- Modify: `tests/test_multicore_layouts.py`

- [ ] 支援 amenity 以 `representation: room` 轉成帶門口的房間 POI，沿用原 POI ID 和別名。
- [ ] 支援點位 amenity 以牆邊凹位資料繪製，不建立虛假的房間面積。
- [ ] 為樓梯／升降機分離核心幾何中心與入口節點，路線連到入口節點。
- [ ] 驗證門口邊、入口邊、通道接觸、房間／核心 footprint containment 及每層路網連通性。
- [ ] 執行後端測試，確認既有跨樓路線與停用設施案例仍可用。

### Task 3: 重畫三棟大樓 25 層幾何

**Files:**
- Modify: `campus.json`
- Modify: `tests/test_multicore_layouts.py`

- [ ] A 座按停車轉乘、入口大堂、門診、影像、檢驗透析復康、婦幼、日間治療分別配置 8 層。
- [ ] B 座按住院登記、出院、天橋轉乘、內外科病房、婦幼、兒科、復康及隔離分別配置 11 層。
- [ ] C 座按後勤、急症分流、急症影像觀察、手術、深切治療及高依賴照護分別配置 6 層。
- [ ] 每層使用清楚主通道、交叉連絡道或多翼組團，避免全棟只靠一條走廊。
- [ ] 將每層等候／家屬空間、商店、育嬰室、祈禱室與親子洗手間移成獨立房間，消除重複 POI。
- [ ] 設備圖標安排在牆邊凹位，樓梯／升降機保留跨層對齊並補齊入口資料。
- [ ] 驗證每層各指定 POI 到入口、跨層核心及同層目的地均存在合法路線。

### Task 4: 更新 2D 與 3D 平面圖渲染

**Files:**
- Modify: `frontend/src/model.ts`
- Modify: `frontend/src/MapView.tsx`
- Modify: `frontend/src/Campus3D.tsx`
- Modify: `frontend/src/style.css`
- Modify: `tests/test_frontend_geometry.py`

- [ ] 使用房間輪廓及門口方向繪製牆線開口。
- [ ] 走廊底色連成完整空間，僅描繪合併後的外圍邊界，不顯示重疊矩形內框。
- [ ] 樓梯與升降機畫出核心輪廓、入口缺口及由走廊朝向入口的方向符號。
- [ ] 房間 amenities 以房間顯示，設備 amenities 以圖標顯示。
- [ ] 3D 樓層採用相同 footprint、房間、門口和核心入口座標。
- [ ] 建置 TypeScript/Vite 並執行前端幾何測試。

### Task 5: 全院路線與畫面驗收

**Files:**
- Modify: relevant tests and floor data only when an issue is found.

- [ ] 執行完整 pytest 套件與 `npm run build`。
- [ ] 驗證巴士站至急症分流、停車位至兒科探訪、A6 準備區至內視鏡，以及各樓層代表性房間路線。
- [ ] 在瀏覽器核對 A、B、C 各棟代表樓層及 A6，確認走廊邊界、門口、等候室、設施及路線疊圖。
- [ ] 檢查窄螢幕時地圖可縮放、房間標籤未遮住入口及主通道。
- [ ] 修正所有阻塞路線、懸空房門、圖標遮擋及標籤越界問題後重跑完整驗證。
