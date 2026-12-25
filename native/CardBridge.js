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

  /**
   * 把媒体清单拆成媒体项。
   *
   * 清单里每项是一个哈希，项与项之间用连字符分隔，
   * 每项末尾也带一个连字符。取哈希时去掉尾部连字符，
   * 按哈希取回字节才取得到。
   */
  function mediaParts(note, noteId) {
    var explicitText = [member(note, "kind"), member(note, "type"), member(note, "noteType"), member(note, "mediaType")];
    for (var fieldIndex = 0; fieldIndex < explicitText.length; fieldIndex += 1) {
      var field = String(explicitText[fieldIndex] || "").toLowerCase();
      if (/^(text|root-text|blank)$/.test(field)) return [];
    }
    var list = textOf(note, "mediaList");
    if (!list) return [];
    // 高亮文本是选区里的图注文字，作为图片的说明。
    var highlight = member(note, "textHighlight");
    var caption = String(member(highlight, "highlight_text") || "").trim();
    var parts = [];
    var segments = list.split("-");
    for (var index = 0; index < segments.length; index += 1) {
      var hash = segments[index].trim();
      if (!hash) continue;
      // 清单里的项不一定都有字节。有的项是笔迹或已失效的引用，
      // 取不到字节的项不要交给页面，否则页面显示读取失败。
      if (!hasMediaBytes(hash)) continue;
      parts.push({
        index: parts.length,
        contentId: hash,
        hash: hash,
        kind: "image",
        mimeType: "image/png",
        renderable: true,
        contentPath: "/notes/" + String(textOf(note, "noteId") || noteId) + "/content/" + hash,
        ocrText: caption || undefined,
      });
    }
    return parts;
  }

  /** 判断某个哈希能不能取到字节。 */
  function hasMediaBytes(hash) {
    try {
      var data = Database.sharedInstance().getMediaByHash(hash);
      return Boolean(data) && Number(data.length()) > 0;
    } catch (error) {
      return false;
    }
  }

  /** 探针：记录媒体清单里每一项的取回情况。 */
  function probeMediaList(note) {
    if (typeof __MN_WRITER_LOG__ === "undefined" || !__MN_WRITER_LOG__.probe) return;
    var list = textOf(note, "mediaList");
    if (!list) return;
    var segments = list.split("-");
    for (var index = 0; index < segments.length; index += 1) {
      var hash = segments[index].trim();
      if (!hash) continue;
      var length;
      try {
        var data = Database.sharedInstance().getMediaByHash(hash);
        length = data ? Number(data.length()) : 0;
      } catch (error) {
        length = -1;
      }
      __MN_WRITER_LOG__.probe("媒体项 " + hash.slice(0, 40) + " 字节=" + length);
    }
  }

  function readCard(noteId, isExcerpt) {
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
    var excerpt = textOf(note, "excerptText");
    var notes = textOf(note, "notesText");
    var texts = [];
    if (excerpt) texts.push({ index: 0, text: excerpt, excerpt: true });
    // 笔记正文里记录着图片引用。摘录图片的引用地址在这里，
    // 页面据此按哈希取回图片。
    if (notes && notes !== excerpt) texts.push({ index: texts.length, text: notes });
    var parts = mediaParts(note, noteId);
    probeMediaList(note);
    var page = member(note, "startPage");
    var colorIndex = member(note, "colorIndex");
    if (typeof __MN_WRITER_LOG__ !== "undefined" && __MN_WRITER_LOG__.probe) {
      __MN_WRITER_LOG__.probe(
        "卡片文本 摘录文字=[" +
          String(excerpt) +
          "] 笔记正文=[" +
          String(notes).slice(0, 200) +
          "] 媒体项数=" +
          parts.length,
      );
    }
    return {
      noteid: textOf(note, "noteId") || String(noteId),
      found: true,
      title: textOf(note, "noteTitle"),
      preview: excerpt ? excerpt.slice(0, 120) : "",
      texts: texts,
      // 卡片上的图片。页面按这里的哈希取回字节。
      parts: parts,
      comments: commentsOf(note),
      hashtags: hashtagsOf(note),
      sourceAnchor: {
        page: typeof page === "number" ? page : null,
        bookmd5: textOf(note, "docMd5") || null,
        // 摘录身份由调用方给出。纯图片摘录没有摘录文字，
        // 靠有没有文字来推断会把摘录卡误判成笔记卡。
        hasExcerpt: isExcerpt === true || Boolean(excerpt),
      },
      metadata: { colorIndex: typeof colorIndex === "number" ? colorIndex : undefined },
    };
  }

  /**
   * 批量读取卡片。
   *
   * 网页桥的批量读卡一次能读很多张，逐张直读同样按批量形状返回。
   */
  function readCards(noteIds, isExcerpt) {
    var items = [];
    var ids = Array.isArray(noteIds) ? noteIds : [];
    for (var index = 0; index < ids.length; index += 1) {
      var card = readCard(ids[index], isExcerpt);
      if (card) items.push(card);
    }
    return { items: items };
  }

  return { readCard: readCard, readCards: readCards };
})();
