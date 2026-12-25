// 运行日志。
//
// JavaScriptCore 里的 console.log 与 JSB.log 在宿主日志中都看不到，
// 因此把日志写入两处：用户默认设置与插件数据目录下的文件。
// 文件只保留末尾 32 千字节，避免长期使用后无限增长。

var __MN_WRITER_LOG__ = (function () {
  var DIRECTORY_NAME = "MNWriter";
  var LOG_FILE = "writer.log";
  var PROBE_FILE = "probe.log";
  var DEFAULTS_KEY = "mn_writer_log";
  var UTF8_ENCODING = 4;
  var MAX_BYTES = 32000;

  function documentRoot() {
    try {
      var base = Application.sharedInstance().documentPath;
      return base ? String(base) : null;
    } catch (error) {
      return null;
    }
  }

  function logPath() {
    var root = documentRoot();
    return root ? root + "/" + DIRECTORY_NAME + "/" + LOG_FILE : null;
  }

  /** 探针记录的路径。探针记录单独成文，不受滚动限制。 */
  function probePath() {
    var root = documentRoot();
    return root ? root + "/" + DIRECTORY_NAME + "/" + PROBE_FILE : null;
  }

  /**
   * 追加一条探针记录。
   *
   * 探针记录用于确认宿主字段的结构，运行日志会被高频消息冲掉，
   * 因此单独写一个文件，追加写，不做截断。
   */
  function probe(message) {
    var line = new Date().toISOString() + " " + String(message);
    var path = probePath();
    if (!path) return;
    var directory = path.slice(0, path.lastIndexOf("/"));
    if (!ensureDirectory(directory)) return;
    var data = NSData.dataWithStringEncoding(line + "\n", UTF8_ENCODING);
    if (!data) return;
    try {
      var handle = NSFileHandle.fileHandleForWritingAtPath(path);
      if (handle) {
        handle.seekToEndOfFile();
        handle.writeData(data);
        handle.closeFile();
        return;
      }
      data.writeToFileAtomically(path, false);
    } catch (error) {
      // 探针写不进去时忽略。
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
      return false;
    }
  }

  function readAll(path) {
    try {
      return String(NSString.stringWithContentsOfFileEncoding(path, UTF8_ENCODING) || "");
    } catch (error) {
      return "";
    }
  }

  function writeAll(path, text) {
    try {
      var data = NSData.dataWithStringEncoding(String(text), UTF8_ENCODING);
      if (!data) return false;
      return Boolean(data.writeToFileAtomically(path, true));
    } catch (error) {
      return false;
    }
  }

  /** 把一行日志追加到用户默认设置。文件写入失败时仍有记录。 */
  function appendDefaults(line) {
    try {
      var store = NSUserDefaults.standardUserDefaults();
      var previous = String(store.objectForKey(DEFAULTS_KEY) || "");
      store.setObjectForKey(String(previous.slice(-MAX_BYTES) + line + "\n"), DEFAULTS_KEY);
    } catch (error) {
      // 默认设置不可用时忽略。
    }
  }

  /** 读取用户默认设置里的日志。 */
  function readDefaults() {
    try {
      return String(NSUserDefaults.standardUserDefaults().objectForKey(DEFAULTS_KEY) || "");
    } catch (error) {
      return "";
    }
  }

  /** 追加一行日志。 */
  function log(message) {
    var line = new Date().toISOString() + " " + String(message);
    try {
      console.log("[MN Writer] " + line);
    } catch (error) {
      // 控制台不可用时忽略。
    }
    appendDefaults(line);
    var path = logPath();
    if (!path) return;
    var directory = path.slice(0, path.lastIndexOf("/"));
    if (!ensureDirectory(directory)) return;
    var previous = readAll(path);
    writeAll(path, String(previous.slice(-MAX_BYTES) + line + "\n"));
  }

  /** 读取全部日志内容。 */
  function read() {
    var path = logPath();
    var fromFile = path ? readAll(path) : "";
    return fromFile || readDefaults();
  }

  return { log: log, probe: probe, read: read, logPath: logPath, probePath: probePath };
})();
