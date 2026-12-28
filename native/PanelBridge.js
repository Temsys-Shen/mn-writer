var __MN_WRITER_PANEL__ = (function () {
  var SELECTION_NOTIFICATION = "SelectionChanged";
  var DEBOUNCE_SECONDS = 0.12;
  var LAYOUT_INTERVAL_SECONDS = 0.4;

  function create(config) {
    var panel = null;
    var selectionTimer = null;
    var layoutTimer = null;
    var lastSelectionKey = "";
    var dragLocked = false;

    var layout = __MN_WRITER_LAYOUT__;
    layout.configure({
      getPanel: function () {
        return panel;
      },
      getStudy: studyController,
    });
    // 嵌入形态下把面板搬到脑图区上方。
    __MN_WRITER_OCCUPANCY__.configure({
      getPanel: function () {
        return panel;
      },
    });

    function studyController() {
      try {
        return Application.sharedInstance().studyController(config.getWindow());
      } catch (error) {
        return null;
      }
    }

    function refreshCommands() {
      try {
        var study = studyController();
        if (study) study.refreshAddonCommands();
      } catch (error) {
        console.log("[MN Writer] 刷新工具栏状态失败：" + error);
      }
    }

    function isOpen() {
      return Boolean(panel);
    }

    function open() {
      var study = studyController();
      if (!study) {
        return false;
      }
      if (panel) {
        panel.showFloatingInMode(study, "workspace");
        pushSelection();
        return true;
      }
      var created;
      try {
        created = AddonWebPanel.panel();
      } catch (error) {
        console.log("[MN Writer] 创建面板失败：" + error);
        created = null;
      }
      if (!created) {
        return false;
      }
      created.panelWidth = 960;
      created.maxContentHeight = 1200;
      created.onMessage = function (name, payload) {
        if (name === "__closed__") {
          try {
            __MN_WRITER_DRAG_GUARD__.detach();
          } catch (error) {
            console.log("[MN Writer] 移除顶栏拖动手势失败：" + error);
          }
          panel = null;
          dragLocked = false;
          stopLayoutTimer();
          refreshCommands();
          return {};
        }
        return config.onMessage(name, payload);
      };
      var loaded = false;
      try {
        loaded = created.loadPanel();
      } catch (error) {
        console.log("[MN Writer] 加载面板失败：" + error);
      }
      if (!loaded) {
        try {
          created.teardown();
        } catch (error) {
          console.log("[MN Writer] 释放未加载的面板失败：" + error);
        }
        return false;
      }
      panel = created;
      try {
        panel.showFloatingInMode(study, "workspace");
      } catch (error) {
        console.log("[MN Writer] 显示面板失败：" + error);
        panel = null;
        return false;
      }
      lastSelectionKey = "";
      pushSelection();
      refreshCommands();
      // 面板重新打开时场景顶栏的状态可能已经变了，
      // 顶栏位移的下一次校正从头算起。
      layout.reset();
      layout.enforce();
      dragLocked = lockNativeDrag();
      startLayoutTimer();
      return true;
    }

    /**
     * 宿主的拖动手势挂在整个面板上，不只顶部 36 像素。
     * 页面需要只在顶栏移动窗口，因此关闭宿主的拖动手势。
     * 返回 false 时页面不应自行处理拖动，避免窗口位移叠加。
     */
    function lockNativeDrag() {
      if (!panel) return false;
      if (__MN_WRITER_OCCUPANCY__.isOccupied()) {
        // 嵌入形态下面板铺满脑图区，拖动不应当移动窗口。
        __MN_WRITER_DRAG_GUARD__.disable(panel);
        return false;
      }
      try {
        if (!__MN_WRITER_DRAG_GUARD__.disable(panel)) {
          console.log("[MN Writer] 未找到宿主拖动手势");
          return false;
        }
        if (!__MN_WRITER_DRAG_GUARD__.attach(config.getAddon(), panel)) {
          console.log("[MN Writer] 顶栏拖动手势安装失败，恢复宿主拖动");
          __MN_WRITER_DRAG_GUARD__.enable(panel);
          return false;
        }
        console.log("[MN Writer] 顶栏拖动手势已接管");
        return true;
      } catch (error) {
        console.log("[MN Writer] 关闭宿主拖动手势失败：" + error);
      }
      return false;
    }

    function startLayoutTimer() {
      stopLayoutTimer();
      layoutTimer = NSTimer.scheduledTimerWithTimeInterval(
        LAYOUT_INTERVAL_SECONDS,
        true,
        function () {
          if (__MN_WRITER_OCCUPANCY__.isOccupied()) {
            // 嵌入形态下面板跟随脑图区的尺寸。
            var mapTarget = __MN_WRITER_EMBEDDED_VIEW__.mapTarget(studyController());
            __MN_WRITER_OCCUPANCY__.follow(mapTarget && mapTarget.host);
            return;
          }
          if (__MN_WRITER_DRAG_GUARD__.dragging()) return;
          if (__MN_WRITER_DRAG_GUARD__.consumeMove()) layout.detach();
          layout.enforce();
          if (!dragLocked) dragLocked = lockNativeDrag();
        },
      );
    }

    function stopLayoutTimer() {
      if (!layoutTimer) return;
      try {
        layoutTimer.invalidate();
      } catch (error) {
        console.log("[MN Writer] 停止布局定时器失败：" + error);
      }
      layoutTimer = null;
    }

    function close() {
      if (!panel) return;
      try {
        __MN_WRITER_DRAG_GUARD__.detach();
      } catch (error) {
        console.log("[MN Writer] 移除顶栏拖动手势失败：" + error);
      }
      stopLayoutTimer();
      try {
        panel.hideFloating();
      } catch (error) {
        console.log("[MN Writer] 收起面板失败：" + error);
      }
      panel = null;
      dragLocked = false;
      refreshCommands();
    }

    function toggle() {
      if (isOpen()) {
        close();
        return true;
      }
      return open();
    }

    function post(event, data) {
      // 浮动面板与嵌入视图是两个接收方，
      // 浮动面板没打开时嵌入视图仍要收到推送。
      if (panel) {
        try {
          panel.post(event, data);
        } catch (error) {
          console.log("[MN Writer] 推送事件失败：" + error);
        }
      }
      // 嵌入态的视图也订阅同一批事件，由原生层转发。
      if (__MN_WRITER_EMBEDDED_VIEW__ && __MN_WRITER_EMBEDDED_VIEW__.isOpen()) {
        __MN_WRITER_HOST_BRIDGE__.post(event, data);
      }
    }

    /**
     * 隐藏浮动窗口。
     *
     * hideFloating 会触发面板清理，嵌入态下不能让浮动窗口消失，
     * 因此只把视图设为透明，页面继续存活并代理网页桥请求。
     */
    function hideFloatingView() {
      if (!panel) return false;
      try {
        var view = panel.view;
        if (view) view.alpha = 0;
      } catch (error) {
        console.log("[MN Writer] 隐藏浮动面板失败：" + error);
        return false;
      }
      return true;
    }

    /** 恢复浮动窗口的可见性。 */
    function showFloatingView() {
      if (!panel) return false;
      try {
        var view = panel.view;
        if (view) view.alpha = 1;
      } catch (error) {
        console.log("[MN Writer] 恢复浮动面板失败：" + error);
        return false;
      }
      return true;
    }

    /** 面板已显示时按当前形态重新摆放。 */
    function refresh() {
      if (!panel) return false;
      var study = studyController();
      if (!study) return false;
      try {
        panel.showFloatingInMode(study, "workspace");
        return true;
      } catch (error) {
        console.log("[MN Writer] 重新摆放面板失败：" + error);
        return false;
      }
    }

    function safeSize() {
      var metrics = layout.metrics() || {};
      if (!dragLocked) dragLocked = lockNativeDrag();
      return metrics;
    }

    function pushSelection() {
      if (!panel) return;
      var noteIds = __MN_WRITER_SELECTION__.selectedNoteIds({ window: config.getWindow() });
      var key = noteIds.join("|");
      if (key === lastSelectionKey) return;
      lastSelectionKey = key;
      post("selection", { noteIds: noteIds });
    }

    function handleSelectionChanged() {
      if (selectionTimer) selectionTimer.invalidate();
      selectionTimer = NSTimer.scheduledTimerWithTimeInterval(
        DEBOUNCE_SECONDS,
        false,
        function () {
          selectionTimer = null;
          pushSelection();
        },
      );
    }

    function installSelectionObserver(observer) {
      var center = NSNotificationCenter.defaultCenter();
      center.removeObserverName(observer, SELECTION_NOTIFICATION);
      center.addObserverSelectorName(observer, "onWriterSelectionChanged:", SELECTION_NOTIFICATION);
    }

    function removeSelectionObserver(observer) {
      if (selectionTimer) {
        try {
          selectionTimer.invalidate();
        } catch (error) {
          console.log("[MN Writer] 清理防抖定时器失败：" + error);
        }
        selectionTimer = null;
      }
      try {
        NSNotificationCenter.defaultCenter().removeObserverName(observer, SELECTION_NOTIFICATION);
      } catch (error) {
        console.log("[MN Writer] 移除选中监听失败：" + error);
      }
    }

    return {
      current: function () {
        return panel;
      },
      open: open,
      close: close,
      toggle: toggle,
      isOpen: isOpen,
      layout: function () {
        if (__MN_WRITER_DRAG_GUARD__.dragging()) return null;
        if (__MN_WRITER_OCCUPANCY__.isOccupied()) return null;
        return layout.enforce();
      },
      safeSize: safeSize,
      hideFloatingView: hideFloatingView,
      showFloatingView: showFloatingView,
      refreshCommands: refreshCommands,
      refresh: refresh,
      post: post,
      pushSelection: pushSelection,
      handleSelectionChanged: handleSelectionChanged,
      installSelectionObserver: installSelectionObserver,
      removeSelectionObserver: removeSelectionObserver,
    };
  }

  return { create: create };
})();
