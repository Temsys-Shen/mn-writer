/**
 * 原生层能直接处理的命令。
 *
 * 这些命令不经过网页桥，在原生层就地完成。
 * 嵌入形态下每次调用都要跳一次自定义协议，
 * 跳转会中断页面当前的脚本执行，
 * 因此能就地处理的命令绝不绕道网页桥。
 */

export const DIRECT_COMMANDS = new Set([
  'cards:read',
  'cards:push',
  'selection:list',
  'selection:read',
  'media:read',
  'citekey:list',
  'citekey:endpoint',
  'citekey:index',
  'embed:state',
  'embed:enter',
  'embed:exit',
  'layout:metrics',
  'layout:apply',
  'export:save',
  'storage:load',
  'storage:save',
  'documents:load',
  'documents:save',
  'knowledge:load',
  'knowledge:save',
])
