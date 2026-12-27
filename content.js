// Steam Price Compass —— Steam 国区史低与当前地区比价 · 浏览器扩展内容脚本（Chrome / Edge，Manifest V3）
// 基于原作者的用户脚本《Steam历史最低价格查询》移植并持续修改；原版作者：软妹币玩家、byzod
// 相对原脚本的修改见 README.md 的“对比原脚本：修改与新增内容”。
// 许可证：GPL-3.0-or-later
// 与用户脚本的区别：GM_xmlhttpRequest 由本文件底部的兼容层转发给 background.js，
// 由后台 Service Worker 发起网络请求，避免 MV3 内容脚本的跨域限制。

(() => {
'use strict';

// 显示样式
// 0 = 显示在购买按钮上面
// 1 = 显示在购买信息框上面
const INFO_STYLE = 1;

// 文本颜色
const COLOR_IS_ALLTIME_LOW = "#a4d007";      // “当前为历史最低价”：绿色
const COLOR_CURRENT_LOW_LABEL = "#7cb8e4";   // “当前最低价是在”：Steam 原来的蓝色
const COLOR_CHEAPER_THAN_CN = "#a4d007";      // 折合人民币比国区便宜：绿色
const COLOR_PRICEY_THAN_CN = "#ff5c5c";        // 折合人民币比国区贵：红色

// 货币区域覆盖，两个字母的国家代号,大小写均可
// 空字符（""）代表不覆盖，使用steam的cookie中steamCountry的值
// 见 https://zh.wikipedia.org/wiki/ISO_3166-1 或 https://en.wikipedia.org/wiki/ISO_3166-1
// 常用 美国USD:"us", 中国CNY: "cn", 英国GBP: "uk", 日本JPY: "jp", 俄国RUS: "ru"
const CC_OVERRIDE = "";

// 货币符号
const CURRENCY_SYMBOLS = {
    'AED': 'DH',
    'AUD': 'A$',
    'BRL': 'R$',
    'CAD': 'CDN$',
    'CHF': 'CHF',
    'CLP': 'CLP$',
    'CNY': '¥',  // Chines Yuan
    'COP': 'COL$',
    'CRC': '₡',    // Costa Rican Colón
    'EUR': '€',    // Euro
    'GBP': '£',    // British Pound Sterling
    'HKD': 'HK$',
    'IDR': 'Rp',
    'ILS': '₪',    // Israeli New Sheqel
    'INR': '₹',    // Indian Rupee
    'JPY': '¥',    // Japanese Yen
    'KRW': '₩',    // South Korean Won
    'MXN': 'Mex$',
    'MYR': 'RM',
    'NGN': '₦',    // Nigerian Naira
    'NOK': 'kr',
    'NZD': 'NZ$',
    'PEN': 'S/.',
    'PHP': '₱',    // Philippine Peso
    'PLN': 'zł',   // Polish Zloty
    'PYG': '₲',    // Paraguayan Guarani
    'RUB': 'pуб',
    'SAR': 'SR',
    'SGD': 'S$',
    'THB': '฿',    // Thai Baht
    'TRY': 'TL',
    'TWD': 'NT$',
    'UAH': '₴',    // Ukrainian Hryvnia
    'USD': '$',    // US Dollar
    'VND': '₫',    // Vietnamese Dong
    'ZAR': 'R ',
};

// 查询历史低价包括的商店
const STORES = [
    "steam",
    // "amazonus",
    // "impulse",
    // "gamersgate",
    // "direct2drive",
    // "origin",
    // "uplay",
    // "indiegalastore",
    // "gamesplanet",
    // "indiegamestand",
    // "gog",
    // "nuuvem",
    // "dlgamer",
    // "humblestore",
    // "squenix",
    // "bundlestars",
    // "fireflower",
    // "humblewidgets",
    // "newegg",
    // "coinplay",
    // "wingamestore",
    // "macgamestore",
    // "gamebillet",
    // "silagames",
    // "itchio",
    // "gamejolt",
    // "paradox"
];

// ===== 第三行：自动检测到的 Steam 地区当前价格 =====
// 自动检测 Steam 商店地区（CC_OVERRIDE > steamCountry cookie > URL 的 cc 参数）。
// 检测到地区后，在原来两行下方追加该地区的当前价格和折合人民币。
// 检测不到地区时，不显示第三行。
const SHOW_REGION_PRICE = true;

// 用于与第三行对比的 Steam 国区（CN）当前售价
const CN_COUNTRY = "cn";

// 任意货币→CNY 汇率的本地缓存（所有货币共用一个表），默认 12 小时
const FX_CACHE_TTL = 12 * 60 * 60 * 1000;
const FX_CACHE_KEY = "steam_price_compass_fx_cny_rates_v2";

// 备用汇率接口：按检测到的货币代码动态拼接 URL，并取出 1 单位该货币可兑换的人民币数
const FX_PER_CURRENCY_APIS = [
    {
        url: currency => "https://api.frankfurter.dev/v1/latest?base=" + encodeURIComponent(currency) + "&symbols=CNY",
        pick: d => d && d.rates && d.rates.CNY
    },
    {
        url: currency => "https://api.exchangerate-api.com/v4/latest/" + encodeURIComponent(currency),
        pick: d => d && d.rates && d.rates.CNY
    },
    {
        url: currency => "https://open.er-api.com/v6/latest/" + encodeURIComponent(currency),
        pick: d => d && d.rates && d.rates.CNY
    },
    {
        url: currency => "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/" + encodeURIComponent(currency.toLowerCase()) + ".json",
        pick: (d, c) => d && d[c.toLowerCase()] && d[c.toLowerCase()].cny
    },
];


// 在app页和愿望单页显示史低价格
let urlMatch = location.href.match(/(app|sub|bundle)\/(\d+)/);
let appId = "";
let type = "";
let subIds = [];
let bundleids = [];
if (urlMatch && urlMatch.length == 3) {
    type = urlMatch[1]
    appId = urlMatch[2];
}

// console.log('[史低]: ' + type + ' : ' + appId + ', requesting data info...'); // DEBUG

// 获取subs
document.querySelectorAll("input[name=subid]")
    .forEach(sub => subIds.push(sub.value));
// 获取bundles
document.querySelectorAll("input[name=bundleid]")
    .forEach(sub => bundleids.push(sub.value));

let cc = "cn";
if (CC_OVERRIDE.length > 0) {
    // 使用覆盖的货币区域
    cc = CC_OVERRIDE;
} else {
    // 使用默认的的货币区域
    let ccMatch = document.cookie.match(/steamCountry=([a-z]{2})/i);
    if (ccMatch !== null && ccMatch.length == 2) {
        cc = ccMatch[1];
    }
}

let detectedRegion = detectSteamRegion();
AddLowestPriceTag(appId, type, subIds, bundleids, STORES.join(","), cc, location.protocol, detectedRegion);

// 自动检测 Steam 当前商店地区；检测不到返回空字符串
function detectSteamRegion() {
    let override = String(CC_OVERRIDE || "").trim().toLowerCase();
    if (override.length > 0) {
        return /^[a-z]{2}$/.test(override) ? override : "";
    }
    // Steam 的 steamCountry cookie 是 HttpOnly，document.cookie 通常读不到。
    // 页面实际显示的地区保存在 #application_config 的 data-userinfo.country_code 中。
    try {
        let configEl = document.querySelector("#application_config[data-userinfo]")
            || document.querySelector("[data-userinfo]");
        if (configEl) {
            let raw = configEl.getAttribute("data-userinfo");
            if (raw) {
                let info = JSON.parse(raw);
                let code = String((info && info.country_code) || "").trim().toLowerCase();
                if (/^[a-z]{2}$/.test(code)) {
                    return code;
                }
            }
        }
    } catch (e) {
        // 解析 data-userinfo 失败时继续尝试其他来源
    }
    // 兼容非 HttpOnly 环境下的 cookie
    let ccMatch = document.cookie.match(/steamCountry=([a-z]{2})/i);
    if (ccMatch !== null && ccMatch.length == 2) {
        return ccMatch[1].toLowerCase();
    }
    // 没有 cookie 时，再看一下 URL 上是否有 Steam 的 ?cc=xx 地区参数
    try {
        let ccParam = new URL(location.href).searchParams.get("cc");
        if (ccParam && /^[a-z]{2}$/i.test(ccParam)) {
            return ccParam.toLowerCase();
        }
    } catch (e) {
        // ignore malformed URL
    }
    return "";
}

// 在商店页添加史低信息
async function AddLowestPriceTag(appId, type = "app", subIds = [], bundleids = [], stores = "steam", cc = "cn", protocol = "https", region = "") {
    let regionCode = String(region || "").toLowerCase();
    let showRegionPrice = SHOW_REGION_PRICE && /^[a-z]{2}$/.test(regionCode);

    // 史低信息容器们
    let lowestPriceNodes = {};

    // 统计subid
    let findSubIds = [];
    if (type == "bundle") {
        // bundle就一个, 视作subid
        findSubIds.push(appId);
    } else if (type == "app" || type == "sub") {
        // app/sub/bundle 可能有好多
        findSubIds = subIds.slice();
        if (bundleids.length > 0) {
            findSubIds.push.apply(findSubIds, bundleids);
        }
    }

    // 寻找每一个subid的购买按钮，生成史低信息容器们
    findSubIds.forEach(subId => {
        let gameWrapper = null;
        try {
            gameWrapper = document.querySelector('.game_area_purchase_game input[value="' + subId + '"]');
            switch (INFO_STYLE) {
                case 0:
                    gameWrapper = gameWrapper.parentNode.parentNode.querySelector('.game_purchase_action');
                    break;
                case 1:
                    gameWrapper = gameWrapper.parentNode.parentNode;
                    break;
            }
        } catch (ex) {
            gameWrapper = null;
        }
        if (gameWrapper) {
            let lowestInfo = document.createElement("div");
            lowestInfo.className = "game_lowest_price";
            lowestInfo.innerText = "正在读取历史最低价格...";
            switch (INFO_STYLE) {
                case 0:
                    gameWrapper.prepend(lowestInfo);
                    break;
                case 1:
                    gameWrapper.append(lowestInfo);
                    break;
            }
            lowestPriceNodes[subId] = lowestInfo;
        }
    });

    // 目标购买选项。若页面一个购买选项都没有（常见于国区不可售的游戏），
    // 后续使用 Steam appdetails 按 appId 取价，并显示独立的价格面板。
    let targetIds = Object.keys(lowestPriceNodes);
    let regionTargetIds = targetIds;
    let needsAppPriceFallback = showRegionPrice && targetIds.length === 0 && type == "app";
    if (showRegionPrice && targetIds.length === 0 && (type == "sub" || type == "bundle")) {
        // sub / bundle 页面没有购买选项时，URL 里的 appId 本身就是 subid / bundleid
        regionTargetIds = [appId];
    }

    // 仅在检测到 Steam 地区时才请求第三行所需的价格；检测不到则什么都不显示
    let regionPricePromise = showRegionPrice
        ? getSteamRegionPrices(regionCode, null, type, appId, bundleids, protocol, regionTargetIds)
            .catch(err => { console.log('[史低]: ' + regionCode + ' 区价格获取失败 ' + err); return null; })
        : Promise.resolve(null);
    let cnPricePromise = showRegionPrice
        ? getSteamRegionPrices(CN_COUNTRY, "CNY", type, appId, bundleids, protocol, regionTargetIds)
            .catch(err => { console.log('[史低]: 国区价格获取失败 ' + err); return null; })
        : Promise.resolve(null);
    // 页面完全没有购买选项时（国区不可售等），app 页面用 appdetails 兜底
    let appRegionPricePromise = needsAppPriceFallback
        ? getSteamAppRegionPrice(regionCode, null, appId, protocol)
            .catch(err => { console.log('[史低]: ' + regionCode + ' 区价格获取失败 ' + err); return null; })
        : Promise.resolve(null);
    let appCnPricePromise = needsAppPriceFallback
        ? getSteamAppRegionPrice(CN_COUNTRY, "CNY", appId, protocol)
            .catch(err => { console.log('[史低]: 国区价格获取失败 ' + err); return null; })
        : Promise.resolve(null);

    // 获取sub们的数据
    let data = null;
    try {
        data = await GettingSteamDBAppInfo(appId, type, subIds, stores, cc, protocol);
        if ((typeof data == 'string'))
            data = JSON.parse(data);
    } catch (err) {
        console.log('[史低]: ' + err);
    }

    // console.log('[史低]: app ' + appId + ' data : %o', data); // DEBUG

    // 解析data（当前 AugmentedSteam 接口把 app / sub / bundle 都放在 prices 下）
    let appInfos = [];
    let priceData = (data && data.prices) ? data.prices : {};
    if (type == "bundle") {
        // 兼容旧版接口把 bundle/<id> 放在顶层的返回格式
        let info = priceData["bundle/" + appId] || (data && data["bundle/" + appId]);
        if (info) {
            appInfos.push({ Id: appId, Info: info });
        }
    } else if (type == "app" || type == "sub") {
        for (let key in priceData) {
            let appid = key.replace(new RegExp('(app|sub|bundle)/'), "");
            if (!isNaN(appid)) {
                appInfos.push({ Id: appid, Info: priceData[key] });
            }
        }
    }
    data = priceData;
    // console.log('[史低]: app ' + appId + ' metaInfo: %o', metaInfo); // DEBUG
    // console.log('[史低]: app ' + appId + ' appInfos: %o', appInfos); // DEBUG

    // 如果查到国区史低 info，写入原有的两行
    let cnRendered = {};
    if (appInfos.length > 0) {

        // 为每一个sub或bundle添加史低
        appInfos.forEach(app => {
            let lowestInfo = lowestPriceNodes[app.Id];

            if (lowestInfo) {
                lowestInfo.innerHTML =
                    // 历史最低
                    '国区历史最低价是&nbsp;'
                    + '<span style="cursor:help;text-decoration:underline;" title="' + (app.Info.lowest.recorded_formatted || app.Info.lowest.timestamp) + '">'
                    + new Date(app.Info.lowest.timestamp).toLocaleDateString()
                    + '</span>&nbsp;时在&nbsp;'
                    + '<a target="_blank" href="' + (app.Info.lowest.url || app.Info.urls.history || "#") + '"> '
                    + app.Info.lowest.shop.name
                    + '</a>&nbsp;中的&nbsp;'
                    + '<span class="discount_pct">-' + app.Info.lowest.cut + '%</span>'
                    + '<a target="_blank" title="查看价格历史" href="' + app.Info.urls.history + '"> '
                    + GETSymbol(app.Info.lowest.price.currency) + ' ' + app.Info.lowest.price.amount
                    + '</a>'

                    // 第二行
                    + '<br />'

                    // // 进包次数
                    // + '进包&nbsp;<a target="_blank" title="查看进包信息"  href="' + app.Info.urls.bundles + '"'
                    // + (app.Info.bundles && app.Info.bundles.live.length > 0
                    //     ? ' style="color:#0d0" title="' + app.Info.bundles.live.length + ' 个正在销售的慈善包"'
                    //     : '')
                    // + '> '
                    // + app.Info.bundles.count
                    // + ' </a>&nbsp;次，'

                    // 当前最低
                    + (app.Info.current.price.amount <= app.Info.lowest.price.amount
                        ? '<span class="game_purchase_discount_countdown" style="color:' + COLOR_IS_ALLTIME_LOW + ';">国区当前为历史最低价</span>，在'
                        : '<span style="color:' + COLOR_CURRENT_LOW_LABEL + ';">国区当前最低价是在</span>')
                    + '&nbsp;'
                    + '<a target="_blank" href="' + app.Info.current.url + '"> '
                    + app.Info.current.shop.name
                    + '</a>&nbsp;中的&nbsp;'
                    + '<span class="discount_pct">-' + app.Info.current.cut + '%</span>'
                    + '<a target="_blank" title="查看价格信息"  href="' + app.Info.urls.info + '"> '
                    + GETSymbol(app.Info.current.price.currency) + ' ' + app.Info.current.price.amount
                    + '</a>';
                cnRendered[String(app.Id)] = true;
            }
        });
    } else {
        // 国区没有这款游戏 / 接口没有返回史低数据：不再提前清空占位，
        // 只要菲律宾区有价格，下面仍然会写入第三行。
        console.log('[史低]: get lowest price failed, data = %o', data);
    }

    // 第三行：自动检测到的 Steam 地区当前价格 + 折合人民币。
    // 只有检测到地区且取到该地区价格时才显示；检测不到时不显示第三行内容。
    if (showRegionPrice) {
        if (targetIds.length > 0) {
            let regionPrices = await regionPricePromise;
            let cnPrices = await cnPricePromise;

            for (let i = 0; i < targetIds.length; i++) {
                let id = targetIds[i];
                let lowestInfo = lowestPriceNodes[id];
                if (!lowestInfo) continue;
                let regionPrice = regionPrices && regionPrices[String(id)] ? regionPrices[String(id)] : null;
                if (!regionPrice) {
                    // 检测不到本地区价格：不显示第三行；若国区两行也没有，则清掉加载占位
                    if (!cnRendered[String(id)]) lowestInfo.innerHTML = "";
                    continue;
                }
                let cnPrice = cnPrices && cnPrices[String(id)] ? cnPrices[String(id)] : null;
                let fxRate = await getCurrencyToCnyRate(regionPrice.currency);
                let regionLine = buildRegionPriceHtml(regionPrice, fxRate, cnPrice, regionCode);
                if (cnRendered[String(id)]) {
                    lowestInfo.innerHTML += '<br />' + regionLine;
                } else {
                    // 占位文字被这一行替换，避免残留“正在读取历史最低价格...”
                    lowestInfo.innerHTML = regionLine;
                }
            }
        } else if (needsAppPriceFallback) {
            // 页面上没有购买选项（如“您所在的地区目前不提供此物品”）：
            // 用 appdetails 查询 app 级价格，并显示独立的浮动比价面板。
            let regionPrice = await appRegionPricePromise;
            let cnPrice = await appCnPricePromise;
            if (regionPrice) {
                let fxRate = await getCurrencyToCnyRate(regionPrice.currency);
                showStandaloneRegionPrice(buildRegionPriceHtml(regionPrice, fxRate, cnPrice, regionCode));
            }
        } else if (type == "sub" || type == "bundle") {
            let regionPrices = await regionPricePromise;
            let cnPrices = await cnPricePromise;
            let key = String(appId);
            let regionPrice = regionPrices && regionPrices[key] ? regionPrices[key] : null;
            if (regionPrice) {
                let cnPrice = cnPrices && cnPrices[key] ? cnPrices[key] : null;
                let fxRate = await getCurrencyToCnyRate(regionPrice.currency);
                showStandaloneRegionPrice(buildRegionPriceHtml(regionPrice, fxRate, cnPrice, regionCode));
            }
        }
    } else {
        // 检测不到 Steam 地区（或关闭了第三行）：不显示第三行，清理没有国区内容的加载占位
        for (let id in lowestPriceNodes) {
            if (!cnRendered[String(id)]) {
                lowestPriceNodes[id].innerHTML = "";
            }
        }
    }

    // 返回史低info
    return Promise.resolve(lowestPriceNodes);
}
function GETSymbol(currency) {
    return currency in CURRENCY_SYMBOLS ? CURRENCY_SYMBOLS[currency] : currency;
}

// 通用：用 GM_xmlhttpRequest 发 GET 并解析 JSON
function gmGetJson(url, timeout = 15000) {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "GET",
            url: url,
            timeout: timeout,
            onload: function (response) {
                try {
                    let text = response.responseText || response.response;
                    resolve((typeof text == "string") ? JSON.parse(text) : text);
                } catch (err) {
                    reject(err);
                }
            },
            onerror: function (error) { reject(error); },
            ontimeout: function () { reject(new Error("timeout")); }
        });
    });
}

