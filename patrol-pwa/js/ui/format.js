/**
 * 显示用的格式化：日期、时长、状态名、计划描述。跟随当前界面语言。
 */
(function (root) {
  'use strict';

  const U = root.PatrolUtil;
  const S = root.PatrolSchedule;
  const App = root.PatrolApp;

  const t = (k, p) => App.t(k, p);
  const locale = () => (App.lang === 'en' ? 'en-US' : 'zh-CN');

  const SLOT_BADGE = { pending: 'muted', active: 'info', done: 'ok', late: 'warn', missed: 'danger' };
  const TICKET_BADGE = { open: 'warn', processing: 'info', review: 'violet', closed: 'ok' };
  const PRIORITY_BADGE = { low: 'muted', medium: 'info', high: 'warn', urgent: 'danger' };

  const F = {
    /** 12月30日 周三 / Wed, Dec 30 */
    longDate(ts) {
      return new Intl.DateTimeFormat(locale(), { month: 'short', day: 'numeric', weekday: 'short' }).format(
        new Date(ts)
      );
    },
    dateTime: (ts) => U.formatDateTime(ts),
    clock: (ts) => U.formatClock(ts),
    duration: (ms) => U.formatDuration(ms, App.lang),
    percent: (r, d) => U.formatPercent(r, d == null ? 0 : d),
    bytes: (n) => U.formatBytes(n),
    /** 今天 / 昨天 / 明天 / MM-DD */
    relDay(key, todayKey) {
      const diff = U.diffDays(todayKey, key);
      if (diff === 0) return t('day.today');
      if (diff === -1) return t('day.yesterday');
      if (diff === 1) return t('day.tomorrow');
      return U.formatMonthDay(key);
    },
    /** 相对现在的日期时间：今天 09:12 / 12-28 09:12 */
    when(ts, now) {
      const k = U.dateKey(ts);
      const today = U.dateKey(now || Date.now());
      return F.relDay(k, today) + ' ' + U.formatClock(ts);
    },
    weekday: (n) => t('weekday.' + n),
    slotStatus: (s) => t('task.status.' + s),
    slotBadge: (s) => SLOT_BADGE[s] || 'muted',
    ticketStatus: (s) => t('ticket.status.' + s),
    ticketBadge: (s) => TICKET_BADGE[s] || 'muted',
    priority: (p) => t('ticket.priority.' + p),
    priorityBadge: (p) => PRIORITY_BADGE[p] || 'muted',
    method: (m) => t('run.method.' + m),
    /** 计划描述：每天 09:00、21:00 · 允许偏差 ±30 分钟 */
    plan(plan) {
      if (!plan) return t('route.noPlan');
      if (!plan.enabled) return t('route.disabled');
      const sep = t('common.listSep');
      const days =
        plan.type === 'daily'
          ? t('route.daily')
          : t('route.weeklyOn', { days: (plan.weekdays || []).map((d) => t('weekday.' + d)).join(sep) });
      return t('route.planText', { days, times: plan.times.join(sep), grace: plan.graceMinutes });
    },
    /** 路线当前生效的计划 */
    currentPlan: (route, now) => S.planAt(route, now || Date.now()),
    /** 班次时间窗：08:30–09:30 */
    windowText(slot) {
      return U.formatClock(slot.windowStart) + '–' + U.formatClock(slot.windowEnd - 60000);
    }
  };

  root.PatrolFmt = F;
})(typeof self !== 'undefined' ? self : this);
