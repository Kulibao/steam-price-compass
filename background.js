// Steam Price Compass —— Steam 国区史低与当前地区比价 · 后台 Service Worker
// 内容脚本运行在 Steam 商店页面中，MV3 下无法直接发起跨域请求；
// 这里统一接收内容脚本的请求，使用扩展的 host_permissions 发起 fetch。

const MESSAGE_TYPE = "steam-price-compass:fetch";

// 只允许访问价格脚本需要的接口，避免变成任意网址的代理。
const ALLOWED_HOSTS = new Set([
    "store.steampowered.com",
    "api.augmentedsteam.com",
    "api.frankfurter.dev",
    "api.exchangerate-api.com",
    "open.er-api.com",
    "cdn.jsdelivr.net"
]);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.type !== MESSAGE_TYPE) return;

    let target;
    try {
        target = new URL(message.url);
    } catch (err) {
        sendResponse({ ok: false, error: "Invalid URL" });
        return;
    }
    if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname)) {
        sendResponse({ ok: false, error: "Blocked host: " + target.hostname });
        return;
    }

    const method = String(message.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "POST") {
        sendResponse({ ok: false, error: "Blocked method: " + method });
        return;
    }

    const timeout = Math.min(Math.max(Number(message.timeout) || 15000, 1000), 30000);

    (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);
        try {
            // 内容脚本只会用到 Content-Type；这里只透传这一项。
            const headers = {};
            if (message.headers && typeof message.headers === "object") {
                for (const [key, value] of Object.entries(message.headers)) {
                    if (key.toLowerCase() === "content-type" && typeof value === "string") {
                        headers[key] = value;
                    }
                }
            }

            const init = {
                method: method,
                headers: headers,
                credentials: "omit",
                cache: "no-store",
                signal: controller.signal
            };
            if (method === "POST") {
                init.body = typeof message.data === "string" ? message.data : "";
            }

            const response = await fetch(target.href, init);
            const text = await response.text();
            sendResponse({ ok: true, status: response.status, text: text });
        } catch (err) {
            sendResponse({
                ok: false,
                error: err && err.name === "AbortError" ? "timeout" : String((err && err.message) || err)
            });
        } finally {
            clearTimeout(timer);
        }
    })();

    // 保持消息通道开放，等异步 fetch 完成后调用 sendResponse。
    return true;
});