// 从 Steam 的格式化价格字符串（如 "P1,234.50"）中取出数字
function parseSteamFormattedPrice(text) {
    if (text == null) return null;
    let m = String(text).replace(/,/g, "").match(/([0-9]+(?:\.[0-9]+)?)/);
    if (!m) return null;
    let n = Number(m[1]);
    return isFinite(n) ? n : null;
}

const regionCurrencyCache = {};

// 获取指定 Steam 地区的货币代码（ajaxresolvebundles 的返回不带 currency 字段时使用）
async function getSteamRegionCurrency(country, protocol, appIdHint) {
    let key = String(country || "").toLowerCase();
    if (key === "cn") return "CNY";
    if (key === "ph") return "PHP";
    if (regionCurrencyCache[key]) return regionCurrencyCache[key];

    let probeIds = [];
    if (appIdHint && /^\d+$/.test(String(appIdHint))) probeIds.push(String(appIdHint));
    for (let candidate of ["620", "413150", "105600"]) {
        if (probeIds.indexOf(candidate) === -1) probeIds.push(candidate);
    }
    for (let i = 0; i < probeIds.length; i++) {
        let id = probeIds[i];
        try {
            let requestUrl = protocol + "//store.steampowered.com/api/appdetails?appids="
                + encodeURIComponent(id) + "&cc=" + encodeURIComponent(key)
                + "&l=english&filters=price_overview";
            let json = await gmGetJson(requestUrl);
            let entry = json && json[id];
            let currency = entry && entry.success && entry.data && entry.data.price_overview && entry.data.price_overview.currency;
            if (currency) {
                regionCurrencyCache[key] = String(currency).toUpperCase();
                return regionCurrencyCache[key];
            }
        } catch (err) {
            console.log('[史低]: ' + key + ' 区货币识别失败 ' + id + ' : ' + err);
        }
    }
    return null;
}

