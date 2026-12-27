# Steam Price Compass — Steam 国区史低与当前地区比价（浏览器扩展）

当前版本：**扩展 v1.0.0**（`manifest.json`）/ **用户脚本 v1.0.0**（`steam-price-compass.user.js`）

一个基于 **Chrome / Edge Manifest V3** 的浏览器扩展：在 Steam 商店的 app / sub / bundle 页面显示国区历史最低价、国区当前最低价，并自动检测 Steam 当前商店地区，在下方显示该地区当前价格、折合人民币以及与国区当前售价的对比颜色。

![检测地区为菲律宾时的实际运行效果（示例）](preview.png)

## 当前功能

1. **国区历史最低价**：日期、商店、折扣和价格。
2. **国区当前最低价**：若当前价格就是历史最低，显示绿色的“国区当前为历史最低价”；否则显示蓝色的“国区当前最低价是在”。
3. **自动检测到的 Steam 地区当前价格**：
   - 自动检测 Steam 当前商店地区，显示该地区的当前价格并折算成人民币。
   - 地区名称随检测结果变化，例如 `菲律宾区当前价格：…`、`美国区当前价格：…`、`日本区当前价格：…`；检测到 Steam 国区（CN）时显示 `国区当前价格：…`。
   - 折合人民币与 Steam 国区当前售价比较：更便宜 → 整行绿色 (`#a4d007`)；更贵 → 整行红色 (`#ff5c5c`)；相等、国区价格缺失或汇率缺失 → 保持默认颜色（汇率完全不可用时仍显示当地价格并标注“折合人民币暂不可用”）。
   - **检测不到 Steam 地区时，默认不显示第三行内容**，也不会发起第三行所需的价格/汇率请求；原有两行不受影响。
   - 检测到地区但该地区没有价格时，同样不显示第三行；若连国区史低数据也没有，则清空加载占位文字。
4. **国区没有售价的游戏**：
   - 页面仍有购买选项、但国区没有史低/当前价数据时，仍会单独显示第三行（自动检测到的地区价格 + 折合人民币）；没有国区价格时不进行红绿比较。
   - 页面上完全没有购买选项（例如“您所在的地区目前不提供此物品”的锁区页面）时，会改用 Steam 的 `appdetails` 接口按 URL 中的 appId 查询检测地区的当前价，并在页面右下角显示固定的浮动比价面板。若检测地区也没有价格，或检测不到地区，则不显示面板。

![检测到国区不可售时的右下角浮动价格面板](preview-region-blocked.png)

## 安装（普通浏览器）

### Edge

1. 地址栏打开 `edge://extensions/`
2. 打开 **开发人员模式**
3. 点击 **加载解压缩的扩展**
4. 选择本目录（包含 `manifest.json` 的 `steam-price-compass` 文件夹）
5. 打开或刷新 Steam 商店页面（例如 `https://store.steampowered.com/app/620/`）

### Chrome

1. 地址栏打开 `chrome://extensions/`
2. 打开右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择本目录并刷新 Steam 商店页面

### 通过 Steam++ 加载

1. 解压 `steam-price-compass-v1.0.0.zip`。
2. 打开 Steam++ 网络加速的脚本配置，选择添加脚本，选择本地文件。
3. 选择解压出来的 `steam-price-compass.user.js`。
4. 重启加速，刷新 Steam 商店页面即可。

> Steam++ 这里加载的是单文件用户脚本 `steam-price-compass.user.js`，不是把整个扩展文件夹当作浏览器扩展安装。如果已经在 Chrome / Edge 加载了本扩展，请不要同时启用 Steam++ 里的同款脚本，避免重复显示。

> 扩展不依赖 Steam++ 的脚本注入功能；但它仍然需要浏览器能访问所需的接口域名。如果本地网络无法直连，可继续让 Steam++ 的加速/代理覆盖浏览器流量。

## 文件结构

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | 扩展配置：Chrome / Edge Manifest V3，声明内容脚本匹配页面、后台 Service Worker、接口域名权限 |
| `content.js` | 注入 Steam 页面的主体逻辑（由用户脚本移植并继续维护） |
| `background.js` | Service Worker：代内容脚本发起 `fetch`，绕开 MV3 内容脚本的跨域限制 |
| `steam-price-compass.user.js` | 独立的单文件用户脚本版（Steam++ / Tampermonkey 用；与浏览器扩展二选一，不要同时启用） |
| `icon16.png`、`icon48.png`、`icon128.png` | 16 / 48 / 128 px 图标（位于根目录） |
| `preview.png`、`preview-region-blocked.png` | 实际渲染效果预览图 |
| `README.md` | 本说明文档 |
| `LICENSE` | GPL-3.0 许可证文本（原脚本为 GPL v3 or later） |

