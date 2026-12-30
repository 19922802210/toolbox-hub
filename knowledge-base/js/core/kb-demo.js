/**
 * 示例知识库（中文 / English 两套，内容全部虚构）。
 * 人名只用张三、李四、王五等化名，单位只用示例公司、示例广场，电话为掩码，邮箱为 example.com。
 * 每日笔记按「今天」往前推算日期，所以任何时候载入都像是刚记过的样子。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBDemo = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const DAY = 24 * 3600 * 1000;
  const L = (...lines) => lines.join('\n');
  const ROUTE_ID = 'att_demo_route';

  function routeSvg(lang) {
    const zh = lang !== 'en';
    const t = zh
      ? {
          title: '巡检路线示意图（示例）',
          a: 'A 区 · 商铺',
          b: 'B 区 · 停车场',
          c: 'C 区 · 设备房',
          d: '消防通道',
          start: '起点：监控室'
        }
      : {
          title: 'Patrol route (example)',
          a: 'Zone A · Shops',
          b: 'Zone B · Parking',
          c: 'Zone C · Plant room',
          d: 'Fire lane',
          start: 'Start: control room'
        };
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" font-family="sans-serif">',
      '<rect width="640" height="360" rx="18" fill="#f4f7fb"/>',
      '<text x="32" y="44" font-size="20" font-weight="700" fill="#1f2a3d">' + t.title + '</text>',
      '<rect x="32" y="70" width="270" height="120" rx="12" fill="#ffffff" stroke="#c7d2e4" stroke-width="2"/>',
      '<text x="48" y="100" font-size="15" fill="#46556b">' + t.a + '</text>',
      '<rect x="330" y="70" width="278" height="120" rx="12" fill="#ffffff" stroke="#c7d2e4" stroke-width="2"/>',
      '<text x="346" y="100" font-size="15" fill="#46556b">' + t.b + '</text>',
      '<rect x="32" y="214" width="270" height="116" rx="12" fill="#ffffff" stroke="#c7d2e4" stroke-width="2"/>',
      '<text x="48" y="244" font-size="15" fill="#46556b">' + t.c + '</text>',
      '<rect x="330" y="214" width="278" height="116" rx="12" fill="#fff4f2" stroke="#f0b8ae" stroke-width="2"/>',
      '<text x="346" y="244" font-size="15" fill="#a2402f">' + t.d + '</text>',
      '<path d="M90 160 L250 160 L250 130 L420 130 L560 130 L560 290 L420 290 L250 290 L90 290" fill="none" stroke="#2f6fde" stroke-width="4" stroke-dasharray="12 8" stroke-linecap="round"/>',
      ...[
        [90, 160],
        [250, 130],
        [560, 130],
        [560, 290],
        [250, 290],
        [90, 290]
      ].map(
        ([x, y], i) =>
          `<circle cx="${x}" cy="${y}" r="15" fill="#2f6fde"/><text x="${x}" y="${y + 5}" font-size="14" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text>`
      ),
      '<text x="62" y="186" font-size="13" fill="#2f6fde">' + t.start + '</text>',
      '</svg>'
    ].join('');
  }

  function zhNotes(d) {
    return [
      {
        title: '欢迎使用知识库',
        folder: '',
        pinned: true,
        starred: true,
        age: 0.02,
        body: L(
          '# 欢迎使用知识库',
          '',
          '这是一个**示例知识库**，用来演示双向链接、关系图谱和全文搜索。内容全部是虚构的，可以随意修改；正式使用前，在「设置 → 数据」里一键清除示例笔记即可。',
          '',
          '> [!tip] 三分钟上手',
          '> 1. 在正文里输入 `[[`，选一篇笔记，就建立了一条链接。',
          '> 2. 打开右侧的「反向链接」，看看谁链接到了当前笔记。',
          '> 3. 点左侧的「关系图谱」，所有笔记和链接一目了然。',
          '',
          '## 从这里开始',
          '',
          '- [[示例公司新员工入职指南]]：典型的「入口笔记」，串起入职要看的所有资料。',
          '- [[安全巡检规程]]：操作规程类笔记，适合用链接拆成小步骤。',
          '- [[读书笔记：示例书名]]：读书摘录，配合 [[卡片笔记法]] 整理想法。',
          '- [[项目复盘：示例广场停车场改造]]：项目复盘，引用了规程和会议纪要。',
          '- [[知识管理方法]]：几种常见的笔记方法。',
          '',
          '## 常用操作',
          '',
          '| 操作 | 快捷键 |',
          '|---|---|',
          '| 快速切换笔记 | <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>P</kbd> |',
          '| 新建笔记 | <kbd>Alt</kbd> + <kbd>N</kbd> |',
          '| 打开今天的每日笔记 | <kbd>Alt</kbd> + <kbd>D</kbd> |',
          '| 搜索 | <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> |',
          '',
          '更多写法见 [[Markdown 语法速查]]，全部快捷键见 [[常用快捷键]]。还没想好放哪的点子，先丢进 [[待整理的想法]]。',
          '',
          '#入门'
        )
      },
      {
        title: 'Markdown 语法速查',
        folder: '',
        age: 1.2,
        body: L(
          '# Markdown 语法速查',
          '',
          '本页演示知识库支持的写法，左边是源码，右边是效果。#入门',
          '',
          '## 文字',
          '',
          '**粗体**、*斜体*、~~删除线~~、==高亮==、`行内代码`、<kbd>Ctrl</kbd>、H<sub>2</sub>O、x<sup>2</sup>。',
          '',
          '## 列表与任务',
          '',
          '- 无序列表',
          '  - 可以嵌套',
          '1. 有序列表',
          '2. 第二项',
          '- [x] 已完成的任务（在预览里点复选框，会直接改写源码）',
          '- [ ] 未完成的任务',
          '',
          '## 引用与提示框',
          '',
          '> 普通引用：知识不在于收藏，而在于连接。',
          '',
          '> [!warning] 注意',
          '> 提示框写法和 Obsidian 一致：`> [!note]`、`> [!tip]`、`> [!warning]`、`> [!danger]`。',
          '',
          '## 表格',
          '',
          '| 左对齐 | 居中 | 右对齐 |',
          '|:--|:-:|--:|',
          '| 苹果 | 3 | 12.5 |',
          '| 香蕉 | 10 | 8.0 |',
          '',
          '## 代码',
          '',
          '```js',
          '// 代码块带语言标注、复制按钮和基础高亮',
          'function greet(name) {',
          // eslint-disable-next-line no-template-curly-in-string -- 示例笔记里的代码片段，就是模板字符串原文
          '  return `你好，${name}`;',
          '}',
          '```',
          '',
          '## 链接',
          '',
          '- 笔记链接：[[安全巡检规程]]',
          '- 带显示文字：[[安全巡检规程|巡检规程]]',
          '- 指向标题：[[巡检异常处理流程#上报]]',
          '- 不存在的笔记显示为虚线，点击即创建：[[还没写的笔记]]',
          '- 外部链接：[示例网站](https://example.com)',
          '- 脚注[^1]',
          '',
          '## 嵌入与图片',
          '',
          '嵌入另一篇笔记的某一节：',
          '',
          '![[第一周任务清单#第一天]]',
          '',
          '粘贴的图片保存为附件：',
          '',
          '![巡检路线示意图](attachment:' + ROUTE_ID + ')',
          '',
          '---',
          '',
          '[^1]: 脚注会显示在文末，点编号可以来回跳转。'
        )
      },
      {
        title: '常用快捷键',
        folder: '',
        age: 3.5,
        body: L(
          '# 常用快捷键',
          '',
          'Mac 上把 Ctrl 换成 ⌘。在编辑器里按 <kbd>Ctrl</kbd> + <kbd>/</kbd> 也能随时查看。',
          '',
          '| 功能 | 快捷键 |',
          '|---|---|',
          '| 快速切换 | Ctrl + P |',
          '| 搜索 | Ctrl + Shift + F |',
          '| 新建笔记 | Alt + N |',
          '| 今天的每日笔记 | Alt + D |',
          '| 切换编辑 / 并排 / 预览 | Ctrl + E |',
          '| 专注模式 | Ctrl + . |',
          '| 粗体 / 斜体 | Ctrl + B / Ctrl + I |',
          '| 插入链接 | Ctrl + K |',
          '| 行内代码 | Ctrl + ` |',
          '| 立即保存 | Ctrl + S |',
          '',
          '回到 [[欢迎使用知识库]]。'
        )
      },
      {
        title: '知识管理方法',
        folder: '',
        age: 6,
        body: L(
          '# 知识管理方法',
          '',
          '几种常用的方法，可以混着用：',
          '',
          '1. [[卡片笔记法]]：一张卡片只写一个想法，用链接把卡片连起来。',
          '2. [[费曼学习法]]：用自己的话讲给别人听，讲不清楚的地方就是没懂的地方。',
          '3. [[间隔重复]]：按遗忘曲线安排复习。',
          '4. 每日笔记：每天一篇，随手记，周末再整理到主题笔记里。',
          '',
          '实践案例见 [[读书笔记：示例书名]]。',
          '',
          '#方法论'
        )
      },
      {
        title: '示例公司新员工入职指南',
        folder: '入职',
        starred: true,
        age: 2,
        body: L(
          '# 示例公司新员工入职指南',
          '',
          '欢迎加入示例公司！这篇笔记是入职资料的入口，按顺序看就行。#入职',
          '',
          '## 第一周',
          '',
          '- 照着 [[第一周任务清单]] 一项项完成。',
          '- 认识同事：[[团队介绍]]。',
          '- 开通账号：[[办公系统使用说明]]。',
          '',
          '## 必读规程',
          '',
          '- [[安全巡检规程]]（所有岗位必读）',
          '- [[消防设施检查要点]]',
          '- [[巡检异常处理流程]]',
          '',
          '## 联系方式',
          '',
          '| 事项 | 联系人 | 电话 | 邮箱 |',
          '|---|---|---|---|',
          '| 入职手续 | 王五 | 138****0001 | hr@example.com |',
          '| 安全培训 | 李四 | 138****0002 | safety@example.com |',
          '',
          '办公地址：示例路 1 号示例广场 5 楼。'
        )
      },
      {
        title: '第一周任务清单',
        folder: '入职',
        age: 2.1,
        body: L(
          '# 第一周任务清单',
          '',
          '## 第一天',
          '',
          '- [x] 领取工牌和工位',
          '- [x] 开通办公系统账号，见 [[办公系统使用说明]]',
          '- [ ] 和导师张三见面，了解 [[团队介绍]]',
          '',
          '## 第二天',
          '',
          '- [ ] 学习 [[安全巡检规程]]',
          '- [ ] 跟岗一次白班巡检',
          '',
          '## 第三到五天',
          '',
          '- [ ] 学习 [[消防设施检查要点]]，完成一次实操',
          '- [ ] 参加 [[会议纪要：周例会]]',
          '- [ ] 写一篇入职小结，链接到 [[示例公司新员工入职指南]]',
          '',
          '#入职 #待办'
        )
      },
      {
        title: '团队介绍',
        folder: '入职',
        age: 4,
        body: L(
          '# 团队介绍',
          '',
          '| 姓名 | 岗位 | 负责 |',
          '|---|---|---|',
          '| 张三 | 运营主管 | 新人导师、[[项目复盘：示例广场停车场改造]] |',
          '| 李四 | 安全主管 | [[安全巡检规程]]、[[夜间巡检注意事项]] |',
          '| 王五 | 人事专员 | 入职手续、[[第一周任务清单]] |',
          '| 赵六 | 工程主管 | [[消防设施检查要点]] |',
          '| 钱七 | 客服专员 | 投诉与回访 |',
          '| 孙八 | 财务专员 | 报销与预算 |',
          '',
          '> 有问题先问导师，再问对应负责人。',
          '',
          '#入职'
        )
      },
      {
        title: '办公系统使用说明',
        folder: '入职',
        age: 5,
        body: L(
          '# 办公系统使用说明',
          '',
          '1. 账号由人事开通，初始密码通过短信发送，首次登录后必须修改。',
          '2. 请假、报销、工单都在系统里提交，审批进度可以随时查看。',
          '3. 巡检记录在手机端填写，异常情况按 [[巡检异常处理流程]] 处理。',
          '',
          '> [!note] 账号安全',
          '> 不要把账号借给别人，也不要把密码写在便签上。',
          '',
          '相关：[[第一周任务清单]]。#入职'
        )
      },
      {
        title: '安全巡检规程',
        folder: '规程',
        starred: true,
        age: 1,
        body: L(
          '# 安全巡检规程',
          '',
          '适用于示例广场全体安保与工程人员。#规程/安全',
          '',
          '## 巡检频次',
          '',
          '| 区域 | 白班 | 夜班 |',
          '|---|---|---|',
          '| 商铺区 | 每 2 小时 | 每 3 小时 |',
          '| 停车场 | 每 2 小时 | 每 2 小时 |',
          '| 设备房 | 每班 1 次 | 每班 1 次 |',
          '',
          '## 巡检路线',
          '',
          '![巡检路线示意图](attachment:' + ROUTE_ID + ')',
          '',
          '## 检查内容',
          '',
          '1. 消防设施：按 [[消防设施检查要点]] 逐项检查。',
          '2. 通道：消防通道、安全出口不得堵塞、上锁。',
          '3. 设备：设备房无异响、无异味、无漏水。',
          '4. 夜间另见 [[夜间巡检注意事项]]。',
          '',
          '## 发现异常',
          '',
          '按 [[巡检异常处理流程]] 上报和处置，并在系统里留痕。'
        )
      },
      {
        title: '消防设施检查要点',
        folder: '规程',
        age: 7,
        body: L(
          '# 消防设施检查要点',
          '',
          '| 设施 | 检查项 | 合格标准 |',
          '|---|---|---|',
          '| 灭火器 | 压力表 | 指针在绿区 |',
          '| 灭火器 | 有效期 | 未过期、铅封完好 |',
          '| 消火栓 | 箱内配件 | 水带、枪头齐全 |',
          '| 应急灯 | 按测试键 | 能亮、亮度正常 |',
          '| 疏散指示 | 外观 | 清晰、无遮挡 |',
          '',
          '- [ ] 每月 1 日由赵六组织一次全面检查',
          '- [ ] 发现问题当天报修',
          '',
          '回到 [[安全巡检规程]]。#规程/消防'
        )
      },
      {
        title: '巡检异常处理流程',
        folder: '规程',
        age: 3,
        body: L(
          '# 巡检异常处理流程',
          '',
          '## 判断',
          '',
          '先判断是否危及人身安全：是 → 立即疏散并报警；否 → 进入上报流程。',
          '',
          '## 上报',
          '',
          '1. 拍照留证（注意不要拍到顾客正脸）。',
          '2. 在系统里提交工单，写清楚时间、位置、现象。',
          '3. 通知当班主管，夜间按 [[夜间巡检注意事项]] 的联系顺序。',
          '',
          '> [!danger] 严禁',
          '> 不得擅自处置带电设备和燃气管道。',
          '',
          '## 复盘',
          '',
          '重大异常处理完后一周内复盘，参考 [[复盘模板]]，例子见 [[项目复盘：示例广场停车场改造]]。',
          '',
          '#规程/安全'
        )
      },
      {
        title: '夜间巡检注意事项',
        folder: '规程',
        age: 8,
        body: L(
          '# 夜间巡检注意事项',
          '',
          '- 两人同行，随身带手电和对讲机。',
          '- 每到一个点位打卡，路线同 [[安全巡检规程]]。',
          '- 联系顺序：当班主管 → 安全主管李四 → 值班经理。',
          '- 遇到异常按 [[巡检异常处理流程]]。',
          '',
          '#规程/安全'
        )
      },
      {
        title: '读书笔记：示例书名',
        folder: '读书笔记',
        age: 5.5,
        body: L(
          '# 读书笔记：示例书名',
          '',
          '> 「笔记的价值不在于记了多少，而在于以后能不能找到、能不能用上。」',
          '',
          '## 要点',
          '',
          '1. 用自己的话复述，参见 [[费曼学习法]]。',
          '2. 一条笔记只写一个观点，见 [[卡片笔记法]]。',
          '3. 定期回顾，见 [[间隔重复]][^1]。',
          '',
          '## 我的想法',
          '',
          '- 工作中的规程也可以拆成卡片，比如把 [[安全巡检规程]] 的每一步单独写。',
          '- 读完一章就写一段总结，写进当天的每日笔记。',
          '',
          '[^1]: 书里建议的复习间隔是 1 天、3 天、7 天、14 天、30 天。',
          '',
          '#读书'
        )
      },
      {
        title: '费曼学习法',
        folder: '读书笔记',
        age: 9,
        body: L(
          '# 费曼学习法',
          '',
          '1. 选一个概念。',
          '2. 假装讲给完全不懂的人听。',
          '3. 卡住的地方回去重新学。',
          '4. 用更简单的话再讲一遍。',
          '',
          '常和 [[间隔重复]] 搭配使用。总览见 [[知识管理方法]]。#方法论'
        )
      },
      {
        title: '间隔重复',
        folder: '读书笔记',
        age: 10,
        body: L(
          '# 间隔重复',
          '',
          '| 第几次复习 | 间隔 |',
          '|---|---|',
          '| 1 | 1 天 |',
          '| 2 | 3 天 |',
          '| 3 | 7 天 |',
          '| 4 | 14 天 |',
          '',
          '理解了再记，效果更好，见 [[费曼学习法]]。#方法论'
        )
      },
      {
        title: '卡片笔记法',
        folder: '读书笔记',
        age: 11,
        body: L(
          '# 卡片笔记法',
          '',
          '- **原子化**：一张卡片一个想法。',
          '- **用自己的话**：不要大段摘抄。',
          '- **建立链接**：每写一张新卡片，都想想它和哪张旧卡片有关。',
          '',
          '这正是双向链接的用处。实践见 [[读书笔记：示例书名]]，总览见 [[知识管理方法]]。#方法论'
        )
      },
      {
        title: '项目复盘：示例广场停车场改造',
        folder: '项目',
        age: 1.5,
        body: L(
          '# 项目复盘：示例广场停车场改造',
          '',
          '负责人：张三　参与：李四、赵六　#项目/复盘',
          '',
          '## 背景',
          '',
          '停车场照明老化，高峰期排队超过 10 分钟，投诉集中。',
          '',
          '## 目标与结果',
          '',
          '| 指标 | 目标 | 结果 |',
          '|---|---|---|',
          '| 高峰排队时间 | < 5 分钟 | 4 分钟 |',
          '| 照明故障 | 0 | 1（已修复） |',
          '| 预算 | 不超支 | 节省 6% |',
          '',
          '## 做得好的',
          '',
          '- 施工期间每天巡检，问题按 [[巡检异常处理流程]] 当天关闭。',
          '- 每周在 [[会议纪要：周例会]] 同步进度。',
          '',
          '## 可以改进的',
          '',
          '- 临时导向牌不够醒目，下次提前做。',
          '- 夜间施工要提前通知，参见 [[夜间巡检注意事项]]。',
          '',
          '用的是 [[复盘模板]]。'
        )
      },
      {
        title: '会议纪要：周例会',
        folder: '项目',
        age: 2.5,
        body: L(
          '# 会议纪要：周例会',
          '',
          '参会：张三、李四、王五、赵六　#会议',
          '',
          '## 议题',
          '',
          '1. 停车场改造进度，见 [[项目复盘：示例广场停车场改造]]。',
          '2. 新同事入职安排，见 [[第一周任务清单]]。',
          '',
          '## 待办',
          '',
          '- [x] 李四：更新 [[安全巡检规程]] 的路线图',
          '- [ ] 赵六：月初组织消防检查',
          '- [ ] 王五：准备下周的入职材料'
        )
      },
      {
        title: '复盘模板',
        folder: '模板',
        age: 12,
        body: L(
          '# 复盘模板',
          '',
          '## 背景',
          '',
          '## 目标与结果',
          '',
          '| 指标 | 目标 | 结果 |',
          '|---|---|---|',
          '|  |  |  |',
          '',
          '## 做得好的',
          '',
          '## 可以改进的',
          '',
          '## 下一步',
          '',
          '- [ ] ',
          '',
          '#模板'
        )
      },
      {
        title: U.formatDate(d - DAY, 'YYYY-MM-DD'),
        folder: '每日笔记',
        age: 1,
        body: L(
          '# ' + U.formatDate(d - DAY, 'YYYY-MM-DD'),
          '',
          '## 今日重点',
          '',
          '- [x] 整理 [[项目复盘：示例广场停车场改造]]',
          '- [ ] 给新同事讲一遍 [[安全巡检规程]]',
          '',
          '## 记录',
          '',
          '下午试了 [[费曼学习法]]，讲给新同事听，发现自己对消防通道的要求记得不清楚，回头补到 [[消防设施检查要点]]。',
          '',
          '昨天：[[' + U.formatDate(d - 2 * DAY, 'YYYY-MM-DD') + ']]',
          '',
          '#日记'
        )
      },
      {
        title: U.formatDate(d - 2 * DAY, 'YYYY-MM-DD'),
        folder: '每日笔记',
        age: 2,
        body: L(
          '# ' + U.formatDate(d - 2 * DAY, 'YYYY-MM-DD'),
          '',
          '- 参加 [[会议纪要：周例会]]。',
          '- 读完 [[读书笔记：示例书名]] 第三章。',
          '',
          '#日记'
        )
      },
      {
        title: '待整理的想法',
        folder: '',
        age: 0.5,
        body: L(
          '# 待整理的想法',
          '',
          '- 安全巡检规程里的路线图可以按季节调整。',
          '- 把费曼学习法用到新员工培训上。',
          '- 建一篇 [[灵感收集箱]]，专门放零散的点子。',
          '- 年底写一篇 [[年度计划]]。',
          '',
          '> 右侧「未链接的提及」会找出上面这些没加链接的笔记名，一键就能转成链接。',
          '',
          '#待办'
        )
      }
    ];
  }

  function enNotes(d) {
    return [
      {
        title: 'Welcome to your knowledge base',
        folder: '',
        pinned: true,
        starred: true,
        age: 0.02,
        body: L(
          '# Welcome to your knowledge base',
          '',
          'This is a **sample knowledge base** that shows off two-way links, the graph view and full-text search. Everything here is fictional, so feel free to edit it. When you are ready to start for real, remove the sample notes in Settings → Data.',
          '',
          '> [!tip] Three-minute tour',
          '> 1. Type `[[` in a note and pick another note to create a link.',
          '> 2. Open **Backlinks** on the right to see which notes link here.',
          '> 3. Click **Graph** on the left to see all notes and links at once.',
          '',
          '## Start here',
          '',
          '- [[Example Co. new hire guide]]: a typical "hub" note that ties onboarding material together.',
          '- [[Safety patrol procedure]]: a procedure, split into small linked steps.',
          '- [[Reading notes - Example Book]]: book notes, organised with the [[Zettelkasten]] method.',
          '- [[Retrospective - Example Plaza parking upgrade]]: a project retrospective that cites procedures and meeting notes.',
          '- [[Knowledge management methods]]: a few common note-taking methods.',
          '',
          '## Handy shortcuts',
          '',
          '| Action | Shortcut |',
          '|---|---|',
          '| Quick switcher | <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>P</kbd> |',
          '| New note | <kbd>Alt</kbd> + <kbd>N</kbd> |',
          "| Today's daily note | <kbd>Alt</kbd> + <kbd>D</kbd> |",
          '| Search | <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> |',
          '',
          'See [[Markdown cheat sheet]] for syntax and [[Keyboard shortcuts]] for the full list. Ideas without a home go to [[Ideas to sort out]].',
          '',
          '#getting-started'
        )
      },
      {
        title: 'Markdown cheat sheet',
        folder: '',
        age: 1.2,
        body: L(
          '# Markdown cheat sheet',
          '',
          'Source on the left, result on the right. #getting-started',
          '',
          '## Text',
          '',
          '**Bold**, *italic*, ~~strikethrough~~, ==highlight==, `inline code`, <kbd>Ctrl</kbd>, H<sub>2</sub>O, x<sup>2</sup>.',
          '',
          '## Lists and tasks',
          '',
          '- Bullet list',
          '  - Nested item',
          '1. Numbered list',
          '2. Second item',
          '- [x] Done (click the checkbox in the preview and the source is updated)',
          '- [ ] To do',
          '',
          '## Quotes and callouts',
          '',
          '> A plain quote: knowledge grows through connections, not collections.',
          '',
          '> [!warning] Heads up',
          '> Callouts use the Obsidian syntax: `> [!note]`, `> [!tip]`, `> [!warning]`, `> [!danger]`.',
          '',
          '## Tables',
          '',
          '| Left | Center | Right |',
          '|:--|:-:|--:|',
          '| Apples | 3 | 12.5 |',
          '| Bananas | 10 | 8.0 |',
          '',
          '## Code',
          '',
          '```js',
          '// Code blocks have a language label, a copy button and basic highlighting',
          'function greet(name) {',
          // eslint-disable-next-line no-template-curly-in-string -- 示例笔记里的代码片段，就是模板字符串原文
          '  return `Hello, ${name}`;',
          '}',
          '```',
          '',
          '## Links',
          '',
          '- Note link: [[Safety patrol procedure]]',
          '- With display text: [[Safety patrol procedure|the procedure]]',
          '- To a heading: [[Patrol incident handling#Report]]',
          '- Missing notes are dashed; click to create one: [[A note not written yet]]',
          '- External link: [Example site](https://example.com)',
          '- A footnote[^1]',
          '',
          '## Embeds and images',
          '',
          'Embed one section of another note:',
          '',
          '![[First week checklist#Day 1]]',
          '',
          'Pasted images are stored as attachments:',
          '',
          '![Patrol route](attachment:' + ROUTE_ID + ')',
          '',
          '---',
          '',
          '[^1]: Footnotes appear at the end; click the number to jump back and forth.'
        )
      },
      {
        title: 'Keyboard shortcuts',
        folder: '',
        age: 3.5,
        body: L(
          '# Keyboard shortcuts',
          '',
          'On a Mac use ⌘ instead of Ctrl. Press <kbd>Ctrl</kbd> + <kbd>/</kbd> in the editor to see this list any time.',
          '',
          '| Action | Shortcut |',
          '|---|---|',
          '| Quick switcher | Ctrl + P |',
          '| Search | Ctrl + Shift + F |',
          '| New note | Alt + N |',
          "| Today's daily note | Alt + D |",
          '| Cycle edit / split / preview | Ctrl + E |',
          '| Focus mode | Ctrl + . |',
          '| Bold / italic | Ctrl + B / Ctrl + I |',
          '| Insert link | Ctrl + K |',
          '| Inline code | Ctrl + ` |',
          '| Save now | Ctrl + S |',
          '',
          'Back to [[Welcome to your knowledge base]].'
        )
      },
      {
        title: 'Knowledge management methods',
        folder: '',
        age: 6,
        body: L(
          '# Knowledge management methods',
          '',
          'A few methods that work well together:',
          '',
          '1. [[Zettelkasten]]: one idea per card, cards connected by links.',
          '2. [[Feynman technique]]: explain it in plain words; the gaps show what you have not understood.',
          '3. [[Spaced repetition]]: review on a forgetting-curve schedule.',
          '4. Daily notes: one note per day, sorted into topic notes at the weekend.',
          '',
          'A worked example: [[Reading notes - Example Book]].',
          '',
          '#methods'
        )
      },
      {
        title: 'Example Co. new hire guide',
        folder: 'Onboarding',
        starred: true,
        age: 2,
        body: L(
          '# Example Co. new hire guide',
          '',
          'Welcome to Example Co.! This note is the entry point to everything you need in your first weeks. #onboarding',
          '',
          '## First week',
          '',
          '- Work through the [[First week checklist]].',
          '- Meet the team: [[Team directory]].',
          '- Get your accounts: [[Office systems guide]].',
          '',
          '## Required procedures',
          '',
          '- [[Safety patrol procedure]] (everyone)',
          '- [[Fire equipment checklist]]',
          '- [[Patrol incident handling]]',
          '',
          '## Contacts',
          '',
          '| Topic | Contact | Phone | Email |',
          '|---|---|---|---|',
          '| Paperwork | Wang Wu | 138****0001 | hr@example.com |',
          '| Safety training | Li Si | 138****0002 | safety@example.com |',
          '',
          'Office: 5F, Example Plaza, No. 1 Example Road.'
        )
      },
      {
        title: 'First week checklist',
        folder: 'Onboarding',
        age: 2.1,
        body: L(
          '# First week checklist',
          '',
          '## Day 1',
          '',
          '- [x] Collect your badge and desk',
          '- [x] Activate your accounts, see [[Office systems guide]]',
          '- [ ] Meet your mentor Zhang San and read the [[Team directory]]',
          '',
          '## Day 2',
          '',
          '- [ ] Study the [[Safety patrol procedure]]',
          '- [ ] Shadow one day-shift patrol',
          '',
          '## Days 3 to 5',
          '',
          '- [ ] Learn the [[Fire equipment checklist]] and do one hands-on check',
          '- [ ] Join the [[Meeting notes - weekly sync]]',
          '- [ ] Write a short summary and link it from the [[Example Co. new hire guide]]',
          '',
          '#onboarding #todo'
        )
      },
      {
        title: 'Team directory',
        folder: 'Onboarding',
        age: 4,
        body: L(
          '# Team directory',
          '',
          '| Name | Role | Owns |',
          '|---|---|---|',
          '| Zhang San | Operations lead | Mentoring, [[Retrospective - Example Plaza parking upgrade]] |',
          '| Li Si | Safety lead | [[Safety patrol procedure]], [[Night patrol notes]] |',
          '| Wang Wu | HR | Onboarding, [[First week checklist]] |',
          '| Zhao Liu | Engineering lead | [[Fire equipment checklist]] |',
          '| Qian Qi | Customer service | Complaints and follow-ups |',
          '| Sun Ba | Finance | Expenses and budget |',
          '',
          '> Ask your mentor first, then the owner of the topic.',
          '',
          '#onboarding'
        )
      },
      {
        title: 'Office systems guide',
        folder: 'Onboarding',
        age: 5,
        body: L(
          '# Office systems guide',
          '',
          '1. HR creates your account; change the initial password at first sign-in.',
          '2. Leave, expenses and work orders are all submitted in the system.',
          '3. Patrol records are filled in on the phone; handle problems with [[Patrol incident handling]].',
          '',
          '> [!note] Account safety',
          '> Never share your account and never write your password on a sticky note.',
          '',
          'Related: [[First week checklist]]. #onboarding'
        )
      },
      {
        title: 'Safety patrol procedure',
        folder: 'Procedures',
        starred: true,
        age: 1,
        body: L(
          '# Safety patrol procedure',
          '',
          'Applies to all security and engineering staff at Example Plaza. #procedures/safety',
          '',
          '## Frequency',
          '',
          '| Area | Day shift | Night shift |',
          '|---|---|---|',
          '| Shops | every 2 h | every 3 h |',
          '| Parking | every 2 h | every 2 h |',
          '| Plant room | once per shift | once per shift |',
          '',
          '## Route',
          '',
          '![Patrol route](attachment:' + ROUTE_ID + ')',
          '',
          '## What to check',
          '',
          '1. Fire equipment: go through the [[Fire equipment checklist]].',
          '2. Exits: fire lanes and exits must be clear and unlocked.',
          '3. Equipment: no unusual noise, smell or leaks in the plant room.',
          '4. At night, also read the [[Night patrol notes]].',
          '',
          '## When something is wrong',
          '',
          'Follow [[Patrol incident handling]] and log it in the system.'
        )
      },
      {
        title: 'Fire equipment checklist',
        folder: 'Procedures',
        age: 7,
        body: L(
          '# Fire equipment checklist',
          '',
          '| Item | Check | Pass when |',
          '|---|---|---|',
          '| Extinguisher | Pressure gauge | Needle in the green |',
          '| Extinguisher | Expiry | In date, seal intact |',
          '| Hydrant cabinet | Contents | Hose and nozzle present |',
          '| Emergency light | Test button | Lights up normally |',
          '| Exit signs | Visibility | Clear and unobstructed |',
          '',
          '- [ ] Full inspection on the 1st of each month (Zhao Liu)',
          '- [ ] Report any issue the same day',
          '',
          'Back to the [[Safety patrol procedure]]. #procedures/fire'
        )
      },
      {
        title: 'Patrol incident handling',
        folder: 'Procedures',
        age: 3,
        body: L(
          '# Patrol incident handling',
          '',
          '## Assess',
          '',
          'Is anyone in danger? Yes → evacuate and call emergency services. No → report it.',
          '',
          '## Report',
          '',
          '1. Take photos as evidence (avoid customers’ faces).',
          '2. Open a work order with time, place and what you saw.',
          '3. Tell the shift lead; at night use the contact order in [[Night patrol notes]].',
          '',
          '> [!danger] Never',
          '> Never work on live electrical equipment or gas pipes yourself.',
          '',
          '## Review',
          '',
          'Review major incidents within a week using the [[Retrospective template]]; see [[Retrospective - Example Plaza parking upgrade]] for an example.',
          '',
          '#procedures/safety'
        )
      },
      {
        title: 'Night patrol notes',
        folder: 'Procedures',
        age: 8,
        body: L(
          '# Night patrol notes',
          '',
          '- Patrol in pairs with a torch and a radio.',
          '- Check in at every point; the route is in the [[Safety patrol procedure]].',
          '- Contact order: shift lead → safety lead Li Si → duty manager.',
          '- If something is wrong, follow [[Patrol incident handling]].',
          '',
          '#procedures/safety'
        )
      },
      {
        title: 'Reading notes - Example Book',
        folder: 'Reading',
        age: 5.5,
        body: L(
          '# Reading notes - Example Book',
          '',
          '> "The value of a note is not how much you wrote, but whether you can find it and use it later."',
          '',
          '## Key points',
          '',
          '1. Restate ideas in your own words, see [[Feynman technique]].',
          '2. One idea per note, see [[Zettelkasten]].',
          '3. Review regularly, see [[Spaced repetition]][^1].',
          '',
          '## My thoughts',
          '',
          '- Work procedures can be cards too: write each step of the [[Safety patrol procedure]] on its own.',
          '- After each chapter, write a short summary in the daily note.',
          '',
          '[^1]: The book suggests reviewing after 1, 3, 7, 14 and 30 days.',
          '',
          '#reading'
        )
      },
      {
        title: 'Feynman technique',
        folder: 'Reading',
        age: 9,
        body: L(
          '# Feynman technique',
          '',
          '1. Pick a concept.',
          '2. Explain it to someone who knows nothing about it.',
          '3. Where you get stuck, go back and relearn.',
          '4. Explain it again, more simply.',
          '',
          'Pairs well with [[Spaced repetition]]. Overview: [[Knowledge management methods]]. #methods'
        )
      },
      {
        title: 'Spaced repetition',
        folder: 'Reading',
        age: 10,
        body: L(
          '# Spaced repetition',
          '',
          '| Review | Interval |',
          '|---|---|',
          '| 1 | 1 day |',
          '| 2 | 3 days |',
          '| 3 | 7 days |',
          '| 4 | 14 days |',
          '',
          'Understand first, then memorise: see [[Feynman technique]]. #methods'
        )
      },
      {
        title: 'Zettelkasten',
        folder: 'Reading',
        age: 11,
        body: L(
          '# Zettelkasten',
          '',
          '- **Atomic**: one idea per card.',
          '- **Your own words**: avoid long quotes.',
          '- **Link it**: for every new card, ask which old cards it relates to.',
          '',
          'That is exactly what two-way links are for. Example: [[Reading notes - Example Book]]. Overview: [[Knowledge management methods]]. #methods'
        )
      },
      {
        title: 'Retrospective - Example Plaza parking upgrade',
        folder: 'Projects',
        age: 1.5,
        body: L(
          '# Retrospective - Example Plaza parking upgrade',
          '',
          'Owner: Zhang San · With: Li Si, Zhao Liu #projects/retro',
          '',
          '## Background',
          '',
          'Old lighting and peak-hour queues of more than 10 minutes caused most complaints.',
          '',
          '## Goals and results',
          '',
          '| Metric | Goal | Result |',
          '|---|---|---|',
          '| Peak queue | < 5 min | 4 min |',
          '| Lighting faults | 0 | 1 (fixed) |',
          '| Budget | on budget | 6% under |',
          '',
          '## What went well',
          '',
          '- Daily patrols during the works; issues closed the same day via [[Patrol incident handling]].',
          '- Weekly updates in the [[Meeting notes - weekly sync]].',
          '',
          '## What to improve',
          '',
          '- Temporary signs were hard to see; prepare them earlier next time.',
          '- Announce night works in advance, see [[Night patrol notes]].',
          '',
          'Written with the [[Retrospective template]].'
        )
      },
      {
        title: 'Meeting notes - weekly sync',
        folder: 'Projects',
        age: 2.5,
        body: L(
          '# Meeting notes - weekly sync',
          '',
          'Attendees: Zhang San, Li Si, Wang Wu, Zhao Liu #meetings',
          '',
          '## Topics',
          '',
          '1. Parking upgrade progress, see [[Retrospective - Example Plaza parking upgrade]].',
          '2. New hire plan, see [[First week checklist]].',
          '',
          '## Action items',
          '',
          '- [x] Li Si: update the route map in the [[Safety patrol procedure]]',
          '- [ ] Zhao Liu: run the monthly fire inspection',
          "- [ ] Wang Wu: prepare next week's onboarding pack"
        )
      },
      {
        title: 'Retrospective template',
        folder: 'Templates',
        age: 12,
        body: L(
          '# Retrospective template',
          '',
          '## Background',
          '',
          '## Goals and results',
          '',
          '| Metric | Goal | Result |',
          '|---|---|---|',
          '|  |  |  |',
          '',
          '## What went well',
          '',
          '## What to improve',
          '',
          '## Next steps',
          '',
          '- [ ] ',
          '',
          '#templates'
        )
      },
      {
        title: U.formatDate(d - DAY, 'YYYY-MM-DD'),
        folder: 'Daily',
        age: 1,
        body: L(
          '# ' + U.formatDate(d - DAY, 'YYYY-MM-DD'),
          '',
          '## Focus',
          '',
          '- [x] Tidy up the [[Retrospective - Example Plaza parking upgrade]]',
          '- [ ] Walk the new hire through the [[Safety patrol procedure]]',
          '',
          '## Log',
          '',
          'Tried the [[Feynman technique]] while explaining fire lanes to the new hire and noticed I was fuzzy on the rules; added them to the [[Fire equipment checklist]].',
          '',
          'Yesterday: [[' + U.formatDate(d - 2 * DAY, 'YYYY-MM-DD') + ']]',
          '',
          '#journal'
        )
      },
      {
        title: U.formatDate(d - 2 * DAY, 'YYYY-MM-DD'),
        folder: 'Daily',
        age: 2,
        body: L(
          '# ' + U.formatDate(d - 2 * DAY, 'YYYY-MM-DD'),
          '',
          '- Attended the [[Meeting notes - weekly sync]].',
          '- Finished chapter 3 of [[Reading notes - Example Book]].',
          '',
          '#journal'
        )
      },
      {
        title: 'Ideas to sort out',
        folder: '',
        age: 0.5,
        body: L(
          '# Ideas to sort out',
          '',
          '- The route map in the Safety patrol procedure could change with the seasons.',
          '- Use the Feynman technique in new hire training.',
          '- Start an [[Idea inbox]] for loose ideas.',
          '- Write a [[Yearly plan]] at the end of the year.',
          '',
          '> The **Unlinked mentions** panel on the right finds note titles above that are not linked yet, and links them in one click.',
          '',
          '#todo'
        )
      }
    ];
  }

  const DAILY_TEMPLATE = {
    'zh-CN': L(
      '{{weekday}} · 昨天：[[{{yesterday}}]]',
      '',
      '## 今日重点',
      '',
      '- [ ] ',
      '',
      '## 记录',
      '',
      '',
      '#日记'
    ),
    en: L('{{weekday}} · Yesterday: [[{{yesterday}}]]', '', '## Focus', '', '- [ ] ', '', '## Log', '', '', '#journal')
  };
  const DAILY_FOLDER = { 'zh-CN': '每日笔记', en: 'Daily' };

  /**
   * 生成示例知识库。
   * @param {'zh-CN'|'en'} lang
   * @param {number} [now]
   * @returns {{notes: object[], folders: string[], attachments: {id: string, name: string, type: string, text: string}[]}}
   */
  function build(lang, now) {
    const t = now || Date.now();
    const en = lang === 'en';
    const raw = en ? enNotes(t) : zhNotes(t);
    const notes = raw.map((n) => {
      const updated = Math.round(t - n.age * DAY);
      // 标题已经单独显示，正文开头重复的「# 标题」去掉
      const head = '# ' + n.title + '\n';
      const body = n.body.startsWith(head) ? n.body.slice(head.length).replace(/^\n+/, '') : n.body;
      return {
        title: n.title,
        folder: n.folder,
        body,
        created: updated - Math.round(DAY * (1 + n.age)),
        updated,
        pinned: !!n.pinned,
        starred: !!n.starred,
        deleted: 0,
        demo: true
      };
    });
    const folders = [...new Set(notes.map((n) => n.folder).filter(Boolean))];
    if (!folders.includes(en ? 'Templates' : '模板')) folders.push(en ? 'Templates' : '模板');
    return {
      notes,
      folders,
      attachments: [
        {
          id: ROUTE_ID,
          name: en ? 'patrol-route.svg' : '巡检路线示意图.svg',
          type: 'image/svg+xml',
          text: routeSvg(lang)
        }
      ]
    };
  }

  return { build, DAILY_TEMPLATE, DAILY_FOLDER, ROUTE_ID };
});