// 用 Steam appdetails 接口查询整个 app 在指定地区的当前价格
// （用于国区不可售、页面上没有购买选项的 app 页面）
async function getSteamAppRegionPrice(country, expectedCurrency, appId, protocol) {
    let requestUrl = protocol + "//store.steampowered.com/api/appdetails?appids="
        + encodeURIComponent(appId) + "&cc=" + country + "&l=english&filters=price_overview,basic";
    let json = await gmGetJson(requestUrl);
    let entry = json && json[appId];
    if (!entry || !entry.success || !entry.data || !entry.data.price_overview) return null;
    let price = entry.data.price_overview;
    return {
        amount: price.final / 100,
        regular: price.initial / 100,
        discount: price.discount_percent || 0,
        currency: String(price.currency || expectedCurrency || "").toUpperCase(),
        url: "https://store.steampowered.com/app/" + appId + "/?cc=" + country
    };
}

// 用 Steam 商店接口查询指定地区（cc）的当前价格
// 返回 { [id]: { amount, regular, discount, currency, url } }
async function getSteamRegionPrices(country, expectedCurrency, type, appId, bundleids, protocol, targetIds) {
    let prices = {};
    let ids = (targetIds || []).map(String);
    let bundleSet = {};
    if (type == "bundle") {
        bundleSet[String(appId)] = true;
    } else {
        (bundleids || []).forEach(x => { bundleSet[String(x)] = true; });
    }
    let bundleTargets = ids.filter(id => bundleSet[id]);
    let subTargets = ids.filter(id => !bundleSet[id]);
    let tasks = [];

    // sub 包：packagedetails 一次只接受一个 packageids（逗号分隔多个会返回 400），所以逐个查
    subTargets.forEach(id => {
        let requestUrl = protocol + "//store.steampowered.com/api/packagedetails?packageids="
            + encodeURIComponent(id) + "&cc=" + country + "&l=english";
        let task = gmGetJson(requestUrl).then(json => {
            let entry = json && json[id];
            if (!entry || !entry.success || !entry.data || !entry.data.price) return;
            let price = entry.data.price;
            let currency = String(price.currency || expectedCurrency || "").toUpperCase();
            if (!currency) return;
            prices[id] = {
                amount: price.final / 100,
                regular: price.initial / 100,
                discount: price.discount_percent || 0,
                currency: currency,
                url: "https://store.steampowered.com/sub/" + id + "/?cc=" + country
            };
        }).catch(err => {
            console.log('[史低]: ' + country + ' 区价格请求失败 ' + requestUrl + ' : ' + err);
        });
        tasks.push(task);
    });

    // bundle：ajaxresolvebundles 支持逗号分隔的多个 bundleid
    if (bundleTargets.length > 0) {
        let requestUrl = protocol + "//store.steampowered.com/actions/ajaxresolvebundles?bundleids="
            + bundleTargets.map(x => encodeURIComponent(x)).join(",") + "&cc=" + country + "&l=english";
        let task = gmGetJson(requestUrl).then(async json => {
            if (!Array.isArray(json)) return;
            let bundleCurrency = expectedCurrency || null;
            if (!bundleCurrency && json.length > 0) {
                let hintAppId = null;
                for (let i = 0; i < json.length && !hintAppId; i++) {
                    let candidate = json[i];
                    if (candidate && candidate.appids && candidate.appids.length > 0) {
                        hintAppId = candidate.appids[0];
                    }
                }
                bundleCurrency = await getSteamRegionCurrency(country, protocol, hintAppId);
            }
            if (!bundleCurrency) return;
            json.forEach(entry => {
                if (!entry || entry.bundleid == null) return;
                let id = String(entry.bundleid);
                if (bundleTargets.indexOf(id) === -1) return;
                let amount = parseSteamFormattedPrice(entry.formatted_final_price);
                if (amount == null) return;
                prices[id] = {
                    amount: amount,
                    regular: parseSteamFormattedPrice(entry.formatted_orig_price),
                    discount: entry.discount_percent || 0,
                    currency: String(bundleCurrency).toUpperCase(),
                    url: "https://store.steampowered.com/bundle/" + id + "/?cc=" + country
                };
            });
        }).catch(err => {
            console.log('[史低]: ' + country + ' 区价格请求失败 ' + requestUrl + ' : ' + err);
        });
        tasks.push(task);
    }

    await Promise.all(tasks);
    return prices;
}