## 实现与数据来源

- **国区历史最低价 / 国区当前最低价**：沿用原始脚本使用的 AugmentedSteam 价格接口 `https://api.augmentedsteam.com/prices/v2`。
- **Steam 地区检测**（按优先级）：
  1. `CC_OVERRIDE` 配置（非空且为两字母代码时）；
  2. 页面 DOM：`#application_config[data-userinfo]` 的 JSON 中 `country_code`（例如 `"country_code":"PH"`）。这是页面**实际显示的地区**，也是正常情况下的主要检测来源；
  3. `document.cookie` 里的 `steamCountry=XX`（备用；注意 Steam 的 `steamCountry` 实际是 HttpOnly Cookie，普通页面 JavaScript 通常读不到它，因此不能只依赖这一项）；
  4. 页面 URL 的 `?cc=XX` 参数（例如 `?cc=ph`、`?cc=us`）。
  - 以上都无法得到有效的两字母地区代码时，视为检测不到：不显示第三行，也不请求第三行的数据。
- **检测地区与国区的当前商店价格**：直接调用 Steam 商店接口，显式带 `cc=<检测到的地区>` 和 `cc=cn`：
  - sub 包：`/api/packagedetails?packageids=<id>&cc=…`（返回里带有 `currency`）
  - bundle：`/actions/ajaxresolvebundles?bundleids=<id>&cc=…`（该接口不带货币代码；扩展会通过 `appdetails` 对 bundle 内首个 app 探测该地区的 `currency`）
  - 无购买选项的 app 页面兜底：`/api/appdetails?appids=<appid>&cc=…&filters=price_overview,basic`
- **任意货币→CNY 汇率**：优先 `https://api.augmentedsteam.com/rates/v1?to=CNY`（一次返回全部货币→CNY 的汇率表），失败时按检测到的货币动态请求 Frankfurter、ExchangeRate-API、open.er-api.com、jsDelivr currency-api；汇率表缓存在 `localStorage` 12 小时（新缓存键 `steam_price_compass_fx_cny_rates_v2`）。
- **颜色**：`#a4d007` 绿色用于“国区当前为历史最低价”和“折合人民币比国区便宜”；`#ff5c5c` 红色用于“比国区贵”；蓝色 `#7cb8e4` 用于“国区当前最低价是在”。第三行的链接也带同色内联样式，避免被 Steam 的链接颜色覆盖。
- **扩展网络层**：内容脚本里的 `GM_xmlhttpRequest` 由兼容层转发给 `background.js`；后台只允许访问 `store.steampowered.com`、`api.augmentedsteam.com` 及上述汇率接口域名，并限制为 GET / POST。

## 对比原脚本：修改与新增内容

原脚本《Steam历史最低价格查询》（原作者：**软妹币玩家、byzod**，GPL-3.0-or-later）只会在购买选项处显示“历史最低价”和“当前最低价”两行。当前 **Steam Price Compass** 在此基础上做了以下修改与新增：

