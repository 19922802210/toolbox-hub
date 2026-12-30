'use strict';
/**
 * 测试用的严格 XML 解析器（只依赖 Node 内置）：Node 没有 DOMParser，用它确认导出的 SVG 是格式良好的 XML。
 * 支持：XML 声明、注释、元素、属性（单 / 双引号）、自闭合、文本、预定义实体与数字字符引用、CDATA。
 * 发现问题就抛错：标签不匹配、属性重复、属性值含 <、未定义的实体、多个根元素、根元素外有文本等。
 * 浏览器里的 DOMParser 校验放在 e2e 测试里做。
 */

const NAME_START = /[A-Za-z_:\u00C0-\uFFFF]/;
const NAME_CHAR = /[A-Za-z0-9_:.\-\u00B7\u00C0-\uFFFF]/;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(s, where) {
  return s.replace(/&([^;\s&]*);?/g, (m, body) => {
    if (!m.endsWith(';')) throw new Error('裸露的 & 出现在' + where);
    if (body[0] === '#') {
      const code = body[1] === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code)) throw new Error('无效的字符引用 ' + m);
      return String.fromCodePoint(code);
    }
    if (!(body in ENTITIES)) throw new Error('未定义的实体 ' + m);
    return ENTITIES[body];
  });
}

/**
 * @param {string} src
 * @returns {{name:string, attrs:Object<string,string>, children:object[], text:string}} 根元素
 */
function parseXml(src) {
  let i = 0;
  const n = src.length;
  const stack = [];
  let root = null;

  const fail = (msg) => {
    const line = src.slice(0, i).split('\n').length;
    throw new Error('XML 错误（第 ' + line + ' 行）：' + msg);
  };
  const readName = () => {
    if (!NAME_START.test(src[i] || '')) fail('无效的名称起始字符 ' + JSON.stringify(src[i]));
    const s = i;
    while (i < n && NAME_CHAR.test(src[i])) i++;
    return src.slice(s, i);
  };
  const skipWs = () => {
    while (i < n && /\s/.test(src[i])) i++;
  };

  if (src.charCodeAt(0) === 0xfeff) i = 1;
  if (src.startsWith('<?xml', i)) {
    const end = src.indexOf('?>', i);
    if (end < 0) fail('XML 声明没有结束');
    i = end + 2;
  }
  while (i < n) {
    if (src[i] === '<') {
      if (src.startsWith('<!--', i)) {
        const end = src.indexOf('-->', i + 4);
        if (end < 0) fail('注释没有结束');
        if (src.slice(i + 4, end).includes('--')) fail('注释里不能有 --');
        i = end + 3;
        continue;
      }
      if (src.startsWith('<![CDATA[', i)) {
        if (!stack.length) fail('CDATA 在根元素外');
        const end = src.indexOf(']]>', i);
        if (end < 0) fail('CDATA 没有结束');
        stack[stack.length - 1].text += src.slice(i + 9, end);
        i = end + 3;
        continue;
      }
      if (src.startsWith('<?', i)) {
        const end = src.indexOf('?>', i);
        if (end < 0) fail('处理指令没有结束');
        i = end + 2;
        continue;
      }
      if (src.startsWith('<!', i)) fail('不支持 DOCTYPE 等声明');
      if (src[i + 1] === '/') {
        i += 2;
        const name = readName();
        skipWs();
        if (src[i] !== '>') fail('结束标签缺少 >');
        i++;
        const top = stack.pop();
        if (!top || top.name !== name)
          fail('结束标签 </' + name + '> 与开始标签 <' + (top ? top.name : '') + '> 不匹配');
        continue;
      }
      i++;
      const el = { name: readName(), attrs: {}, children: [], text: '' };
      for (;;) {
        const before = i;
        skipWs();
        if (src[i] === '/' && src[i + 1] === '>') {
          i += 2;
          attach(el, true);
          break;
        }
        if (src[i] === '>') {
          i++;
          attach(el, false);
          break;
        }
        if (i === before) fail('属性之间缺少空白');
        const an = readName();
        skipWs();
        if (src[i] !== '=') fail('属性 ' + an + ' 缺少 =');
        i++;
        skipWs();
        const q = src[i];
        if (q !== '"' && q !== "'") fail('属性 ' + an + ' 的值缺少引号');
        const end = src.indexOf(q, i + 1);
        if (end < 0) fail('属性值没有结束');
        const raw = src.slice(i + 1, end);
        if (raw.includes('<')) fail('属性值里不能有 <');
        if (an in el.attrs) fail('属性重复：' + an);
        el.attrs[an] = decodeEntities(raw, '属性 ' + an);
        i = end + 1;
      }
      continue;
    }
    const next = src.indexOf('<', i);
    const end = next < 0 ? n : next;
    const text = src.slice(i, end);
    if (!stack.length) {
      if (text.trim()) fail('根元素外有文本');
    } else {
      stack[stack.length - 1].text += decodeEntities(text, '文本');
    }
    i = end;
  }
  if (stack.length) fail('元素 <' + stack[stack.length - 1].name + '> 没有结束');
  if (!root) fail('没有根元素');
  return root;

  function attach(el, selfClosing) {
    if (stack.length) stack[stack.length - 1].children.push(el);
    else if (root) fail('有多个根元素');
    else root = el;
    if (!selfClosing) stack.push(el);
  }
}

/** 深度优先遍历所有元素 */
function walkXml(node, fn) {
  fn(node);
  node.children.forEach((c) => walkXml(c, fn));
}

/** 元素及其后代的全部文本 */
function textContent(node) {
  return node.text + node.children.map(textContent).join('');
}

module.exports = { parseXml, walkXml, textContent };