// 根据 Steam 国家代码取中文地区名称，用于第三行文案与悬停提示
function getRegionLabel(country) {
    let code = String(country || "").toLowerCase();
    if (code === "cn") return "国区";
    if (/^[a-z]{2}$/.test(code)) {
        try {
            let name = new Intl.DisplayNames(["zh-CN"], { type: "region" }).of(code.toUpperCase());
            if (name && name !== code.toUpperCase()) {
                return name.endsWith("区") ? name : name + "区";
            }
        } catch (e) {
            // Intl.DisplayNames 不可用时退回地区代码
        }
    }
    return code ? code.toUpperCase() + "区" : "当前地区";
}

// 生成第三行：“<检测到的地区>当前价格 + 折合人民币”的 HTML
// cnPrice 为 Steam 国区当前价格；折合人民币低于/高于国区价时，整行显示绿色/红色
function buildRegionPriceHtml(regionPrice, fxRate, cnPrice, regionCode) {
    if (!regionPrice || regionPrice.amount == null) {
        return "";
    }

    let currency = String(regionPrice.currency || "").toUpperCase();
    let amount = Number(regionPrice.amount);
    let amountText = isFinite(amount)
        ? amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : regionPrice.amount;
    let symbol = currency ? GETSymbol(currency) : "";
    let priceText = (symbol ? symbol + ' ' : '') + amountText;
    let regionLabel = getRegionLabel(regionCode);

    let title = '查看' + regionLabel + '价格';
    if (regionPrice.regular != null && regionPrice.discount > 0 && isFinite(Number(regionPrice.regular))) {
        title += '（原价 ' + (symbol ? symbol + ' ' : '')
            + Number(regionPrice.regular).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            + '，-' + regionPrice.discount + '%）';
    }

    // 折合人民币（用于显示和与国区价格比较），金额按分比较
    let cny = null;
    let cnyCents = null;
    if (fxRate && isFinite(amount) && currency) {
        cny = amount * fxRate;
        cnyCents = Math.round(cny * 100);
    }
    let cnyText = cny == null ? null : (cnyCents / 100).toFixed(2);
    let cnCents = null;
    if (cny != null && cnPrice && cnPrice.amount != null
        && String(cnPrice.currency || "").toUpperCase() == "CNY") {
        let cnAmount = Number(cnPrice.amount);
        if (isFinite(cnAmount)) cnCents = Math.round(cnAmount * 100);
    }
    let color = "";
    if (cnCents != null) {
        if (cnyCents < cnCents) color = COLOR_CHEAPER_THAN_CN;
        else if (cnyCents > cnCents) color = COLOR_PRICEY_THAN_CN;
    }
    let colorStyle = color ? ' style="color:' + color + ';"' : '';

    let priceHtml = regionPrice.url
        ? '<a target="_blank" rel="noopener noreferrer" title="' + title + '" href="' + regionPrice.url + '"' + colorStyle + '>' + priceText + '</a>'
        : '<span title="' + title + '"' + colorStyle + '>' + priceText + '</span>';

    let html = regionLabel + '当前价格：' + priceHtml;
    if (cny != null) {
        html += '，约合人民币 <span title="按 1 ' + currency + ' = ' + fxRate.toFixed(4) + ' CNY 折算">¥ '
            + cnyText + '</span>';
    } else {
        html += '，<span title="未能获取 ' + (currency || "该货币") + '→CNY 汇率">折合人民币暂不可用</span>';
    }
    if (color) {
        // 给整行套上颜色；上面的链接也带同色内联样式，避免被 Steam 的链接颜色覆盖
        html = '<span style="color:' + color + ';">' + html + '</span>';
    }
    return html;
}

