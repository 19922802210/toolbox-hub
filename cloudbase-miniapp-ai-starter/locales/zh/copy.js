// 中文文案：文案工坊（列表页、填写页、12 个模板的名称、字段、选项和发给模型的提示词）
// 提示词里的 {key} 会被替换成表单字段的值
module.exports = {
  copy: {
    navTitle: '文案工坊',
    searchPlaceholder: '搜索模板，如：周报、请假',
    emptyTitle: '没有找到模板',
    emptyDesc: '换个关键词，或清除条件再看看',
    clearFilter: '清除条件',
    all: '全部',
    categories: {
      office: '办公',
      marketing: '营销',
      language: '语言'
    },
    systemPrompt:
      '你是一位资深的中文文案写手。严格按用户给出的信息写作，信息里没有的人名、数字、日期不要编造；缺少的信息用「待补充」标出。直接输出成稿，不要客套开场白。',
    fillFirst: '请先填写：{names}',
    nameSep: '、',
    fieldTooLong: '「{label}」最多 {n} 字',
    favTitle: '{name}：{text}'
  },
  editor: {
    navTitle: '填写模板',
    openFailedTitle: '打不开这个模板',
    notFound: '没有找到这个模板，请返回列表重新选择',
    back: '返回',
    resetForm: '清空表单',
    draftHint: '。填写的内容会自动保存为草稿。',
    stop: '停止生成',
    generate: '生成文案',
    regenerate: '重新生成',
    resultTitle: '生成结果',
    editHint: '可以直接在上面修改文字，再复制或收藏。',
    errTail: '，可点上面的「重新生成」重试',
    copy: '复制',
    fav: '收藏',
    faved: '已收藏',
    resetTitle: '清空表单',
    resetBody: '已填写的内容会被清空。生成结果不受影响。',
    resetBtn: '清空',
    modelReplaced: '所选模型已下线，已换成{model}',
    stoppedNote: '已停止，下面是已生成的部分',
    degradedNote: '当前环境不支持流式，已整段返回',
    interrupted: '生成中断：{msg}（{code}），已保留已生成的内容',
    genFailed: '生成失败，请重试',
    nothingToCopy: '还没有可复制的内容',
    favRemoved: '已取消收藏',
    favDone: '已收藏',
    favFailed: '收藏失败'
  },
  tpl: {
    none: '无',
    weekly: {
      name: '工作周报',
      desc: '把本周做的事整理成条理清楚的周报',
      f: {
        name: {
          label: '姓名',
          ph: '例如：张三'
        },
        dept: {
          label: '部门 / 岗位',
          ph: '例如：示例公司 行政部'
        },
        done: {
          label: '本周完成',
          ph: '例如：整理了 3 月考勤表；对接了供应商李四'
        },
        plan: {
          label: '下周计划',
          ph: '例如：完成设备盘点；组织一次安全培训'
        },
        issue: {
          label: '问题与需要协调',
          ph: '例如：仓库钥匙需要补配一把'
        },
        style: {
          label: '风格'
        }
      },
      opts: {
        style: ['简洁', '详细']
      },
      prompt:
        '请帮我写一份工作周报，风格{style}。\n姓名：{name}\n部门/岗位：{dept}\n本周完成：{done}\n下周计划：{plan}\n问题与需要协调：{issue}\n要求：分「本周完成、下周计划、问题与协调」三部分，用条目列出，不编造我没提供的事项。'
    },
    notice: {
      name: '通知公告',
      desc: '起草正式、清楚的内部通知',
      f: {
        title: {
          label: '通知主题',
          ph: '例如：关于清明节放假安排的通知'
        },
        audience: {
          label: '通知对象',
          ph: '例如：示例公司全体员工'
        },
        content: {
          label: '要点内容',
          ph: '例如：4 月 4 日至 6 日放假，4 月 7 日正常上班'
        },
        time: {
          label: '时间 / 截止时间',
          ph: '例如：4 月 3 日 18:00 前'
        },
        issuer: {
          label: '发布部门',
          ph: '例如：示例公司行政部'
        }
      },
      opts: {},
      prompt:
        '请起草一份正式的通知公告。\n主题：{title}\n对象：{audience}\n要点：{content}\n时间要求：{time}\n发布部门：{issuer}\n要求：标题、正文、落款齐全，语气正式简洁，不添加我没提供的具体数字和日期。'
    },
    email: {
      name: '邮件草稿',
      desc: '按场景起草得体的工作邮件',
      f: {
        to: {
          label: '收件人',
          ph: '例如：李四（示例公司市场部）'
        },
        subject: {
          label: '邮件主题',
          ph: '例如：关于下周产品评审的时间确认'
        },
        points: {
          label: '想表达的要点',
          ph: '例如：确认周三下午两点评审；请提前阅读附件；如有冲突请周一前回复'
        },
        tone: {
          label: '语气'
        }
      },
      opts: {
        tone: ['正式', '友好', '简洁']
      },
      prompt:
        '请起草一封工作邮件。\n收件人：{to}\n主题：{subject}\n要点：{points}\n语气：{tone}\n要求：包含称呼、正文、结尾和落款，不添加我没提供的具体数字和日期。'
    },
    event: {
      name: '活动策划',
      desc: '生成活动方案的框架与流程',
      f: {
        name: {
          label: '活动名称',
          ph: '例如：示例公司春季客户答谢会'
        },
        goal: {
          label: '活动目标',
          ph: '例如：维护老客户，收集产品反馈'
        },
        people: {
          label: '参与人数与对象',
          ph: '例如：约 50 人，老客户为主，张三负责接待'
        },
        extra: {
          label: '预算、时间或其他限制',
          ph: '例如：预算一万元以内，周六下午'
        }
      },
      opts: {},
      prompt:
        '请写一份活动策划方案。\n活动名称：{name}\n目标：{goal}\n参与人群：{people}\n限制条件：{extra}\n要求：包含目标、流程安排、分工、物料清单、预算建议和风险预案；未提供的信息标注为「待确认」，不编造具体数字。'
    },
    minutes: {
      name: '会议纪要',
      desc: '把零散记录整理成纪要和待办',
      f: {
        topic: {
          label: '会议主题',
          ph: '例如：三月份运营例会'
        },
        time: {
          label: '时间 / 地点',
          ph: '例如：3 月 5 日 10:00，示例公司会议室'
        },
        people: {
          label: '参会人',
          ph: '例如：张三、李四'
        },
        notes: {
          label: '会议记录（可以很乱）',
          ph: '例如：张三说库存偏高；李四提出下月促销；决定周五前出方案'
        }
      },
      opts: {},
      prompt:
        '请把下面的会议记录整理成会议纪要。\n主题：{topic}\n时间/地点：{time}\n参会人：{people}\n记录：{notes}\n要求：分「会议概况、讨论要点、决议、待办事项（负责人和期限）」，记录里没提到的负责人或期限写「待定」，不要编造。'
    },
    leave: {
      name: '请假条',
      desc: '生成得体的请假条',
      f: {
        name: {
          label: '姓名',
          ph: '例如：张三'
        },
        kind: {
          label: '假别'
        },
        range: {
          label: '请假时间',
          ph: '例如：3 月 10 日至 3 月 11 日，共 2 天'
        },
        reason: {
          label: '请假原因',
          ph: '例如：家中有事需要处理'
        },
        to: {
          label: '收件人',
          ph: '例如：示例公司人事部 李四'
        }
      },
      opts: {
        kind: ['事假', '病假', '年假', '调休']
      },
      prompt:
        '请写一份请假条。\n姓名：{name}\n假别：{kind}\n时间：{range}\n原因：{reason}\n收件人：{to}\n要求：格式规范，语气礼貌，包含工作交接的一句话安排；不要写我没提供的细节。',
      fb: {
        to: '部门负责人'
      }
    },
    summary: {
      name: '工作总结',
      desc: '阶段性工作总结，有成绩也有反思',
      f: {
        period: {
          label: '总结周期',
          ph: '例如：2026 年第一季度'
        },
        role: {
          label: '岗位',
          ph: '例如：示例公司 采购专员'
        },
        result: {
          label: '主要成果',
          ph: '例如：完成 12 家供应商评估；采购成本下降 3%'
        },
        lack: {
          label: '不足与反思',
          ph: '例如：合同归档不及时'
        },
        plan: {
          label: '后续打算',
          ph: '例如：建立供应商档案；优化下单流程'
        }
      },
      opts: {},
      prompt:
        '请帮我写一份工作总结。\n周期：{period}\n岗位：{role}\n主要成果：{result}\n不足与反思：{lack}\n后续打算：{plan}\n要求：分「工作回顾、主要成果、不足与反思、下一步计划」，语言务实，数字只用我给的。'
    },
    moments: {
      name: '朋友圈文案',
      desc: '为活动、新品、日常配一段文案',
      f: {
        topic: {
          label: '内容主题',
          ph: '例如：示例公司周年庆，全场 8 折'
        },
        tone: {
          label: '语气'
        },
        size: {
          label: '长度'
        },
        words: {
          label: '想带上的关键词',
          ph: '例如：感谢有你、限时三天'
        }
      },
      opts: {
        tone: ['轻松', '文艺', '商务', '幽默'],
        size: ['短（50 字内）', '中（100 字左右）', '长（200 字左右）']
      },
      prompt:
        '请写 3 条不同的朋友圈文案。\n主题：{topic}\n语气：{tone}\n长度：{size}\n关键词：{words}\n要求：每条风格有区别，可适当加表情，不夸大宣传，不使用「最」「第一」等绝对化用语。'
    },
    ptitle: {
      name: '商品标题',
      desc: '按平台习惯生成多个商品标题',
      f: {
        product: {
          label: '商品名称',
          ph: '例如：示例公司 保温杯 500ml'
        },
        feature: {
          label: '卖点',
          ph: '例如：316 不锈钢；保温 12 小时；防漏'
        },
        platform: {
          label: '平台'
        },
        crowd: {
          label: '目标人群',
          ph: '例如：上班族、学生'
        }
      },
      opts: {
        platform: ['淘宝', '拼多多', '京东', '小红书', '抖音']
      },
      prompt:
        '请为商品写 8 个标题。\n商品：{product}\n卖点：{feature}\n平台：{platform}\n目标人群：{crowd}\n要求：符合该平台的标题风格和长度习惯，突出卖点，不使用违禁词和绝对化用语，卖点只用我提供的。'
    },
    video: {
      name: '短视频脚本',
      desc: '分镜头的短视频脚本',
      f: {
        topic: {
          label: '视频主题',
          ph: '例如：示例公司新店开业探店'
        },
        time: {
          label: '时长'
        },
        point: {
          label: '想突出的内容',
          ph: '例如：环境干净；店长张三亲自迎宾；开业优惠'
        },
        audience: {
          label: '目标观众',
          ph: '例如：附近的上班族'
        }
      },
      opts: {
        time: ['15 秒', '30 秒', '60 秒']
      },
      prompt:
        '请写一个短视频脚本。\n主题：{topic}\n时长：{time}\n想突出：{point}\n观众：{audience}\n要求：用表格列出「镜头序号、画面、台词/旁白、时长」，开头 3 秒要有吸引点，结尾有行动号召。'
    },
    translate: {
      name: '中英翻译',
      desc: '中英互译，保留语气',
      f: {
        text: {
          label: '要翻译的内容',
          ph: '例如：感谢您的来信，李四会在两个工作日内回复您。'
        },
        dir: {
          label: '方向'
        },
        scene: {
          label: '使用场景',
          ph: '例如：商务邮件'
        }
      },
      opts: {
        dir: ['自动识别', '中译英', '英译中']
      },
      prompt:
        '请翻译下面的内容，方向：{dir}（自动识别时，中文译成英文，其他语言译成中文）。\n使用场景：{scene}\n内容：\n{text}\n要求：保持原文语气和格式，只输出译文；有歧义的词在末尾用一行括号说明。'
    },
    polish: {
      name: '文章润色',
      desc: '让文字更通顺、更正式或更简洁',
      f: {
        text: {
          label: '原文',
          ph: '例如：我们公司最近搞了个活动，大家都来参加吧，有好多奖品。'
        },
        goal: {
          label: '润色方向'
        },
        keep: {
          label: '需要保留的内容',
          ph: '例如：活动名称《示例公司开放日》'
        }
      },
      opts: {
        goal: ['更通顺', '更正式', '更简洁', '更生动']
      },
      prompt:
        '请润色下面的文字，方向：{goal}。\n需要保留：{keep}\n原文：\n{text}\n要求：保持原意，不添加原文没有的事实；先给润色后的全文，再用 2 到 3 条说明主要改了什么。'
    }
  }
};
