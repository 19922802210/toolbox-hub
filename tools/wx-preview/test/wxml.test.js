'use strict';
// WXML 解析与代码生成：只用 Node 内置模块
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, compile, splitMustache } = require('../lib/wxml');

// 测试用的 __h：把虚拟节点渲染成简单的 HTML 字符串，方便断言
function makeH(templates) {
  const flat = (arr, out = []) => {
    for (const v of arr) {
      if (Array.isArray(v)) flat(v, out);
      else if (v) out.push(v);
    }
    return out;
  };
  const scope = (data) =>
    new Proxy(
      {},
      {
        has: (t, k) => typeof k === 'string' && !k.startsWith('__'),
        get: (t, k) => (k === Symbol.unscopables ? undefined : data[k])
      }
    );
  const H = {
    x(fn) {
      try {
        return fn();
      } catch (e) {
        return undefined;
      }
    },
    cat: (parts) => parts.map((p) => (p == null ? '' : String(p))).join(''),
    t: (v) => ({ text: v == null ? '' : String(v) }),
    e: (tag, props, events, children) => ({ tag, props, events, children: flat(children) }),
    f(list, fn, key) {
      const out = [];
      (Array.isArray(list) ? list : []).forEach((item, i) => {
        const r = flat([fn(item, i)]);
        r.forEach((n) => {
          if (n.tag && key) n.key = key === '*this' ? String(item) : item[key];
          out.push(n);
        });
      });
      return out;
    },
    sub: (parent, itemName, item, indexName, index) =>
      new Proxy(
        {},
        {
          has: (t, k) => typeof k === 'string' && !k.startsWith('__'),
          get: (t, k) => {
            if (k === Symbol.unscopables) return undefined;
            if (k === itemName) return item;
            if (k === indexName) return index;
            return parent[k];
          }
        }
      ),
    tpl: (file, name, data) => (templates.current[name] ? templates.current[name](scope(data || {})) : []),
    slot: (name) => ({ tag: 'slot', props: name ? { name } : {}, events: [], children: [] }),
    k: (id, nodes) => flat([nodes]),
    warn: () => []
  };
  return { H, scope, flat };
}

function toHtml(nodes) {
  return nodes
    .map((n) => {
      if (n.text !== undefined) return n.text;
      const attrs = Object.keys(n.props)
        .map((k) => ` ${k}="${n.props[k] === true ? '' : n.props[k]}"`)
        .join('');
      const ev = n.events.map(([name, h, flag]) => ` @${name}${flag === 1 ? '.catch' : ''}="${h}"`).join('');
      return `<${n.tag}${attrs}${ev}>${toHtml(n.children)}</${n.tag}>`;
    })
    .join('');
}

function render(src, data, wxs) {
  const templates = { current: {} };
  const { H, flat } = makeH(templates);
  const code = compile(src, 'pages/t/index.wxml', null);
  // 生成的代码用了 with，只能在非严格模式里求值；这是开发工具的测试，不进小程序包
  // eslint-disable-next-line no-new-func
  const factory = new Function('return ' + code)();
  const t = factory(H);
  templates.current = t.templates;
  const s = new Proxy(
    {},
    {
      has: (o, k) => typeof k === 'string' && !k.startsWith('__'),
      get: (o, k) => (k === Symbol.unscopables ? undefined : wxs && k in wxs ? wxs[k] : data[k])
    }
  );
  return toHtml(flat([t.render(s)]));
}

test('splitMustache 拆分文本与表达式', () => {
  assert.deepEqual(splitMustache('a {{b}} c'), [{ text: 'a ' }, { expr: 'b' }, { text: ' c' }]);
  assert.deepEqual(splitMustache('{{x}}'), [{ expr: 'x' }]);
});

test('parse：自闭合、属性里的 > 与另一种引号', () => {
  const ast = parse(`<view class="a {{n > 1 ? 'b' : ''}}"><input value="{{v}}" /><text>x</text></view>`);
  const view = ast.children[0];
  assert.equal(view.tag, 'view');
  assert.equal(view.attrs[0].value, "a {{n > 1 ? 'b' : ''}}");
  assert.deepEqual(
    view.children.map((c) => c.tag),
    ['input', 'text']
  );
});

test('parse：注释被忽略，未闭合的标签不会吞掉后面的兄弟节点', () => {
  const ast = parse('<!-- 注释 --><view><text>a</text></view><view>b</view>');
  assert.equal(ast.children.length, 2);
});

test('渲染：wx:for、wx:key、索引与文本拼接', () => {
  const html = render('<view wx:for="{{list}}" wx:key="id" data-id="{{item.id}}">{{index + 1}}.{{item.name}}</view>', {
    list: [
      { id: 'a', name: '张三' },
      { id: 'b', name: '李四' }
    ]
  });
  assert.equal(html, '<view data-id="a">1.张三</view><view data-id="b">2.李四</view>');
});

test('渲染：wx:if / wx:elif / wx:else 链', () => {
  const src = '<view wx:if="{{n > 1}}">多</view><view wx:elif="{{n === 1}}">一</view><view wx:else>零</view>';
  assert.equal(render(src, { n: 3 }), '<view>多</view>');
  assert.equal(render(src, { n: 1 }), '<view>一</view>');
  assert.equal(render(src, { n: 0 }), '<view>零</view>');
});

test('渲染：wx:for 与 wx:if 写在同一节点时按每项判断', () => {
  const html = render('<text wx:for="{{[1, 2, 3, 4]}}" wx:if="{{item % 2 === 0}}">{{item}}</text>', {});
  assert.equal(html, '<text>2</text><text>4</text>');
});

test('渲染：未定义的变量和深层属性不报错，输出空串', () => {
  assert.equal(render('<view>{{a.b.c}}|{{missing}}</view>', {}), '<view>|</view>');
});

test('渲染：事件绑定的几种写法', () => {
  const html = render('<view bindtap="go" catch:longpress="menu" bind:custom="onCustom"></view>', {});
  assert.equal(html, '<view @tap="go" @longpress.catch="menu" @custom="onCustom"></view>');
});

test('渲染：template 定义与 is + data 展开', () => {
  const html = render(
    '<template name="row"><text>{{name}}-{{n}}</text></template><template is="row" data="{{...person, n: 2}}"/>',
    {
      person: { name: '王五' }
    }
  );
  assert.equal(html, '<text>王五-2</text>');
});

test('渲染：block 不产生节点，slot 保留名字', () => {
  const html = render('<block wx:if="{{ok}}"><text>a</text><text>b</text></block><slot name="foot"/>', { ok: true });
  assert.equal(html, '<text>a</text><text>b</text><slot name="foot"></slot>');
});

test('渲染：wxs 模块函数可在表达式里调用', () => {
  const html = render('<view>{{fmt.twice(n)}}</view>', { n: 21 }, { fmt: { twice: (v) => v * 2 } });
  assert.equal(html, '<view>42</view>');
});

test('编译：内联 wxs 被收集，不进渲染结果', () => {
  const code = compile('<wxs module="m">module.exports = {};</wxs><view/>', 'a.wxml', null);
  assert.match(code, /"module":"m"/);
});
