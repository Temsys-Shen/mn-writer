// 选区探测。
//
// 读取 MarginNote 文档里的当前选区，确认能用哪些原生接口拿到选中的文字、
// 页码与矩形，以及能不能据此创建摘录。

var __MN_WRITER_SELECTION__ = (function () {
  /** 写一行运行日志。日志模块没有载入时静默跳过。 */
  function log(message) {
    if (typeof __MN_WRITER_LOG__ === "undefined") return;
    __MN_WRITER_LOG__.log(message, __MN_WRITER_LOG__.LEVEL_DEBUG);
  }

  /**
   * 把媒体清单拆成哈希。
   *
   * 清单里每项是一个哈希，项与项之间用连字符分隔，每项末尾也带一个连字符。
   */
  function mediaPartsOf(note) {
    var list = String(member(note, "mediaList") || "");
    if (!list) return [];
    var result = [];
    var segments = list.split("-");
    for (var index = 0; index < segments.length; index += 1) {
      var hash = segments[index].trim();
      if (hash) result.push(hash);
    }
    return result;
  }

  function arrayFromNSArray(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value;

    var count = typeof value.count === "function" ? Number(value.count()) : Number(value.length || 0);
    var result = [];
    for (var index = 0; index < count; index += 1) {
      if (typeof value.objectAtIndex === "function") result.push(value.objectAtIndex(index));
      else result.push(value[index]);
    }
    return result;
  }

  function noteIdOf(value) {
    if (!value) return "";
    if (value.note && value.note.note) {
      return String(value.note.note.noteId || value.note.note.noteid || "");
    }
    if (value.note && (value.note.noteId || value.note.noteid)) {
      return String(value.note.noteId || value.note.noteid);
    }
    if (value.noteId || value.noteid) return String(value.noteId || value.noteid);
    return "";
  }

  function studyController(context) {
    var window = context && context.window ? context.window : null;
    if (!window) return null;
    return Application.sharedInstance().studyController(window);
  }

  /** 取得当前打开的文档控制器。 */
  function documentController(context) {
    try {
      var controller = studyController(context);
      if (!controller || !controller.readerController) return null;
      return controller.readerController.currentDocumentController || null;
    } catch (error) {
      console.log("[MN Writer] 读取文档控制器失败：" + error);
      return null;
    }
  }

  /** 读取属性的值，属性被桥接成方法时调用该方法。 */
  function member(object, name) {
    try {
      if (!object) return undefined;
      var value = object[name];
      return typeof value === "function" ? value.call(object) : value;
    } catch (error) {
      return undefined;
    }
  }

  /** 把选区信息整理成可序列化的对象。 */
  function describeSelection(context) {
    var controller = documentController(context);
    if (!controller) return { ok: false, reason: "no-document" };
    var result = {
      ok: true,
      docMd5: member(controller, "docMd5"),
      currPageIndex: member(controller, "currPageIndex"),
      currPageNo: member(controller, "currPageNo"),
      notebookId: member(controller, "notebookId"),
      isSelectionText: member(controller, "isSelectionText"),
      selectionText: member(controller, "selectionText"),
    };
    try {
      var image = controller.imageFromSelection();
      result.imageLength = image ? Number(image.length()) : 0;
    } catch (error) {
      result.imageError = String(error);
    }
    // 读取选区不能调用 highlightFromSelection，那个调用会真的创建摘录，
    // 选区随即被消耗掉，随后的摘录创建必然失败。
    return result;
  }

  function selectedNoteIds(context) {
    try {
      var controller = studyController(context);
      if (!controller || !controller.notebookController) return [];
      var mindmapView = controller.notebookController.mindmapView;
      if (!mindmapView) return [];

      var seen = {};
      var ids = [];
      arrayFromNSArray(mindmapView.selViewLst).forEach(function (item) {
        var noteId = noteIdOf(item);
        if (!noteId || seen[noteId]) return;
        seen[noteId] = true;
        ids.push(noteId);
      });
      return ids;
    } catch (error) {
      console.log("[MN Writer] 读取脑图选中卡片失败：" + error);
      return [];
    }
  }

  /**
   * 用当前选区创建摘录。
   *
   * 宿主自带这个能力，highlightFromSelection 会按模板配置的摘录工具流程走，
   * 摘出来的卡带上工具配置好的标签、颜色与 AI 归属。返回值是脑图上的笔记对象。
   */
  function createExcerpt(context) {
    var controller = documentController(context);
    if (!controller) {
      log("创建摘录失败：没有打开的文档");
      return { ok: false, reason: "没有打开的文档" };
    }
    // 宿主要读当前选区才有摘录。先确认选区存在，
    // 没有选区时不要去调用创建接口，避免把选区状态搅乱。
    var selectionText = member(controller, "selectionText");
    var isSelectionText = member(controller, "isSelectionText");
    // 选区图片要在创建摘录之前读。创建摘录之后选区随即消失，
    // 那时再读就取不到图片了。
    var selectionImage = null;
    try {
      selectionImage = controller.imageFromSelection();
    } catch (error) {
      log("选区图片读取失败 " + String(error));
    }
    var created;
    try {
      created = controller.highlightFromSelection();
    } catch (error) {
      log("创建摘录抛错 " + error);
      return { ok: false, reason: "摘录创建失败" };
    }
    if (!created) {
      log("创建摘录失败：宿主没有返回摘录对象");
      return { ok: false, reason: "当前没有选中的文字" };
    }
    var noteId = member(created, "noteId");
    log(
      "摘录已创建 卡片=" +
        String(noteId) +
        " 媒体项数=" +
        mediaPartsOf(created).length +
        " 选区图片长度=" +
        (selectionImage ? Number(selectionImage.length()) : 0),
    );
    log(
      "摘录已创建 卡片=" +
        String(noteId) +
        " 页码=" +
        String(member(created, "startPage")) +
        " 文字长度=" +
        String(member(created, "excerptText") || "").length,
    );
    return {
      ok: true,
      noteId: noteId,
      cardNoteId: member(created, "groupNoteId") || member(created, "originNoteId") || noteId,
      // 这张卡是摘录。原样传给页面，页面据此判断卡片类型，
      // 不再靠有没有摘录文字来推断，纯图片摘录同样是摘录卡。
      isExcerpt: true,
      title: member(created, "noteTitle"),
      excerptText: member(created, "excerptText"),
      selectionText: selectionText,
      isSelectionText: isSelectionText,
      originNoteId: member(created, "originNoteId"),
      groupNoteId: member(created, "groupNoteId"),
      startPage: member(created, "startPage"),
      endPage: member(created, "endPage"),
      startPos: member(created, "startPos"),
      endPos: member(created, "endPos"),
      notebookId: member(created, "notebookId"),
      docMd5: member(created, "docMd5"),
      hasExcerptSelection: member(created, "hasExcerptSelection"),
      allText: member(created, "allNoteText"),
    };
  }


  return {
    arrayFromNSArray: arrayFromNSArray,
    selectedNoteIds: selectedNoteIds,
    describeSelection: describeSelection,
    createExcerpt: createExcerpt,
  };
})();
