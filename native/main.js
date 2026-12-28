/* eslint-disable max-lines */
JSB.require("SelectionBridge");
JSB.require("CardBridge");
JSB.require("CitekeyBridge");
JSB.require("StorageBridge");
JSB.require("ExportBridge");
JSB.require("MediaBridge");
JSB.require("LayoutBridge");
JSB.require("DragGuard");
JSB.require("MapOccupancy");
JSB.require("PanelBridge");
JSB.require("DiagLog");
JSB.require("HostShim");
JSB.require("HostBridge");
JSB.require("EmbeddedView");

// 所有插件的原生脚本共享同一个全局环境，同名的顶层声明会互相覆盖。
// 因此本文件除 JSB.newAddon 之外不向全局暴露任何名字。
var __MN_WRITER_ADDON__ = (function () {
  /** 当前形态：floating 为浮动窗口，embedded 为脑图区视图。 */
  var mode = "floating";

  function log(message) {
    __MN_WRITER_LOG__.log(message, __MN_WRITER_LOG__.LEVEL_DEBUG);
  }

  /** 取得学习集控制器。 */
  function studyControllerOf(addon) {
    try {
      return Application.sharedInstance().studyController(addon.window);
    } catch (error) {
      return null;
    }
  }

  /**
   * 由浮动面板代为调用网页桥接口。
   *
   * 嵌入脑图区的视图访问不到网页桥，
   * 隐藏状态的浮动面板页面仍然可以，页面把请求交给原生层，原生层再转给它。
   */
  function proxyToPanel(addon, name, payload) {
    var panel = addon.panelBridge.current();
    if (!panel) return { ok: false, reason: "no-panel" };
    var request = {
      id: "proxy-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
      name: name,
      payload: payload === undefined ? null : payload,
    };
    try {
      panel.post("host", { action: "request", request: request });
    } catch (error) {
      return { ok: false, reason: "post" };
    }
    return { ok: true, pending: request.id };
  }

  /**
   * 代理请求的结果。
   *
   * 请求编号由嵌入视图给出，回复时原样带回，页面据此兑现等待中的请求。
   */
  function replyProxy(addon, id, ok, result, error) {
    var panel = addon.panelBridge.current();
    if (!panel) return { ok: false, reason: "no-panel" };
    try {
      panel.post("host", {
        action: "reply",
        reply: { id: id, ok: ok, result: result, error: error },
      });
    } catch (failure) {
      return { ok: false, reason: "post" };
    }
    return { ok: true };
  }

  /** 处理浮动面板发来的消息。 */
  function handlePanelMessage(addon, name, payload) {
    if (name === "ping") {
      return { ok: true, payload: payload === undefined ? null : payload };
    }
    if (name === "selection:list") {
      return { noteIds: __MN_WRITER_SELECTION__.selectedNoteIds(addon) };
    }
    if (name === "selection:read") {
      return __MN_WRITER_SELECTION__.describeSelection(addon);
    }
    if (name === "excerpt:create") {
      return __MN_WRITER_SELECTION__.createExcerpt(addon);
    }
    if (name === "cards:read") {
      // 直读卡片，绕开网页桥代理。
      var body2 = payload || {};
      var startedAt = Date.now();
      var result = __MN_WRITER_CARD__.readCards(body2.noteIds, body2.isExcerpt === true);
      if (__MN_WRITER_LOG__.measure) {
        __MN_WRITER_LOG__.measure("原生读卡通道", startedAt, 120);
      }
      return result;
    }
    if (name === "cards:push") {
      // 原生层读好再推给页面，页面不必发起协议跳转。
      var pushBody = payload || {};
      return pushCards(addon, pushBody.noteIds);
    }
    if (name === "storage:load") {
      var keys = payload && Array.isArray(payload.keys) ? payload.keys : [];
      return { values: __MN_WRITER_STORAGE__.load(keys) };
    }
    if (name === "storage:save") return __MN_WRITER_STORAGE__.save(payload);
    if (name === "documents:load") return __MN_WRITER_STORAGE__.loadDocuments();
    if (name === "documents:save") return __MN_WRITER_STORAGE__.saveDocuments(payload);
    if (name === "knowledge:load") return __MN_WRITER_STORAGE__.loadKnowledge();
    if (name === "knowledge:save") return __MN_WRITER_STORAGE__.saveKnowledge(payload);
    if (name === "export:save") return __MN_WRITER_EXPORT__.save(payload);
    if (name === "media:read") {
      return __MN_WRITER_MEDIA__.read(payload);
    }
    if (name === "citekey:list") {
      return { values: __MN_WRITER_CITEKEY__.load() };
    }
    if (name === "citekey:endpoint") {
      return { endpoint: __MN_WRITER_CITEKEY__.endpoint() };
    }
    if (name === "citekey:index") {
      return { index: __MN_WRITER_CITEKEY__.loadIndex() };
    }
    if (name === "citekey:save") {
      var saved = __MN_WRITER_CITEKEY__.saveIndex(
        payload && payload.values,
        payload && payload.at
      );
      return { ok: saved };
    }
    if (name === "layout:metrics") {
      return addon.panelBridge.safeSize() || {};
    }
    if (name === "layout:apply") {
      return addon.panelBridge.layout() || {};
    }
    if (name === "embed:enter") {
      return enterEmbedded(addon);
    }
    if (name === "embed:exit") {
      return exitEmbedded(addon);
    }
    if (name === "embed:state") {
      return {
        mode: mode,
        open: mode === "embedded" || __MN_WRITER_EMBEDDED_VIEW__.isOpen(),
        available: __MN_WRITER_EMBEDDED_VIEW__.hasMap(studyControllerOf(addon)),
      };
    }
    if (name === "host:api") {
      // 网页桥接口转交浮动面板代为调用。
      var body = payload || {};
      return proxyToPanel(addon, "host:api", body);
    }
    if (name === "host:reply") {
      // 浮动面板把代理请求的结果送回来，转交给嵌入视图。
      var reply = payload && payload.reply ? payload.reply : null;
      if (reply && reply.id) {
        __MN_WRITER_LOG__.log(
          "嵌入代理收到浮动面板回复 " +
            String(reply.id).slice(0, 30) +
            " ok=" +
            String(reply.ok !== false),
          __MN_WRITER_LOG__.LEVEL_INFO,
        );
        __MN_WRITER_HOST_BRIDGE__.deliver(reply.id, reply.ok !== false, reply.result, reply.error);
      }
      return { ok: true };
    }
    if (name === "host:proxy") {
      // 嵌入视图请求把某个网页桥接口转交浮动面板代为调用。
      var body = payload || {};
      if (!body.id) return { ok: false, reason: "id" };
      var panel = addon.panelBridge.current();
      if (!panel) {
        __MN_WRITER_LOG__.log("嵌入代理失败：浮动面板不存在");
        return { ok: false, reason: "no-panel" };
      }
      try {
        panel.post("host", {
          action: "request",
          request: { id: body.id, name: body.name, payload: body.payload },
        });
        __MN_WRITER_LOG__.log(
          "嵌入代理已转交浮动面板 " +
            String(body.id).slice(0, 30) +
            " " +
            String(body.name || ""),
          __MN_WRITER_LOG__.LEVEL_INFO,
        );
      } catch (error) {
        __MN_WRITER_LOG__.log("嵌入代理转交浮动面板失败 " + String(error));
        return { ok: false, reason: "post" };
      }
      return { ok: true, pending: body.id };
    }
    throw new Error("未知的面板命令：" + name);
  }

  /** 进入脑图区形态。 */
  function enterEmbedded(addon) {
    if (mode === "embedded") {
      return { ok: true, mode: mode };
    }
    var study = studyControllerOf(addon);
    if (!study) return { ok: false, reason: "context" };
    // 优先把已经运行的浮动面板页面挪到脑图区上方，
    // 页面不必重新加载，也不必走协议中转。
    var target = __MN_WRITER_EMBEDDED_VIEW__.mapTarget(study);
    if (target && __MN_WRITER_OCCUPANCY__.occupy(target.host)) {
      // 面板接管脑图区后停用宿主手势，触摸不再穿透到脑图。
      __MN_WRITER_EMBEDDED_VIEW__.suspendHost(study);
      mode = "embedded";
      addon.panelBridge.post("embed", { mode: "embedded" });
      return { ok: true, mode: mode };
    }
    var opened = __MN_WRITER_EMBEDDED_VIEW__.open(study, addon.mainPath);
    __MN_WRITER_LOG__.log("打开脑图区视图 " + JSON.stringify(opened));
    if (!opened.ok) return opened;
    if (!addon.panelBridge.hideFloatingView()) {
      log("隐藏浮动面板失败");
    }
    mode = "embedded";
    addon.panelBridge.post("embed", { mode: "embedded" });
    // 形态切换之后，两侧页面各有一份内存状态。
    // 通知存活的那一侧重读，避免它停在旧内容上，
    // 下次保存时用旧内容覆盖这边的修改。
    addon.panelBridge.post("documents-changed", { at: Date.now() });
    return { ok: true, mode: mode };
  }

  /** 回到浮动窗口形态。 */
  function exitEmbedded(addon) {
    if (mode !== "embedded") {
      return { ok: true, mode: mode };
    }
    __MN_WRITER_EMBEDDED_VIEW__.close();
    // 面板被挪到脑图区上方时放回原处。
    var restored = __MN_WRITER_OCCUPANCY__.release();
    if (restored) {
      __MN_WRITER_EMBEDDED_VIEW__.resumeHost();
      addon.panelBridge.layout();
    }
    var study = studyControllerOf(addon);
    if (study) {
      try {
        addon.panelBridge.showFloatingView();
        addon.panelBridge.refresh();
      } catch (error) {
        log("恢复浮动面板失败 " + error);
      }
    }
    mode = "floating";
    addon.panelBridge.post("embed", { mode: "floating" });
    // 脑图区视图即将关闭，它的修改留在存储里，
    // 浮动窗口要重读才看得到。
    addon.panelBridge.post("documents-changed", { at: Date.now() });
    return { ok: true, mode: mode };
  }

  /** 创建插件实例。 */
  function createAddon(mainPath) {
    return JSB.defineClass(
      "MNWriterAddon : JSExtension <UIGestureRecognizerDelegate>",
      {
        sceneWillConnect: function () {
          var addon = self;
          try {
            __MN_WRITER_LOG__.log("原生模块已载入");
          } catch (error) {
            console.log("[MN Writer] 日志模块不可用：" + error);
          }
          addon.addonid = "top.museday.mn.writer";
          addon.mainPath = mainPath;
          mode = "floating";
          addon.panelBridge = __MN_WRITER_PANEL__.create({
            getWindow: function () {
              return addon.window;
            },
            getAddon: function () {
              return addon;
            },
            onMessage: function (name, payload) {
              return handlePanelMessage(addon, name, payload);
            },
          });
          addon.panelBridge.installSelectionObserver(addon);

          // 嵌入视图的消息统一转到原生层处理。
          __MN_WRITER_HOST_BRIDGE__.onMessage(function (message) {
            if (!message) return;
            if (message.kind === "call") {
              // 结果由通道统一送回，这里只把处理结果交给通道。
              return handlePanelMessage(addon, message.name, message.payload);
            }
            if (message.kind === "event") {
              handlePanelMessage(addon, message.name, message.payload);
              return;
            }
            if (message.kind === "ready") {
              // 垫子由通道在页面加载完成时注入，这里只是兜一次。
              // 页面会反复报到，每次都排一个定时器会让注入无限累积。
              __MN_WRITER_HOST_BRIDGE__.installShim();
            }
          });
        },

        sceneDidDisconnect: function () {
          if (!self.panelBridge) return;
          __MN_WRITER_EMBEDDED_VIEW__.close();
          self.panelBridge.removeSelectionObserver(self);
          self.panelBridge.close();
        },

        notebookWillOpen: function (topicid) {
          if (!self.panelBridge) return;
          // 学习集打开即切换，页面据此换成新学习集的卡片。
          self.mnWriterTopicId = topicid || currentTopicId(self) || null;
          announceStudySet(self, self.mnWriterTopicId);
          var opened = self.panelBridge.open();
          if (!opened) {
            Application.sharedInstance().showHUD(
              "无法打开面板，请在沉浸模式下打开，并确认模板插件名单包含 " + self.addonid,
              self.window,
              2,
            );
          }
        },

        notebookWillClose: function (topicid) {
          // 学习集关闭以后卡片列表要清空，等下一个学习集打开。
          // 切换学习集时旧的关闭通知可能晚到，那时已经有新的学习集了，
          // 这时不能把卡片清空。
          if (topicid && self.mnWriterTopicId && topicid !== self.mnWriterTopicId) return;
          self.mnWriterTopicId = null;
          announceStudySet(self, null);
        },

        onWriterSelectionChanged: function () {
          if (self.panelBridge) self.panelBridge.handleSelectionChanged();
        },

        /** 顶栏拖动手势回调，位移由 DragGuard 直接改写面板视图位置。 */
        handleWriterDrag: function (gesture) {
          return __MN_WRITER_DRAG_GUARD__.pan(gesture);
        },

        /** 只允许从顶栏开始的手势参与识别，正文区域交给网页处理。 */
        gestureRecognizerShouldBegin: function (gesture) {
          return __MN_WRITER_DRAG_GUARD__.shouldBegin(gesture);
        },

        controllerWillLayoutSubviews: function (controller) {
          if (!self.panelBridge || !self.window) return;
          var study;
          try {
            study = Application.sharedInstance().studyController(self.window);
          } catch (error) {
            return;
          }
          if (controller !== study) return;
          if (mode === "embedded") {
            __MN_WRITER_EMBEDDED_VIEW__.layout(study);
            return;
          }
          self.panelBridge.layout();
        },

        queryAddonCommandStatus: function () {
          return {
            image: "icon.png",
            object: self,
            selector: "togglePanel:",
            checked: Boolean(self.panelBridge && self.panelBridge.isOpen()),
          };
        },

        togglePanel: function () {
          if (!self.panelBridge) return;
          if (mode === "embedded") {
            exitEmbedded(self);
            self.panelBridge.close();
            return;
          }
          self.panelBridge.toggle();
        },
      },
      {},
    );
  }

  /** 把学习集变化推给两侧页面。标识为空表示当前没有打开的学习集。 */
  function announceStudySet(addon, topicid) {
    if (!addon || !addon.panelBridge) return;
    try {
      addon.panelBridge.post("study-set-changed", {
        topicid: topicid ? String(topicid) : null,
      });
    } catch (error) {
      log("推送学习集变化失败 " + error);
    }
  }

  /** 读出当前打开的学习集标识。 */
  function currentTopicId(addon) {
    try {
      var study = studyControllerOf(addon);
      var notebook = study ? study.notebookController : null;
      if (!notebook) return null;
      var value = notebook.notebookId;
      if (typeof value === "function") value = value.call(notebook);
      return value ? String(value) : null;
    } catch (error) {
      return null;
    }
  }

  /**
   * 把一批卡片推给页面。
   *
   * 嵌入形态下页面要数据只能跳一次自定义协议，
   * 跳转会打断页面当前的脚本执行，
   * 连续读卡因此会一次一次地卡住界面。
   * 原生层能直连数据库，
   * 因此由原生层读好再推给页面，页面不必发起请求。
   */
  function pushCards(addon, noteIds) {
    var ids = Array.isArray(noteIds) ? noteIds : [];
    if (ids.length === 0) return { ok: false, reason: "empty" };
    var items = __MN_WRITER_CARD__.readCards(ids, false);
    if (__MN_WRITER_LOG__.measure) {
      __MN_WRITER_LOG__.measure("原生预取 " + ids.length + " 张卡片", Date.now(), 120);
    }
    var list = items.items || [];
    try {
      if (addon && addon.panelBridge) addon.panelBridge.post("cards", { ok: true, items: list });
    } catch (error) {
      log("推送卡片失败 " + error);
      return { ok: false, reason: "post" };
    }
    // 数据只走事件，回执不带载荷，避免同一批数据送两遍。
    return { ok: true, count: list.length };
  }

  return { create: createAddon };
})();

JSB.newAddon = function (mainPath) {
  return __MN_WRITER_ADDON__.create(mainPath);
};
