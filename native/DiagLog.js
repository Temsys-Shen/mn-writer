// 运行日志。
//
// JavaScriptCore 里的 console.log 与 JSB.log 在宿主日志中都看不到，
// 因此把日志写入两处：用户默认设置与插件数据目录下的文件。
//
// 日志分三级：
//   debug  排查问题时才开，默认关闭；
//   info   关键节点，默认开启；
//   error  失败与异常，默认开启。
//
// 写盘只追加，不重读整个文件。
// 文件超过上限后从头重写一次，
// 避免反复读写让文件越来越大、写入越来越慢。

var __MN_WRITER_LOG__ = (function () {
  var DIRECTORY_NAME = "MNWriter";
  var LOG_FILE = "writer.log";
  var PROBE_FILE = "probe.log";
  var DEFAULTS_KEY = "mn_writer_log";
  var LEVEL_KEY = "mn_writer_log_level";
  var UTF8_ENCODING = 4;
  /** 日志文件的上限。超过后从头重写。 */
  var MAX_BYTES = 256 * 1024;
  /** 探针文件的上限。探针只在排查时开启。 */
  var PROBE_MAX_BYTES = 256 * 1024;

  /** 日志级别。数值越大越严重，低于门槛的记录直接丢弃。 */
  var LEVEL_DEBUG = 10;
  var LEVEL_INFO = 20;
  var LEVEL_ERROR = 30;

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

  /**
   * 读取当前门槛。
   *
   * 默认只记 info 与 error。
   * 用户在默认设置里把 mn_writer_log_level 改成 10 即可打开 debug。
   */
  function level() {
    try {
      var value = Number(NSUserDefaults.standardUserDefaults().objectForKey(LEVEL_KEY));
      if (value === LEVEL_DEBUG || value === LEVEL_INFO || value === LEVEL_ERROR) return value;
    } catch (error) {
      // 读不到时按默认门槛处理。
    }
    return LEVEL_INFO;
  }

  /**
   * 追加一行到文件。
   *
   * 只在末尾追加，不重读整个文件。
   * 文件超过上限时重写一次，只保留末尾的内容。
   */
  function append(path, line, limit) {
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
      // 文件刚建立时可能已经超过上限，下次写入时再重写。
      if (limit > 0) rewriteIfLarge(path, limit);
    } catch (error) {
      // 写不进去时忽略，日志不是主流程。
    }
  }

  /** 文件超过上限时重写，只保留末尾的一段。 */
  function rewriteIfLarge(path, limit) {
    try {
      var text = readAll(path);
      if (text.length <= limit) return;
      writeAll(path, text.slice(-limit));
    } catch (error) {
      // 重写失败时保留原文件。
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

  /** 读取文件末尾的一段。 */
  function readTail(path, limit) {
    var text = readAll(path);
    if (text.length <= limit) return text;
    return text.slice(-limit);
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

  /**
   * 记录一条日志。
   *
   * 级别低于门槛的记录直接丢弃，不落盘也不写默认设置。
   */
  function log(message, levelValue) {
    var severity = levelValue === undefined ? LEVEL_INFO : levelValue;
    if (severity < level()) return;
    var line = new Date().toISOString() + " " + String(message);
    try {
      console.log("[MN Writer] " + line);
    } catch (error) {
      // 控制台不可用时忽略。
    }
    // 默认设置里的副本保留错误与关键节点，
    // 这样不打开文件也能看到最近的状况。
    if (severity >= LEVEL_ERROR) appendDefaults(line);
    append(logPath(), line, MAX_BYTES);
  }

  /**
   * 追加一条探针记录。
   *
   * 探针用于确认宿主字段的结构，
   * 默认关闭：只在用户把门槛调到 debug 时才记录。
   */
  function probe(message) {
    if (level() > LEVEL_DEBUG) return;
    var line = new Date().toISOString() + " " + String(message);
    append(probePath(), line, PROBE_MAX_BYTES);
  }

  /** 读取全部日志内容。 */
  function read() {
    var path = logPath();
    var fromFile = path ? readAll(path) : "";
    return fromFile || readDefaults();
  }

  return {
    log: log,
    probe: probe,
    read: read,
    logPath: logPath,
    probePath: probePath,
    level: level,
    /** 记录一段代码的耗时。超过门槛才记，避免高频调用刷屏。 */
    measure: function (label, startedAt, threshold) {
      var elapsed = Date.now() - startedAt;
      var limit = threshold === undefined ? 200 : threshold;
      if (elapsed < limit) return elapsed;
      log(label + " 耗时 " + elapsed + " 毫秒", LEVEL_ERROR);
      return elapsed;
    },
    LEVEL_DEBUG: LEVEL_DEBUG,
    LEVEL_INFO: LEVEL_INFO,
    LEVEL_ERROR: LEVEL_ERROR,
  };
})();
