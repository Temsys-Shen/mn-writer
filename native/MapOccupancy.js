// 面板接管脑图区。
//
// 嵌入形态下把浮动面板的网页面挪到脑图区上方：页面已在运行，
// 不走协议中转。接管期间跟随脑图区尺寸，并去掉浮动窗口的阴影与圆角。

var __MN_WRITER_OCCUPANCY__ = (function () {
  var getPanel = function () { return null; };
  var occupied = false;
  var savedFrame = null;
  var savedSuperview = null;
  var occupiedHost = null;
  var savedLook = null;

  function configure(deps) { getPanel = deps.getPanel; }

  function isOccupied() { return occupied; }

  function viewOf() {
    var panel = getPanel();
    if (!panel) return null;
    try { return panel.view || null; } catch (error) { return null; }
  }

  function boxOf(frame) {
    return {
      x: Number(frame.x) || 0,
      y: Number(frame.y) || 0,
      width: Number(frame.width) || 0,
      height: Number(frame.height) || 0,
    };
  }

  /** 去掉浮动窗口的阴影与圆角。 */
  function flatten(view) {
    var look = { shadow: null, corner: null, windowShadow: null };
    try {
      var layer = view.layer;
      if (layer) {
        look.shadow = Number(layer.shadowOpacity) || 0;
        look.corner = Number(layer.cornerRadius) || 0;
        layer.shadowOpacity = 0;
        layer.cornerRadius = 0;
      }
    } catch (error) { /* 忽略 */ }
    try {
      var winLayer = view.window && view.window.layer;
      if (winLayer) {
        look.windowShadow = Number(winLayer.shadowOpacity) || 0;
        winLayer.shadowOpacity = 0;
      }
    } catch (error) { /* 忽略 */ }
    savedLook = look;
  }

  function restoreLook(view) {
    if (!savedLook) return;
    try {
      var layer = view.layer;
      if (layer) {
        if (savedLook.shadow !== null) layer.shadowOpacity = savedLook.shadow;
        if (savedLook.corner !== null) layer.cornerRadius = savedLook.corner;
      }
    } catch (error) { /* 忽略 */ }
    try {
      var winLayer = view.window && view.window.layer;
      if (winLayer && savedLook.windowShadow !== null) winLayer.shadowOpacity = savedLook.windowShadow;
    } catch (error) { /* 忽略 */ }
    savedLook = null;
  }

  /** 把面板挂进脑图区容器，与脑图区处在同一层级。 */
  function occupy(host) {
    var view = viewOf();
    if (!view || !host) return false;
    var container = host.superview;
    if (!container) return false;
    try {
      savedSuperview = view.superview;
      savedFrame = boxOf(view.frame);
      container.insertSubviewAboveSubview(view, host);
      view.frame = boxOf(host.frame);
      view.alpha = 1;
      view.userInteractionEnabled = true;
      occupiedHost = host;
      occupied = true;
      flatten(view);
      if (typeof __MN_WRITER_LOG__ !== "undefined") {
        __MN_WRITER_LOG__.log("面板挂到脑图区 " + JSON.stringify(boxOf(host.frame)));
      }
      return true;
    } catch (error) {
      if (typeof __MN_WRITER_LOG__ !== "undefined") {
        __MN_WRITER_LOG__.log("面板挂到脑图区失败 " + error, __MN_WRITER_LOG__.LEVEL_ERROR);
      }
      return false;
    }
  }

  /** 脑图区尺寸变化时让面板跟着变。 */
  function follow(host) {
    var view = viewOf();
    if (!occupied || !view || !host) return false;
    try {
      occupiedHost = host;
      view.frame = boxOf(host.frame);
      view.userInteractionEnabled = true;
      return true;
    } catch (error) { /* 忽略 */ return false; }
  }

  function release() {
    if (!occupied) return false;
    occupied = false;
    var view = viewOf();
    if (view) {
      if (savedSuperview) {
        try { savedSuperview.addSubview(view); } catch (error) { /* 忽略 */ }
      }
      if (savedFrame) {
        try { view.frame = savedFrame; } catch (error) { /* 忽略 */ }
      }
      restoreLook(view);
    }
    savedSuperview = null;
    savedFrame = null;
    occupiedHost = null;
    return true;
  }

  return {
    configure: configure,
    isOccupied: isOccupied,
    occupy: occupy,
    follow: follow,
    release: release,
  };
})();
