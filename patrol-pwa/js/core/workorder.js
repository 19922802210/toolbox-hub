/**
 * 异常工单：字段校验、状态机、超期判定、筛选排序、编号。
 *
 * 状态：open 待处理 → processing 处理中 → review 待复查 → closed 已关闭。
 * 动作：
 *   start    待处理 → 处理中（接单 / 开始处理）
 *   submit   处理中 → 待复查（提交复查，可附处理后照片）
 *   close    待复查 → 已关闭（复查通过）
 *   reject   待复查 → 处理中（复查不通过，退回重做，必须写原因）
 *   sendBack 处理中 → 待处理（退回待处理，例如派错人，必须写原因）
 * 已关闭是终态。每次流转都追加一条事件，形成时间线。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else root.PatrolTickets = factory(root.PatrolUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const STATUSES = ['open', 'processing', 'review', 'closed'];
  const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
  const PRIORITY_RANK = { low: 1, medium: 2, high: 3, urgent: 4 };
  const HOUR = 60 * 60 * 1000;
  /** 默认处理期限（小时），可在设置里改 */
  const DEFAULT_SLA_HOURS = { urgent: 4, high: 24, medium: 72, low: 168 };

  const TRANSITIONS = {
    start: { from: ['open'], to: 'processing', noteRequired: false },
    submit: { from: ['processing'], to: 'review', noteRequired: false },
    close: { from: ['review'], to: 'closed', noteRequired: false },
    reject: { from: ['review'], to: 'processing', noteRequired: true },
    sendBack: { from: ['processing'], to: 'open', noteRequired: true }
  };

  const EDITABLE = ['title', 'description', 'location', 'areaId', 'pointId', 'priority', 'assignee', 'dueAt'];
  const LIMITS = { title: 80, description: 1000, location: 120, assignee: 40, note: 500, by: 40 };

  /** 当前状态下可用的动作（按界面上的展示顺序） */
  function availableActions(status) {
    return Object.keys(TRANSITIONS).filter((a) => TRANSITIONS[a].from.includes(status));
  }

  function canTransition(ticket, action) {
    const tr = TRANSITIONS[action];
    return !!(tr && ticket && tr.from.includes(ticket.status));
  }

  /**
   * 校验新建 / 编辑的字段。
   * @returns {{field:string, code:string, params?:object}[]}
   */
  function validateFields(f) {
    const errors = [];
    const title = U.cleanText(f.title);
    if (!title) errors.push({ field: 'title', code: 'ticket_title_required' });
    else if (title.length > LIMITS.title)
      errors.push({ field: 'title', code: 'too_long', params: { max: LIMITS.title } });
    if (!PRIORITIES.includes(f.priority)) errors.push({ field: 'priority', code: 'ticket_bad_priority' });
    if (f.dueAt != null && f.dueAt !== '' && !(Number.isFinite(Number(f.dueAt)) && Number(f.dueAt) > 0)) {
      errors.push({ field: 'dueAt', code: 'ticket_bad_due' });
    }
    if (U.cleanMultiline(f.description).length > LIMITS.description)
      errors.push({ field: 'description', code: 'too_long', params: { max: LIMITS.description } });
    return errors;
  }

  function cleanFields(f) {
    return {
      title: U.cleanText(f.title, LIMITS.title),
      description: U.cleanMultiline(f.description, LIMITS.description),
      location: U.cleanText(f.location, LIMITS.location),
      areaId: f.areaId || null,
      pointId: f.pointId || null,
      priority: f.priority,
      assignee: U.cleanText(f.assignee, LIMITS.assignee),
      dueAt: f.dueAt == null || f.dueAt === '' ? null : Number(f.dueAt)
    };
  }

  /** 按优先级给出默认期限 */
  function defaultDue(priority, createdAt, slaHours) {
    const table = Object.assign({}, DEFAULT_SLA_HOURS, slaHours || {});
    const h = Number(table[priority]);
    return Number.isFinite(h) && h > 0 ? createdAt + h * HOUR : null;
  }

  /**
   * 生成下一个工单号：WO-YYYYMMDD-NNN，NNN 是当天已有最大序号 + 1。
   * @param {string[]} existingNos 已有工单号
   * @param {string} day 日期键
   */
  function nextNo(existingNos, day) {
    const prefix = 'WO-' + day.replace(/-/g, '') + '-';
    let max = 0;
    for (const no of existingNos || []) {
      if (typeof no === 'string' && no.startsWith(prefix)) {
        const n = parseInt(no.slice(prefix.length), 10);
        if (n > max) max = n;
      }
    }
    return prefix + String(max + 1).padStart(3, '0');
  }

  /**
   * 新建工单记录。
   * @param {object} fields 标题、描述、位置、优先级、责任人、期限等
   * @param {{id:string, no:string, at:number, by:string, source?:object, photoIds?:string[], eventId?:string}} meta
   * @throws {Error} code = 'validation'，params.errors 为字段错误
   */
  function create(fields, meta) {
    const errors = validateFields(fields);
    if (errors.length) throw U.makeError('validation', { errors });
    const f = cleanFields(fields);
    const by = U.cleanText(meta.by, LIMITS.by);
    return Object.assign(f, {
      id: meta.id,
      no: meta.no,
      status: 'open',
      createdAt: meta.at,
      createdBy: by,
      updatedAt: meta.at,
      closedAt: null,
      source: meta.source || null,
      photoIds: (meta.photoIds || []).slice(),
      photosPurged: 0,
      events: [
        {
          id: meta.eventId || U.uid('ev'),
          at: meta.at,
          by,
          action: 'create',
          from: null,
          to: 'open',
          note: '',
          photoIds: []
        }
      ]
    });
  }

  /**
   * 状态流转，返回新对象（不修改入参）。
   * @param {object} ticket
   * @param {string} action start / submit / close / reject / sendBack
   * @param {{at:number, by:string, note?:string, photoIds?:string[], eventId?:string}} opts
   * @throws {Error} code：ticket_bad_action / ticket_bad_transition / ticket_note_required / ticket_by_required
   */
  function transition(ticket, action, opts) {
    const tr = TRANSITIONS[action];
    if (!tr) throw U.makeError('ticket_bad_action', { action: String(action) });
    if (!tr.from.includes(ticket.status)) {
      throw U.makeError('ticket_bad_transition', { from: ticket.status, action });
    }
    const note = U.cleanMultiline(opts.note, LIMITS.note);
    const by = U.cleanText(opts.by, LIMITS.by);
    if (!by) throw U.makeError('ticket_by_required');
    if (tr.noteRequired && !note) throw U.makeError('ticket_note_required');
    const event = {
      id: opts.eventId || U.uid('ev'),
      at: opts.at,
      by,
      action,
      from: ticket.status,
      to: tr.to,
      note,
      photoIds: (opts.photoIds || []).slice()
    };
    return Object.assign({}, ticket, {
      status: tr.to,
      updatedAt: opts.at,
      closedAt: tr.to === 'closed' ? opts.at : null,
      events: (ticket.events || []).concat([event])
    });
  }

  /**
   * 编辑字段（已关闭的工单不能编辑），变化的字段记进时间线。
   * @returns {object} 新对象；没有变化时返回原对象
   */
  function edit(ticket, patch, opts) {
    if (ticket.status === 'closed') throw U.makeError('ticket_closed');
    const merged = Object.assign({}, ticket, patch);
    const errors = validateFields(merged);
    if (errors.length) throw U.makeError('validation', { errors });
    const clean = cleanFields(merged);
    const changes = EDITABLE.filter((k) => (clean[k] == null ? '' : clean[k]) !== (ticket[k] == null ? '' : ticket[k]));
    if (!changes.length) return ticket;
    const by = U.cleanText(opts.by, LIMITS.by);
    if (!by) throw U.makeError('ticket_by_required');
    const event = {
      id: opts.eventId || U.uid('ev'),
      at: opts.at,
      by,
      action: 'edit',
      from: ticket.status,
      to: ticket.status,
      note: '',
      photoIds: [],
      changes
    };
    return Object.assign({}, ticket, clean, {
      updatedAt: opts.at,
      events: (ticket.events || []).concat([event])
    });
  }

  /** 追加照片 ID（新建后补充现场照片），返回新对象 */
  function addPhotos(ticket, photoIds, at) {
    return Object.assign({}, ticket, { photoIds: (ticket.photoIds || []).concat(photoIds), updatedAt: at });
  }

  /**
   * 是否超期：未关闭且已过期限；已关闭的看关闭时间是否晚于期限。没有期限的不算超期。
   */
  function isOverdue(ticket, now) {
    if (!ticket || ticket.dueAt == null) return false;
    if (ticket.status === 'closed') return ticket.closedAt != null && ticket.closedAt > ticket.dueAt;
    return now > ticket.dueAt;
  }

  /** 超期多久（毫秒）；未超期返回 0 */
  function overdueBy(ticket, now) {
    if (!isOverdue(ticket, now)) return 0;
    return (ticket.status === 'closed' ? ticket.closedAt : now) - ticket.dueAt;
  }

  /** 这张工单引用的全部照片 ID（现场照片 + 流转附带的照片），去重 */
  function allPhotoIds(ticket) {
    const ids = new Set(ticket.photoIds || []);
    for (const ev of ticket.events || []) for (const id of ev.photoIds || []) ids.add(id);
    return Array.from(ids);
  }

  function haystack(t) {
    return [t.no, t.title, t.description, t.location, t.assignee, t.createdBy].join(' ').toLowerCase();
  }

  /**
   * 筛选。
   * @param {object[]} tickets
   * @param {{status?:string, priority?:string, areaId?:string, overdue?:boolean, q?:string}} f
   * @param {number} now
   */
  function filter(tickets, f, now) {
    const q = String(f.q || '')
      .trim()
      .toLowerCase();
    const words = q ? q.split(/\s+/) : [];
    return (tickets || []).filter((t) => {
      if (f.status && f.status !== 'all') {
        if (f.status === 'active') {
          if (t.status === 'closed') return false;
        } else if (t.status !== f.status) return false;
      }
      if (f.priority && f.priority !== 'all' && t.priority !== f.priority) return false;
      if (f.areaId && f.areaId !== 'all' && t.areaId !== f.areaId) return false;
      if (f.overdue && !isOverdue(t, now)) return false;
      if (words.length) {
        const h = haystack(t);
        if (!words.every((w) => h.includes(w))) return false;
      }
      return true;
    });
  }

  const SORTS = ['created_desc', 'created_asc', 'due_asc', 'priority_desc', 'updated_desc'];

  /**
   * 排序，返回新数组。due_asc：没有期限的排最后；priority_desc：同优先级按期限。
   */
  function sort(tickets, by) {
    const arr = (tickets || []).slice();
    const due = (t) => (t.dueAt == null ? Infinity : t.dueAt);
    const cmp = {
      created_desc: (a, b) => b.createdAt - a.createdAt,
      created_asc: (a, b) => a.createdAt - b.createdAt,
      due_asc: (a, b) => due(a) - due(b) || b.createdAt - a.createdAt,
      priority_desc: (a, b) =>
        PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || due(a) - due(b) || b.createdAt - a.createdAt,
      updated_desc: (a, b) => b.updatedAt - a.updatedAt
    }[by || 'created_desc'];
    if (!cmp) throw U.makeError('ticket_bad_sort', { sort: String(by) });
    return arr.sort(cmp);
  }

  return {
    STATUSES,
    PRIORITIES,
    PRIORITY_RANK,
    DEFAULT_SLA_HOURS,
    TRANSITIONS,
    EDITABLE,
    LIMITS,
    SORTS,
    availableActions,
    canTransition,
    validateFields,
    defaultDue,
    nextNo,
    create,
    transition,
    edit,
    addPhotos,
    isOverdue,
    overdueBy,
    allPhotoIds,
    filter,
    sort
  };
});
