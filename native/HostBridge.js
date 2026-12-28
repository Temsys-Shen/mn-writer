// 嵌入视图与原生层之间的通道。
//
// 嵌入脑图区的网页视图没有 window.mn，网页桥的接口也访问不到。
// 因此页面通过自定义 URL 协议把请求交给原生层，
// 原生层优先自己处理，处理不了的部分转交浮动面板代为调用网页桥。

var __MN_WRITER_HOST_BRIDGE__ = (function () {
  var SCHEME = "mnwriter://m";

  /** 代理类，重复定义同名类会让 JSB 报错，因此只定义一次。 */
  var bridgeClass = null;
  /**
   * 代理实例。
   *
   * web.delegate 是弱引用，只赋给 WebView 时实例会被回收，
   * 代理方法随之失效，页面发出的消息就拦不住了。
   */
  var bridgeInstance = null;
  /** 收到页面消息时的处理函数。 */
  var handler = null;
  /** 当前嵌入视图与就绪状态。 */
  var currentWeb = null;
  var loaded = false;
  /** 本次加载是否已经注入过垫子。注入一次就够。 */
  var shimInstalled = false;
  /** 已经记下的页面调用条数。 */
  var callCount = 0;
  /**
   * 已经处理过的请求编号。
   *
   * 页面在迟迟收不到结果时会按原编号重发请求。
   * 摘录创建这类会消耗选区的操作必须只执行一次，
   * 因此重复的编号不再交给处理函数，只补发一次结果。
   */
  var handled = {};
  /** 去重表里保留的请求数量上限。超过之后丢弃最早的那些。 */
  var HANDLED_LIMIT = 200;
  /** 去重表里请求编号的先后次序。 */
  var handledOrder = [];

  /** 记住一次请求的处理结果，供重发时补发。 */
  function remember(id, ok, result, error) {
    handled[id] = { ok: ok, result: result, error: error };
    handledOrder.push(id);
    while (handledOrder.length > HANDLED_LIMIT) {
      var oldest = handledOrder.shift();
      delete handled[oldest];
    }
  }

  function log(message) {
    if (typeof __MN_WRITER_LOG__ === "undefined") return;
    __MN_WRITER_LOG__.log(message, __MN_WRITER_LOG__.LEVEL_DEBUG);
  }

  /** 读取对象的属性，属性被桥接成方法时调用该方法。 */
  function member(object, name) {
    try {
      if (!object) return undefined;
      var value = object[name];
      return typeof value === "function" ? value.call(object) : value;
    } catch (error) {
      return undefined;
    }
  }

  /**
   * 把一次调用推到下一轮事件循环。
   *
   * 页面消息是在导航回调里收到的，
   * 回调返回之前不能求值网页脚本。
   */
  function schedule(fn) {
    try {
      // 间隔给一个正数，零间隔的定时器在宿主环境里不可靠。
      NSTimer.scheduledTimerWithTimeInterval(0.01, false, fn);
    } catch (error) {
      fn();
    }
  }

  /** 解析页面发来的地址，取出参数。 */
  function parse(text) {
    var value = String(text || "");
    log("收到地址 " + value.slice(0, 120));
    if (value.indexOf(SCHEME) !== 0) return null;
    var query = value.indexOf("?");
    if (query < 0) return null;
    var text2 = value.slice(query + 1);
    try {
      return JSON.parse(decodeURIComponent(text2));
    } catch (error) {
      return null;
    }
  }

  /** 把结果送回页面。 */
  function deliver(id, ok, result, error) {
    var web = currentWeb;
    if (!web || !loaded) return;
    var message = JSON.stringify({ id: id, ok: ok, result: result, error: error });
    try {
      web.evaluateJavaScript(
        "window.mnwriter && window.mnwriter.recv(" + message + ")",
        null,
      );
    } catch (failure) {
      log("回送结果失败 " + failure);
    }
  }

  /** 向页面推送事件。 */
  function post(name, payload) {
    if (!currentWeb || !loaded) return false;
    var message = JSON.stringify({ event: name, data: payload === undefined ? null : payload });
    try {
      currentWeb.evaluateJavaScript(
        "window.mnwriter && window.mnwriter.recv(" + message + ")",
        null,
      );
      return true;
    } catch (error) {
      log("推送事件失败 " + error);
      return false;
    }
  }

  /** 处理页面发来的消息。 */
  function receive(message) {
    if (!message || typeof message !== "object") return;
    var kind = message.kind;
    if (kind === "ready") {
      loaded = true;
      log("嵌入视图已就绪");
      if (handler) handler({ kind: "ready" });
      return;
    }
    if (kind === "call") {
      // 前若干条调用记下来，便于确认页面发起了什么、发到什么程度。
      if (callCount < 40) {
        callCount += 1;
        __MN_WRITER_LOG__.log(
          "页面调用 " + callCount + " " + message.name,
          __MN_WRITER_LOG__.LEVEL_INFO,
        );
      }
      var id = message.id;
      if (handled[id]) {
        // 结果已经送回过，按原样再送一次，不重复执行。
        var done = handled[id];
        deliver(id, done.ok, done.result, done.error);
        return;
      }
      try {
        var result = handler
          ? handler({ kind: "call", name: message.name, payload: message.payload })
          : null;
        remember(id, true, result, undefined);
        deliver(id, true, result);
      } catch (error) {
        remember(id, false, null, String(error));
        deliver(id, false, null, String(error));
      }
      return;
    }
    if (kind === "event") {
      if (handler) handler({ kind: "event", name: message.name, payload: message.payload });
      return;
    }
    if (kind === "probe") {
      log("页面环境 " + JSON.stringify(message.payload));
      return;
    }
  }

  /** 定义代理类。 */
  function classOf() {
    if (bridgeClass) return bridgeClass;
    bridgeClass = JSB.defineClass("MNWriterHostBridge : NSObject <UIWebViewDelegate>", {
      webViewShouldStartLoadWithRequestNavigationType: function (webView, request, type) {
        var url = member(member(request, "URL"), "absoluteString");
        var message = parse(url);
        if (!message) return true;
        // 消息排到下一轮事件里处理。
        // 网页线程此刻正等着这个回调的布尔返回值，
        // 在回调里求值网页脚本会让主线程一直等下去。
        schedule(function () {
          receive(message);
        });
        return false;
      },

      webViewDidFinishLoad: function () {
        log("嵌入视图页面加载完成");
        loaded = true;
        // 页面脚本已经执行完，从这里注入垫子最稳。
        schedule(function () {
          installShim();
        });
        // 页面加载完成后，回报页面看到的环境。
        var probe = currentWeb;
        if (!probe) return;
        schedule(function () {
          try {
            probe.evaluateJavaScript(
              "window.mnwriter && window.mnwriter.recv({event:'host-probe',data:{hasMn:typeof window.mn!=='undefined',href:String(location.href).slice(0,120)}})",
              null,
            );
          } catch (error) {
            log("探测页面环境失败 " + error);
          }
        });
      },
      webViewDidFailLoadWithError: function (webView, error) {
        log("嵌入视图加载失败 " + member(error, "localizedDescription"));
      },
    });
    return bridgeClass;
  }

  /** 绑定嵌入视图。 */
  function attach(web) {
    currentWeb = web;
    loaded = false;
    shimInstalled = false;
    callCount = 0;
    if (!web) return;
    if (!bridgeInstance) bridgeInstance = classOf().new();
    web.delegate = bridgeInstance;
    log("已绑定代理 " + (bridgeInstance ? "成功" : "失败"));
  }

  /** 解除绑定。 */
  function detach() {
    currentWeb = null;
    loaded = false;
    shimInstalled = false;
    bridgeInstance = null;
  }

  /** 页面是否已就绪。 */
  function isReady() {
    return loaded;
  }

  /** 设置消息处理函数。 */
  function onMessage(fn) {
    handler = fn;
  }

  /**
   * 向页面注入宿主垫子。
   *
   * 页面没有 window.mn，垫子补上调用通道。
   */
  function installShim() {
    var web = currentWeb;
    if (!web) return false;
    if (shimInstalled) return true;
    shimInstalled = true;
    try {
      web.evaluateJavaScript(__MN_WRITER_HOST_SHIM__, null);
      __MN_WRITER_LOG__.log("垫子已注入", __MN_WRITER_LOG__.LEVEL_INFO);
      // 通知页面通道已通，页面停止重发报到消息。
      post("host-ready", null);
      return true;
    } catch (error) {
      shimInstalled = false;
      __MN_WRITER_LOG__.log("注入垫子失败 " + error, __MN_WRITER_LOG__.LEVEL_ERROR);
      return false;
    }
  }

  return {
    attach: attach,
    detach: detach,
    isReady: isReady,
    post: post,
    installShim: installShim,
    onMessage: onMessage,
    deliver: deliver,
  };
})();