// 在国区不可售、页面上没有购买选项的情况下，显示一个固定的当前地区比价面板
function showStandaloneRegionPrice(lineHtml) {
    if (document.querySelector(".game_lowest_price_standalone")) return;
    let panel = document.createElement("div");
    panel.className = "game_lowest_price game_lowest_price_standalone";
    panel.setAttribute("style", "position:fixed;right:18px;bottom:18px;z-index:2147483647;max-width:460px;padding:10px 14px;background:#1b2838;border:1px solid #2a475e;border-radius:4px;box-shadow:0 2px 12px rgba(0,0,0,0.55);color:#c6d4df;font-size:14px;line-height:1.6;text-align:left;");
    panel.innerHTML = lineHtml;
    document.body.appendChild(panel);
}

// 获取 1 单位指定货币折合多少 CNY（带所有货币共用的本地缓存）
async function getCurrencyToCnyRate(currency) {
    currency = String(currency || "").toUpperCase();
    if (!currency) return null;
    if (currency === "CNY") return 1;

    let cached = null;
    try {
        cached = JSON.parse(localStorage.getItem(FX_CACHE_KEY) || "null");
    } catch (e) {
        cached = null;
    }
    let cacheFresh = cached && cached.rates && (Date.now() - cached.time) < FX_CACHE_TTL;
    if (cacheFresh && cached.rates[currency] > 0) {
        return cached.rates[currency];
    }
    let rates = cacheFresh ? cached.rates : {};

    // 首选：AugmentedSteam rates/v1?to=CNY 一次返回所有货币→CNY 的汇率
    try {
        let json = await gmGetJson("https://api.augmentedsteam.com/rates/v1?to=CNY", 15000);
        let allRates = {};
        if (json && typeof json === "object") {
            for (let code in json) {
                let r = json[code] && Number(json[code].CNY);
                if (r > 0 && isFinite(r)) allRates[String(code).toUpperCase()] = r;
            }
        }
        if (Object.keys(allRates).length > 0) {
            allRates["CNY"] = 1;
            rates = allRates;
            try {
                localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ rates: allRates, time: Date.now(), source: "https://api.augmentedsteam.com/rates/v1?to=CNY" }));
            } catch (e) {
                // 缓存写入失败不影响显示
            }
            if (rates[currency] > 0) return rates[currency];
        } else {
            console.log('[史低]: 汇率接口失败 https://api.augmentedsteam.com/rates/v1?to=CNY : invalid response');
        }
    } catch (err) {
        console.log('[史低]: 汇率接口失败 https://api.augmentedsteam.com/rates/v1?to=CNY : ' + err);
    }

    // 备用：按检测到的货币代码逐个尝试
    for (let i = 0; i < FX_PER_CURRENCY_APIS.length; i++) {
        let api = FX_PER_CURRENCY_APIS[i];
        let apiUrl = api.url(currency);
        try {
            let json = await gmGetJson(apiUrl, 15000);
            let rate = Number(api.pick(json, currency));
            if (rate > 0 && isFinite(rate)) {
                rates[currency] = rate;
                try {
                    localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ rates: rates, time: Date.now(), source: apiUrl }));
                } catch (e) {
                    // 缓存写入失败不影响显示
                }
                return rate;
            }
            console.log('[史低]: 汇率接口失败 ' + apiUrl + ' : invalid response');
        } catch (err) {
            console.log('[史低]: 汇率接口失败 ' + apiUrl + ' : ' + err);
        }
    }
    return null;
}

