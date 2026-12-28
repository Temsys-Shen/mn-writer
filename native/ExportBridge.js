// 文稿导出。
//
// 网页视图不处理下载请求，锚点点击会被静默丢弃。
// 这里把内容写成文件，再交给系统的保存与分享面板。

var __MN_WRITER_EXPORT__ = (function () {
  var DIRECTORY_NAME = "MNWriter";
  var EXPORT_DIRECTORY = "Exports";
  var UTF8_ENCODING = 4;

  function directoryPath() {
    try {
      var app = Application.sharedInstance();
      var root = app.tempPath || app.documentPath;
      if (!root) return null;
      return String(root) + "/" + DIRECTORY_NAME + "/" + EXPORT_DIRECTORY;
    } catch (error) {
      return null;
    }
  }

  function ensureDirectory(path) {
    try {
      var manager = NSFileManager.defaultManager();
      if (manager.fileExistsAtPath(path)) return true;
      return Boolean(
        manager.createDirectoryAtPathWithIntermediateDirectoriesAttributes(path, true, null),
      );
    } catch (error) {
      console.log("[MN Writer] 创建导出目录失败：" + String(error));
      return false;
    }
  }

  /** 文件名里的路径分隔符与保留字符一律换成连字符。 */
  function safeName(name) {
    var value = String(name || "").replace(/[\\/:*?"<>|]/g, "-").trim();
    return value || "未命名文稿";
  }

  /**
   * 把内容写成文件并弹出系统的保存面板。
   *
   * 返回值里的 ok 只表示文件已经写好；
   * shared 为假时保存面板没有弹出来，文件仍在导出目录里。
   */
  function save(payload) {
    var body = payload || {};
    var filename = safeName(body.filename);
    var content = typeof body.content === "string" ? body.content : "";
    var uti = body.uti ? String(body.uti) : "public.plain-text";
    var directory = directoryPath();
    if (!directory) return { ok: false, reason: "path" };
    if (!ensureDirectory(directory)) return { ok: false, reason: "directory" };
    var path = directory + "/" + filename;
    try {
      var data = NSData.dataWithStringEncoding(content, UTF8_ENCODING);
      if (!data) return { ok: false, reason: "encode" };
      if (!data.writeToFileAtomically(path, true)) return { ok: false, reason: "write" };
    } catch (error) {
      console.log("[MN Writer] 写入导出文件失败：" + String(error));
      return { ok: false, reason: "write" };
    }
    try {
      Application.sharedInstance().saveFileWithUti(path, uti);
      return { ok: true, path: path, shared: true };
    } catch (error) {
      // 保存面板弹不出来时退回直接打开文件。
      try {
        Application.sharedInstance().openURL(NSURL.fileURLWithPath(path));
      } catch (openError) {
        console.log("[MN Writer] 打开导出文件失败：" + String(openError));
      }
      return { ok: true, path: path, shared: false };
    }
  }

  return { save: save };
})();
