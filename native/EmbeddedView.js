// 脑图区嵌入视图。
//
// 视图覆盖在脑图区上方，加载插件页面。页面没有 window.mn，
// 与原生层的通信走自定义 URL 协议。

var __MN_WRITER_EMBEDDED_VIEW__ = (function () {
  var MAP_CANVAS_CLASS = "MindMapCanvas";
  var UTF8_ENCODING = 4;
  var MAP_SCROLL_CLASS = "MindMapScrollView";
  var SCROLL_SUFFIX = "ScrollView$";
  var PENCIL_CLASS = "PKCanvasView";

  var web = null;
  var host = null;

  function log(message) {
    if (typeof __MN_WRITER_LOG__ === "undefined") return;
    __MN_WRITER_LOG__.log(message);
  }

  function className(object) {
    try {
      return String(object).replace(/^\[object |\]$/g, "");
    } catch (error) {
      return "";
    }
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

  /** 在视图树里找到指定类名的子视图。 */
  function findChild(view, target, depth) {
    var subs = view.subviews || [];
    for (var index = 0; index < subs.length; index += 1) {
      if (className(subs[index]) === target) return subs[index];
    }
    if (depth > 1) {
      for (var inner = 0; inner < subs.length; inner += 1) {
        if ((subs[inner].subviews || []).length > 20) continue;
        var hit = findChild(subs[inner], target, depth - 1);
        if (hit) return hit;
      }
    }
    return null;
  }

  /** 找到脑图的承载视图。画布是脑图视图的直接子视图。 */
  function findMap(study) {
    var notebook = study ? study.notebookController : null;
    var mindmap = notebook ? notebook.mindmapView : null;
    if (!mindmap || !mindmap.subviews) return null;
    var subs = mindmap.subviews;
    // 脑图区本身是 MindMapScrollView，尺寸与脑图区一致。
    for (var index = 0; index < subs.length; index += 1) {
      if (className(subs[index]) === MAP_SCROLL_CLASS) {
        return { host: subs[index], canvas: findChild(subs[index], MAP_CANVAS_CLASS, 2) };
      }
    }
    // 宿主启用自带笔之后滚动视图会变成 PencilKit 的画布。
    for (var second = 0; second < subs.length; second += 1) {
      var name = className(subs[second]);
      if (!new RegExp(SCROLL_SUFFIX).test(name) && name !== PENCIL_CLASS) continue;
      return { host: subs[second], canvas: findChild(subs[second], MAP_CANVAS_CLASS, 2) };
    }
    // 找不到滚动视图时退回脑图视图本身。
    return { host: mindmap, canvas: null };
  }

  /** 读取插件包内的文件。 */
  function readPackageFile(mainPath, relative) {
    try {
      var path = String(mainPath) + "/" + String(relative);
      return String(NSString.stringWithContentsOfFileEncoding(path, UTF8_ENCODING) || "");
    } catch (error) {
      log("读取包内文件失败 " + relative + " " + error);
      return null;
    }
  }

  /**
   * 嵌入视图用的页面地址。
   *
   * 自建视图没有宿主注册的 mnpanel 协议处理器，
   * /pkg/ 开头的资源地址取不到，因此这份页面用相对路径引用包内的资源，
   * 由 WebView 按包内目录解析。
   */
  function embeddedPageUrl(mainPath) {
    var path = String(mainPath) + "/web-dist/index.html";
    try {
      if (!NSFileManager.defaultManager().fileExistsAtPath(path)) {
        log("找不到嵌入页面 " + path);
        return null;
      }
    } catch (error) {
      log("检查嵌入页面失败 " + error);
      return null;
    }
    return NSURL.fileURLWithPath(path);
  }

  /** 页面里可用的包内文件地址。 */
  function packageUrl(mainPath, relative) {
    return "file://" + String(mainPath) + "/" + String(relative);
  }


  /** 嵌入视图打开期间停用的宿主手势识别器。 */
  var suspendedRecognizers = [];

  /** 读出一个视图挂载的手势识别器。 */
  function recognizersOf(view) {
    try {
      var list = view && view.gestureRecognizers;
      if (!list) return [];
      var count = typeof list.count === "function" ? Number(list.count()) : Number(list.length || 0);
      var result = [];
      for (var index = 0; index < count; index += 1) {
        result.push(typeof list.objectAtIndex === "function" ? list.objectAtIndex(index) : list[index]);
      }
      return result;
    } catch (error) {
      return [];
    }
  }

  /**
   * 暂停宿主在脑图区的手势。
   *
   * 嵌入视图盖在脑图上方，宿主的手势识别器仍然会收到这些触摸，
   * 点按与拖选会同时作用到下面的脑图上。视图打开期间停用它们，关闭时恢复。
   */
  function suspendGestures(study, target) {
    var views = [];
    try {
      var notebook = study ? study.notebookController : null;
      if (notebook && notebook.mindmapView) views.push(notebook.mindmapView);
    } catch (error) {
      // 取不到脑图视图时只处理目标视图。
    }
    if (target && target.host) views.push(target.host);
    if (target && target.canvas) views.push(target.canvas);
    var count = 0;
    for (var v = 0; v < views.length; v += 1) {
      var list = recognizersOf(views[v]);
      for (var index = 0; index < list.length; index += 1) {
        var recognizer = list[index];
        try {
          if (recognizer && recognizer.enabled) {
            recognizer.enabled = false;
            suspendedRecognizers.push(recognizer);
            count += 1;
          }
        } catch (error) {
          // 单个识别器不可写时忽略。
        }
      }
    }
    log("暂停宿主手势 " + count + " 个");
  }

  /** 恢复宿主的脑图手势。 */
  function resumeGestures() {
    if (!suspendedRecognizers.length) return;
    for (var index = 0; index < suspendedRecognizers.length; index += 1) {
      try {
        suspendedRecognizers[index].enabled = true;
      } catch (error) {
        // 识别器已被回收时忽略。
      }
    }
    suspendedRecognizers = [];
  }

  /**
   * 收紧网页视图的触摸行为。
   *
   * 关掉电话、地址一类的自动识别，并让网页视图自身的滚动视图不参与回弹，
   * 触摸留给页面处理。
   */
  function hardenWebView(view) {
    try {
      view.dataDetectorTypes = 0;
    } catch (error) {
      // 属性不可写时忽略。
    }
    try {
      var scroll = view.scrollView;
      if (scroll) {
        scroll.bounces = false;
        scroll.showsVerticalScrollIndicator = false;
        scroll.showsHorizontalScrollIndicator = false;
      }
    } catch (error) {
      // 滚动视图不可用时忽略。
    }
  }

  /**
   * 打开脑图区视图。
   *
   * 页面以源码方式加载，基础地址指向 mnpanel，
   * 这样页面里的相对路径与包内资源保持一致。
   */
  function open(study, mainPath) {
    close();
    var target = findMap(study);
    if (!target) {
      log("找不到脑图承载视图");
      return { ok: false, reason: "map" };
    }
    var pageUrl = embeddedPageUrl(mainPath);
    if (!pageUrl) {
      return { ok: false, reason: "html" };
    }
    host = target.host;
    // 视图覆盖脑图区，位置取脑图区在父视图中的区域。
    var container = host.superview;
    var frame = container
      ? { x: host.frame.x, y: host.frame.y, width: host.frame.width, height: host.frame.height }
      : host.frame;
    web = new UIWebView(frame);
    web.scalesPageToFit = false;
    web.autoresizingMask = (1 << 1) | (1 << 4);
    hardenWebView(web);
    suspendGestures(study, target);
    __MN_WRITER_HOST_BRIDGE__.attach(web);
    try {
      container.insertSubviewAboveSubview(web, host);
    } catch (error) {
      log("挂载视图失败 " + error);
      close();
      return { ok: false, reason: "attach" };
    }
    try {
      // 用文件地址加载包内页面，页面里的相对路径由 WebView 按包内目录解析。
      web.loadRequest(NSURLRequest.requestWithURL(pageUrl));
    } catch (error) {
      log("加载页面失败 " + error);
      close();
      return { ok: false, reason: "load" };
    }
    log("脑图区视图已打开");
    return { ok: true };
  }

  /** 关闭脑图区视图。 */
  function close() {
    resumeGestures();
    if (!web) return;
    try {
      web.stopLoading();
      web.delegate = null;
      web.removeFromSuperview();
    } catch (error) {
      log("移除视图失败 " + error);
    }
    web = null;
    host = null;
    __MN_WRITER_HOST_BRIDGE__.detach();
  }

  /** 视图是否在显示。 */
  function isOpen() {
    return Boolean(web);
  }

  /** 脑图区是否存在。存在时才能切到嵌入形态。 */
  function hasMap(study) {
    return Boolean(findMap(study));
  }

  /** 跟随宿主的布局变化调整视图位置。 */
  function layout(study) {
    if (!web) return;
    var target = findMap(study);
    if (!target) {
      close();
      return;
    }
    host = target.host;
    web.frame = {
      x: host.frame.x,
      y: host.frame.y,
      width: host.frame.width,
      height: host.frame.height,
    };
  }

  return {
    open: open,
    close: close,
    isOpen: isOpen,
    hasMap: hasMap,
    layout: layout,
    current: function () {
      return web;
    },
  };
})();