// 获取史低信息
async function GettingSteamDBAppInfo(appId, type = "app", subIds = [], stores = "steam", cc = "cn", protocol = "https") {
    let requestPromise = null;
    let bundleId = [];

    if (type == "bundle") {
        bundleId = [parseInt(appId)];
    } else if (type == "app" || type == "sub") {
        bundleId = bundleids?.map(x => parseInt(x)).filter(x => !isNaN(x));
    }
    if (!isNaN(appId) && parseInt(appId) > 0) {
        let requestUrl = protocol + "//api.augmentedsteam.com/prices/v2";
        // console.log('[史低]: requestUrl: ' + requestUrl); // DEBUG
        //shops  61 = steam
        requestPromise = new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: "POST",
                headers: { 'Content-Type': 'application/json' },
                url: requestUrl,
                data: JSON.stringify({ "country": cc, "apps": [], "subs": subIds.map(x => parseInt(x)).filter(x => !isNaN(x)), "bundles": bundleId, "voucher": true, "shops": [61] }),
                onload: function (response) {
                    resolve(response.response);
                },
                onerror: function (error) {
                    reject(error);
                }
            });
        });
    } else {
        requestPromise = Promise.reject("Invalid appid");
    }

    return requestPromise;
}

// ===== GM_xmlhttpRequest 兼容层 =====
// 内容脚本不能直接跨域请求（MV3 限制），统一交给 background.js 的 Service Worker。
function GM_xmlhttpRequest(options) {
    const message = {
        type: "steam-price-compass:fetch",
        url: options.url,
        method: options.method || "GET",
        headers: options.headers || {},
        data: options.data,
        timeout: options.timeout || 15000
    };

    chrome.runtime.sendMessage(message).then(response => {
        if (!response || !response.ok) {
            if (typeof options.onerror === "function") {
                options.onerror({ error: response ? response.error : "no response from background" });
            }
            return;
        }
        if (typeof options.onload === "function") {
            options.onload({
                status: response.status,
                responseText: response.text,
                response: response.text
            });
        }
    }).catch(err => {
        if (typeof options.onerror === "function") options.onerror(err);
    });
}

})();