| 类别 | 原脚本 | 当前版本 |
| --- | --- | --- |
| 第三行价格 | 没有第三行 | 自动检测 Steam 当前商店地区，在原有两行下方新增该地区的当前价格 |
| 地区检测 | 只按用户脚本自己的 `cc` 逻辑（`CC_OVERRIDE`、可读 cookie、默认 `cn`）请求史低数据 | 优先 `CC_OVERRIDE`；其次读取页面 `#application_config[data-userinfo]` 的 `country_code`（修复 Steam 的 `steamCountry` Cookie 为 HttpOnly、`document.cookie` 读不到的问题）；再回退到可读 cookie 与 URL 的 `?cc=`。检测不到地区时**默认不显示第三行**，也不发起第三行的价格/汇率请求 |
| 人民币折算 | 无 | 按检测到的地区货币动态获取→CNY 汇率：AugmentedSteam 全量汇率表优先，Frankfurter / ExchangeRate-API / open.er-api / jsDelivr 动态回退；汇率表缓存在 `localStorage` 12 小时 |
| 比价颜色 | 无 | 把检测地区价格折合人民币，与 Steam 国区当前人民币售价比较：更便宜时第三行整行绿色 `#a4d007`，更贵时整行红色 `#ff5c5c`；相等、缺少国区价格或汇率时保持默认颜色。汇率完全不可用时仍显示当地价格并标注“折合人民币暂不可用” |
| 文案与颜色 | 仅“历史最低价… / 当前最低价…”两行；没有“国区”前缀 | 三处提示加“国区”：`国区历史最低价是…`、`国区当前为历史最低价`、`国区当前最低价是在`；“当前为历史最低价”改为绿色，另一句改为蓝色 `#7cb8e4`。第三行地区名称随检测结果变化（如 菲律宾区 / 美国区 / 日本区 / 国区） |
| 国区没有售价的游戏 | 没有国区史低数据时清空占位，不显示价格 | 页面有购买选项时仍显示检测地区的第三行；完全没有购买选项（如“地区不提供此物品”）时，app 用 `appdetails` 按 appId 取价并在右下角显示固定浮动面板；无购买选项的 sub / bundle 用 URL 中的 id 查询。检测地区也没有价格时不显示空面板或空第三行 |
| 价格数据源与接口兼容 | 只用 AugmentedSteam 的 `prices/v2` 取两行史低数据 | 保留原史低接口；新增 Steam 商店接口：sub 用 `packagedetails`、bundle 用 `ajaxresolvebundles`、无购买选项时用 `appdetails`；并修复当前接口下 bundle 数据位于 `prices["bundle/<id>"]`、bundle id 必须以数字提交、`recorded_formatted` 与 `lowest.url` 缺失时分别回退到 `timestamp` 与 `urls.history` 等兼容问题 |
| 请求方式与容错 | 用户脚本内直接使用 `GM_xmlhttpRequest` | 第三行异步加载，不阻塞原有两行；价格/汇率失败只降级显示或不显示第三行，不影响前两行。浏览器扩展版新增 `background.js` Service Worker 代理 `fetch`，内容脚本通过 `chrome.runtime.sendMessage` 通信，并对可访问域名与 GET/POST 方法做白名单限制 |
| 分发形态 | Steam++ 用户脚本 | 同时提供单文件用户脚本 `steam-price-compass.user.js` 和 Chrome / Edge Manifest V3 浏览器扩展（`manifest.json` + `content.js` + `background.js` + 根目录图标），项目版本统一为 **1.0.0** |

## 可行性说明与边界

- 原脚本只依赖 Steam 商店 DOM 操作与 `GM_xmlhttpRequest`；这两项在 Chrome / Edge MV3 里都有对应实现（内容脚本 + 后台 Service Worker），因此移植可行且已完成。
- 扩展只在 `https://store.steampowered.com/app/*`、`/bundle/*`、`/sub/*` 运行。
- 仍需浏览器所在网络能访问 `store.steampowered.com`、`api.augmentedsteam.com` 以及备用汇率域名；接口返回结构或 Steam 页面结构变化可能导致功能失效。
- 地区检测依赖 Steam 页面里的 `#application_config[data-userinfo]`、cookie 或 URL 的 `?cc=` 参数；如果 Steam 修改了地区存储方式或都取不到，第三行会按设计隐藏。
- 未上架 Chrome Web Store / Edge 商店，属于本地加载的未打包扩展；浏览器可能显示开发者模式提示。
- 仅支持 Chromium 系（Chrome / Edge）。Firefox、Safari 未做适配。
- 本项目与 Valve / Steam / Steam++（Watt Toolkit）官方无关。

## 更新与卸载

- 修改本目录文件后，在扩展管理页点击该扩展的 **重新加载**，再刷新 Steam 页面。
- 卸载时，在扩展管理页移除本扩展，并可按需恢复 Steam++ 中的旧脚本。

## 来源与许可

- 原始脚本：《Steam历史最低价格查询》，原作者 **软妹币玩家、byzod**，GPL-3.0-or-later。
- 当前项目 **Steam Price Compass** 相对原脚本的修改与新增内容见上文对比表；衍生扩展沿用 **GPL-3.0-or-later**，详见 `LICENSE`。
