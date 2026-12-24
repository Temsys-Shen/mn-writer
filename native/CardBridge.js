// 卡片直读。
//
// 嵌入脑图区的视图访问不到网页桥，读卡走代理会等满超时。
// 摘录刚创建时必须立刻读回卡片，因此这里直连 MarginNote 的数据库接口，
// 把卡片快照整理成页面需要的形状。

var __MN_WRITER_CARD__ = (function () {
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

  /** 把原生数组转成普通数组。 */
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

  /** 取出笔记对象上的文字。 */
  function textOf(note, name) {
    var value = member(note, name);
    return typeof value === "string" ? value : "";
  }

  /**
   * 取出元素上的文字。
   *
   * 批注与标签的元素既可能是字符串，也可能是带 text 字段的对象，
   * 两种形态都要能取出文字。
   */
  function textOfItem(item) {
    if (typeof item === "string") return item;
    var direct = textOf(item, "text");
    if (direct) return direct;
    var name = textOf(item, "name");
    if (name) return name;
    var hashtag = textOf(item, "hashtag");
    if (hashtag) return hashtag;
    return "";
  }

  /** 取出笔记的标签。 */
  function hashtagsOf(note) {
    var result = [];
    arrayFromNSArray(member(note, "hashtags")).forEach(function (item) {
      var value = textOfItem(item);
      if (value) result.push(value);
    });
    return result;
  }

  /** 取出笔记的批注。 */
  function commentsOf(note) {
    var result = [];
    arrayFromNSArray(member(note, "comments")).forEach(function (item) {
      var text = textOfItem(item);
      if (!text) return;
      result.push({ text: text, type: textOf(item, "type") || "text" });
    });
    return result;
  }

  /**
   * 按标识读取一张卡片。
   *
   * 返回的形状与网页桥的批量读卡一致，页面两侧共用同一套解析逻辑。
   */
  function readCard(noteId) {
    if (!noteId) return null;
    var note;
    try {
      note = Database.sharedInstance().getNoteById(String(noteId));
    } catch (error) {
      if (typeof __MN_WRITER_LOG__ !== "undefined") {
        __MN_WRITER_LOG__.log("读取卡片失败 " + noteId + " " + error);
      }
      return null;
    }
    if (!note) return null;
    if (typeof __MN_WRITER_LOG__ !== "undefined") {
      __MN_WRITER_LOG__.log(
        "直读卡片 " +
          String(noteId) +
          " 标题=" +
          textOf(note, "noteTitle") +
          " 摘录长度=" +
          textOf(note, "excerptText").length +
          " 批注数=" +
          arrayFromNSArray(member(note, "comments")).length,
      );
    }
    var excerpt = textOf(note, "excerptText");
    var texts = [];
    if (excerpt) texts.push({ index: 0, text: excerpt, excerpt: true });
    var page = member(note, "startPage");
    var colorIndex = member(note, "colorIndex");
    return {
      noteid: textOf(note, "noteId") || String(noteId),
      found: true,
      title: textOf(note, "noteTitle"),
      preview: excerpt ? excerpt.slice(0, 120) : "",
      texts: texts,
      comments: commentsOf(note),
      hashtags: hashtagsOf(note),
      sourceAnchor: {
        page: typeof page === "number" ? page : null,
        bookmd5: textOf(note, "docMd5") || null,
        hasExcerpt: Boolean(excerpt),
      },
      metadata: { colorIndex: typeof colorIndex === "number" ? colorIndex : undefined },
    };
  }

  /**
   * 批量读取卡片。
   *
   * 网页桥的批量读卡一次能读很多张，逐张直读同样按批量形状返回。
   */
  function readCards(noteIds) {
    var items = [];
    var ids = Array.isArray(noteIds) ? noteIds : [];
    for (var index = 0; index < ids.length; index += 1) {
      var card = readCard(ids[index]);
      if (card) items.push(card);
    }
    return { items: items };
  }

  return { readCard: readCard, readCards: readCards };
})();
