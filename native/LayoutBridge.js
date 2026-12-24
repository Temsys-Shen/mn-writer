var __MN_WRITER_LAYOUT__ = (function () {
  /** 面板顶边与场景顶栏下沿的间距。负值表示面板压在顶栏下沿以上。 */
  var TOP_GAP = -10;
  /** 面板底边与场景底栏上沿之间留出的间隙。 */
  var BOTTOM_GAP = -3;
  var MIN_HEIGHT = 240;
  /** 扫描场景视图树的最大深度。 */
  var MAX_SCAN_DEPTH = 8;
  /** 沉浸式界面元素的类名，顶栏与底栏都由这些视图构成。 */
  var CHROME_NAMES = ["ImmersiveTouchGate", "NavCollapseHandle", "ImmersiveCapsule"];
  /** 控制条的高度上限，正文视图的高度远超这个范围。 */
  var BAR_MAX_HEIGHT = 120;
  /** 顶栏占据场景顶部的比例，超过这个位置的是正文。 */
  var TOP_BAND = 0.33;
  /** 兜底判据里顶栏紧贴场景顶边的容差。 */
  var TOP_FLUSH = 12;
  /** 兜底判据里顶栏的高度范围。 */
  var BAR_MIN_HEIGHT = 24;

  var getPanel = function () {
    return null;
  };
  var getStudy = function () {
    return null;
  };
  /** 作者是否把面板拖离了场景顶栏。 */
  var detached = false;
  /** 上一次识别到的顶栏下沿，识别暂时失败时沿用。 */
  var lastBarBottom = 0;

  function configure(deps) {
    getPanel = deps.getPanel;
    getStudy = deps.getStudy;
  }

  /** 忘记上一次的安全顶边，下一次校正重新起算。 */
  function reset() {
    detached = false;
    lastBarBottom = 0;
  }

  /** 作者拖动了面板，接下来保留面板的当前位置。 */
  function detach() {
    detached = true;
  }

  function subviewCount(list) {
    if (!list) return 0;
    if (typeof list.count === "function") return Number(list.count());
    return Number(list.length || 0);
  }

  function subviewAt(list, index) {
    if (typeof list.objectAtIndex === "function") return list.objectAtIndex(index);
    return list[index];
  }

  /** 读取对象属性，属性不存在时返回空值。 */
  function read(target, key) {
    try {
      return target[key];
    } catch (error) {
      return null;
    }
  }

  /** 视图的类名，去掉地址与属性部分。 */
  function className(view) {
    var text = "view";
    try {
      if (typeof view.description === "function") text = String(view.description());
    } catch (error) {
      return text;
    }
    var start = text.indexOf("<");
    var end = text.indexOf(":");
    if (start >= 0 && end > start) return text.slice(start + 1, end);
    return text.slice(0, 40);
  }

  /** 视图是否属于沉浸式界面元素。 */
  function isChrome(view) {
    var name = className(view);
    for (var index = 0; index < CHROME_NAMES.length; index += 1) {
      if (name.indexOf(CHROME_NAMES[index]) >= 0) return true;
    }
    return false;
  }

  /**
   * 某个子视图是否属于面板自身。
   *
   * 扫描场景子视图时必须排除面板，否则面板会被当成场景的顶栏或底栏，
   * 校正位置时把自身推离目标位置。
   */
  function belongsToPanel(candidate, panelView) {
    if (!candidate || !panelView) return false;
    var current = candidate;
    for (var depth = 0; depth < 6; depth += 1) {
      if (current === panelView) return true;
      current = read(current, "superview");
      if (!current) return false;
    }
    return false;
  }

  /**
   * 视图是否可见。
   *
   * 场景里有大量隐藏的备用视图，它们不参与布局。
   * 隐藏的视图不参与顶栏与底栏的判定。
   */
  function isVisible(view) {
    if (read(view, "hidden") === true) return false;
    var alpha = Number(read(view, "alpha"));
    return !(isFinite(alpha) && alpha <= 0.01);
  }

  /**
   * 扫描场景视图树。
   *
   * 场景的顶栏胶囊在插件舞台视图的内部，
   * 只看直接子视图会漏掉，因此逐层往下找。
   */
  function collectViews(view, depth, panelView, out) {
    if (!view || depth > MAX_SCAN_DEPTH) return out;
    var subviews = read(view, "subviews");
    var count = subviewCount(subviews);
    for (var index = 0; index < count; index += 1) {
      var subview = subviewAt(subviews, index);
      if (!subview) continue;
      if (belongsToPanel(subview, panelView)) continue;
      if (!isVisible(subview)) continue;
      out.push(subview);
      collectViews(subview, depth + 1, panelView, out);
    }
    return out;
  }

  /**
   * 场景顶栏的下沿。
   *
   * 顶栏由沉浸式胶囊与收起手柄构成。按类名识别，
   * 正文里位置与尺寸相近的装饰视图不会被误认成顶栏。
   */
  function topBarBottom(studyView, panelView) {
    var bottom = 0;
    var maxTop = studyView.bounds.height * TOP_BAND;
    var views = collectViews(studyView, 0, panelView, []);
    for (var index = 0; index < views.length; index += 1) {
      var subview = views[index];
      if (!isChrome(subview)) continue;
      var edge = barEdge(subview, studyView, maxTop);
      if (edge > bottom) bottom = edge;
    }
    if (bottom > 0) return bottom;
    return siblingBarBottom(studyView, panelView);
  }

  /** 视图作为控制条时的下沿，位置或高度不符合条件时返回 0。 */
  function barEdge(view, studyView, maxTop) {
    var frame = read(view, "frame");
    if (!frame) return 0;
    var height = Number(frame.height) || 0;
    if (height < BAR_MIN_HEIGHT || height > BAR_MAX_HEIGHT) return 0;
    var top = absoluteTop(view, studyView);
    if (top < -0.5 || top > maxTop) return 0;
    return top + height;
  }

  /**
   * 顶栏识别的兜底判据。
   *
   * 面板与场景顶栏处在同一个容器里，从面板往上逐层查看兄弟视图，
   * 只收贴顶的矮条。正文视图不在这个容器里，因此不会误判。
   */
  function siblingBarBottom(studyView, panelView) {
    var width = studyView.bounds.width;
    var current = read(panelView, "superview");
    for (var depth = 0; current && depth < 6; depth += 1) {
      var bottom = 0;
      var subviews = read(current, "subviews");
      var count = subviewCount(subviews);
      for (var index = 0; index < count; index += 1) {
        var subview = subviewAt(subviews, index);
        if (!subview || belongsToPanel(subview, panelView)) continue;
        if (!isVisible(subview)) continue;
        var frame = read(subview, "frame");
        if (frame && Number(frame.width) > width * 0.95) continue;
        var edge = barEdge(subview, studyView, TOP_FLUSH);
        if (edge > bottom) bottom = edge;
      }
      if (bottom > 0) return bottom;
      if (current === studyView) break;
      current = read(current, "superview");
    }
    return 0;
  }

  /** 视图顶边在场景视图坐标系中的位置。 */
  function absoluteTop(view, studyView) {
    var top = 0;
    var current = view;
    while (current && current !== studyView) {
      try {
        top += Number(current.frame.y) || 0;
      } catch (error) {
        return top;
      }
      current = current.superview;
    }
    return top;
  }

  function safeTop(studyView, panelView) {
    var barBottom = topBarBottom(studyView, panelView);
    if (barBottom > 0) {
      lastBarBottom = barBottom;
    } else {
      barBottom = lastBarBottom;
    }
    return barBottom + TOP_GAP;
  }

  /** 底部工具条的最上沿，用于限制面板高度。 */
  function bottomBarTop(studyView, panelView) {
    var height = studyView.bounds.height;
    var top = height;
    var views = collectViews(studyView, 0, panelView, []);
    for (var index = 0; index < views.length; index += 1) {
      var subview = views[index];
      if (!isChrome(subview)) continue;
      var frame = read(subview, "frame");
      if (!frame) continue;
      var barHeight = Number(frame.height) || 0;
      if (barHeight < BAR_MIN_HEIGHT || barHeight > BAR_MAX_HEIGHT) continue;
      var viewTop = absoluteTop(subview, studyView);
      if (viewTop < height * 0.5) continue;
      if (viewTop < top) top = viewTop;
    }
    return top;
  }

  function metrics() {
    var panel = getPanel();
    var study = getStudy();
    var view = panel && panel.view;
    var studyView = study && study.view;
    if (!view || !studyView) return null;
    var bounds = studyView.bounds;
    var top = safeTop(studyView, view);
    var bottom = bottomBarTop(studyView, view);
    return {
      top: top,
      maxWidth: Math.max(320, bounds.width - 24),
      maxHeight: Math.max(MIN_HEIGHT, bottom - top - BOTTOM_GAP),
    };
  }

  /**
   * 面板避让场景顶栏与底栏。
   *
   * 面板顶边停在场景顶栏下沿，留出 TOP_GAP 像素，不覆盖顶栏。
   * 顶栏收起时面板向上生长，展开时面板向下收缩，面板底边不动。
   * 顶栏下沿的变化量单独跟踪，作者向下拖出的距离因此不受影响。
   * 宿主扩大面板时可能向上生长，页面切换预设尺寸也会触发重排，
   * 因此每次布局后都要重新压回安全区。
   */
  function enforce() {
    var panel = getPanel();
    var study = getStudy();
    var view = panel && panel.view;
    var studyView = study && study.view;
    if (!view || !studyView) return null;
    var top = safeTop(studyView, view);
    var bounds = studyView.bounds;
    var bottom = bottomBarTop(studyView, view);
    var frame = view.frame;
    var nextY = Number(frame.y) || 0;
    var nextHeight = Number(frame.height) || 0;
    var currentTop = absoluteTop(view, studyView);

    // 停靠状态下，面板顶边跟随安全顶边，底边不动。
    if (!detached) {
      var shift = top - currentTop;
      if (Math.abs(shift) > 0.5) {
        nextY += shift;
        nextHeight -= shift;
        currentTop = top;
      }
    }

    // 面板顶边越过场景顶栏时压回去，并重新停靠。
    if (currentTop < top) {
      var correction = top - currentTop;
      nextY += correction;
      nextHeight -= correction;
      currentTop = top;
      detached = false;
    }

    var maxHeight = bottom - currentTop - BOTTOM_GAP;
    if (nextHeight > maxHeight) nextHeight = maxHeight;
    if (nextHeight < MIN_HEIGHT) nextHeight = MIN_HEIGHT;
    if (nextY !== frame.y || nextHeight !== frame.height) {
      try {
        view.frame = {
          x: frame.x,
          y: nextY,
          width: frame.width,
          height: nextHeight,
        };
      } catch (error) {
        console.log("[MN Writer] 调整面板位置失败：" + error);
      }
    }
    var panelObj = getPanel();
    if (panelObj) {
      try {
        var limit = Math.max(MIN_HEIGHT, maxHeight);
        if (Number(panelObj.maxContentHeight) !== limit) {
          panelObj.maxContentHeight = limit;
        }
      } catch (error) {
        console.log("[MN Writer] 设置面板高度上限失败：" + error);
      }
    }
    return {
      top: top,
      maxWidth: Math.max(320, bounds.width - 24),
      maxHeight: Math.max(MIN_HEIGHT, maxHeight),
      frame: view.frame,
    };
  }

  return {
    configure: configure,
    reset: reset,
    detach: detach,
    metrics: metrics,
    enforce: enforce,
  };
})();
