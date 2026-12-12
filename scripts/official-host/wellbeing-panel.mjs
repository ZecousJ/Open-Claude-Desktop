import {
  Badge,
  Button,
  Card,
  Icon,
  SettingsRow,
  SettingsSection,
  Skeleton,
  StatusBanner,
  Switch,
  jsx,
  jsxs,
  useAccount,
  useCallback,
  useEffect,
  useIntl,
  useMemo,
  useState,
  useToasts,
} from "./claudex-official-exports.js";
import { Select } from "./claudex-official-usage-exports.js";

const chinese = {
  Wellbeing: "专注与健康",
  "Manage usage reminders, daily time alerts, and quiet hours to maintain healthy focus habits.":
    "管理使用时长提醒、每日限额提示与勿扰时段，保持健康的专注节奏。",
  "Today’s activity": "今日活跃时长",
  "Active time recorded today": "今日已记录的活跃使用时长",
  "Last 7 days": "最近 7 天",
  "Clear recorded time": "清除时长记录",
  "Recorded time cleared.": "已清除使用时长记录。",
  "Usage reminders": "使用时长提醒",
  "Enable wellbeing reminders": "启用专注与健康提醒",
  "Show gentle check-ins when you reach your daily limit or enter quiet hours.":
    "在达到每日时长阈值或进入勿扰时段时发出温和提醒。",
  "Daily time alert": "每日时长提醒",
  "Remind me after using Claudex for a set duration each day.":
    "每日使用 Claudex 达到指定时长后提醒我休息。",
  Off: "关闭",
  "30 minutes": "30 分钟",
  "1 hour": "1 小时",
  "2 hours": "2 小时",
  "3 hours": "3 小时",
  "4 hours": "4 小时",
  "6 hours": "6 小时",
  "Snooze reminders": "暂缓提醒",
  "Temporarily pause wellbeing reminders without changing your schedule.":
    "临时暂停提醒，不会修改你已设置的每日阈值或勿扰时段。",
  "Snoozed until {time}": "已暂缓至 {time}",
  "Resume reminders": "恢复提醒",
  "Snooze 1 hour": "暂缓 1 小时",
  "Rest of today": "今日不再提醒",
  "Quiet hours": "勿扰时段",
  "Set recurring windows when you prefer to step away from Claudex.":
    "设置每周重复的勿扰时间段，提醒你适时休息。",
  "No quiet hours configured.": "暂未配置勿扰时段。",
  "Add quiet hours": "添加勿扰时段",
  "Days": "重复日期",
  "Start": "开始时间",
  "End": "结束时间",
  Add: "添加",
  Remove: "移除",
  "Every day": "每天",
  Weekdays: "工作日",
  Weekends: "周末",
  "Select at least one day.": "请至少选择一天。",
  "Settings saved.": "设置已保存。",
  "Couldn’t save wellbeing settings.": "无法保存专注与健康设置。",
  "Couldn’t load wellbeing settings.": "无法加载专注与健康设置。",
  "Try again": "重试",
  "Monthly recaps": "月度回顾",
  Reflect: "回顾",
  "Review your monthly activity, top projects, and model usage across Claudex.":
    "查看你在 Claudex 中的月度活跃情况、常用项目与模型使用概览。",
  "Generate this month’s recap": "生成本月回顾",
  "Generating…": "生成中…",
  "No monthly recaps yet.": "暂无月度回顾。",
  "Generate a recap to summarize your conversations, projects, and active time for the month.":
    "点击生成按钮，汇总本月对话、常用项目与活跃使用时长。",
  Sessions: "会话数",
  Turns: "对话轮次",
  "Active days": "活跃天数",
  "Total time": "累计时长",
  "Top projects": "常用项目",
  "Top models": "常用模型",
  "Mode breakdown": "模式分布",
  Chat: "对话",
  Cowork: "协作",
  Code: "编程",
  Refresh: "更新",
  Delete: "删除",
  "Recap updated.": "月度回顾已更新。",
  "Recap deleted.": "月度回顾已删除。",
  "Couldn’t generate recap.": "无法生成月度回顾。",
  "Couldn’t delete recap.": "无法删除月度回顾。",
  "Couldn’t load recaps.": "无法加载月度回顾。",
  "Stored locally in this browser because reflection sync is unavailable on this host.":
    "当前环境未开启云端同步，专注与健康设置将保存在本地浏览器中。",
  "{hours}h {minutes}m": "{hours} 小时 {minutes} 分钟",
  "{minutes}m": "{minutes} 分钟",
  "< 1m": "少于 1 分钟",
  "0m": "0 分钟",
};

const dayNamesZh = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const dayNamesEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function useWellbeingLabels() {
  const intl = useIntl();
  const isZh = (intl?.locale ?? "").toLowerCase().startsWith("zh");
  const t = useCallback(
    (msg, params) => {
      const template = (isZh ? chinese[msg] : undefined) ?? msg;
      if (!params) return template;
      return template.replace(/\{(\w+)\}/g, (_, k) =>
        params[k] === undefined ? "" : String(params[k]),
      );
    },
    [isZh],
  );
  const formatDuration = useCallback(
    (ms) => {
      const n = Number(ms);
      if (!Number.isFinite(n) || n <= 0) return t("0m");
      if (n < 60_000) return t("< 1m");
      const totalMinutes = Math.round(n / 60_000);
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      if (hours <= 0) return t("{minutes}m", { minutes });
      return t("{hours}h {minutes}m", { hours, minutes });
    },
    [t],
  );
  const formatDays = useCallback(
    (days) => {
      const unique = [...new Set(days)].filter((d) => d >= 0 && d <= 6).sort();
      if (unique.length === 7) return t("Every day");
      if (unique.length === 5 && unique.join(",") === "1,2,3,4,5")
        return t("Weekdays");
      if (unique.length === 2 && unique.join(",") === "0,6")
        return t("Weekends");
      const names = isZh ? dayNamesZh : dayNamesEn;
      return unique.map((d) => names[d]).join(isZh ? "、" : ", ");
    },
    [isZh, t],
  );
  const formatTime = useCallback(
    (iso) => {
      try {
        return new Intl.DateTimeFormat(intl?.locale || "en-US", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(iso));
      } catch {
        return iso;
      }
    },
    [intl?.locale],
  );
  const formatMonth = useCallback(
    (month) => {
      const m = /^(\d{4})-(\d{2})$/.exec(month);
      if (!m) return month;
      if (isZh) return `${m[1]} 年 ${Number(m[2])} 月`;
      try {
        return new Intl.DateTimeFormat("en-US", {
          year: "numeric",
          month: "long",
        }).format(new Date(Number(m[1]), Number(m[2]) - 1, 1));
      } catch {
        return month;
      }
    },
    [isZh],
  );
  return {
    isZh,
    t,
    dayNames: isZh ? dayNamesZh : dayNamesEn,
    formatDuration,
    formatDays,
    formatTime,
    formatMonth,
  };
}

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function localStorageKey(orgUuid, suffix) {
  return `claudex:wellbeing:${orgUuid || "default"}:${suffix}`;
}

function readLocalSettings(orgUuid) {
  try {
    const raw = window.localStorage.getItem(localStorageKey(orgUuid, "settings"));
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    enabled: true,
    time_alert_daily_minutes: null,
    quiet_hours: [],
    snoozed_until: null,
    timezone: browserTimezone(),
  };
}

function writeLocalSettings(orgUuid, value) {
  try {
    window.localStorage.setItem(
      localStorageKey(orgUuid, "settings"),
      JSON.stringify(value),
    );
  } catch {}
}

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function useActiveOrgUuid() {
  const { account, activeOrganization } = useAccount();
  return (
    activeOrganization?.uuid ??
    account?.memberships?.[0]?.organization?.uuid ??
    window.__claudexOfficialAccountContext?.orgUuid ??
    null
  );
}

export function HostTimeLimitsPanel() {
  const orgUuid = useActiveOrgUuid();
  const { t, dayNames, formatDuration, formatDays, formatTime } =
    useWellbeingLabels();
  const toasts = useToasts();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [localFallback, setLocalFallback] = useState(false);
  const [settings, setSettings] = useState(null);
  const [timeSpent, setTimeSpent] = useState({ days: [], total_ms: 0 });
  const [newDays, setNewDays] = useState([1, 2, 3, 4, 5]);
  const [newStart, setNewStart] = useState("22:00");
  const [newEnd, setNewEnd] = useState("08:00");

  const tz = useMemo(() => browserTimezone(), []);

  const load = useCallback(async () => {
    if (!orgUuid) return;
    setLoading(true);
    setError(null);
    try {
      const [sRes, tRes] = await Promise.all([
        fetch(
          `/api/organizations/${encodeURIComponent(orgUuid)}/reflections/settings?timezone=${encodeURIComponent(tz)}`,
          { credentials: "include" },
        ),
        fetch(
          `/api/organizations/${encodeURIComponent(orgUuid)}/reflections/time_spent`,
          { credentials: "include" },
        ),
      ]);
      if (sRes.status === 404 || sRes.status === 405 || sRes.status === 501) {
        setLocalFallback(true);
        setSettings(readLocalSettings(orgUuid));
        setTimeSpent({ days: [], total_ms: 0 });
        return;
      }
      if (!sRes.ok) throw new Error(`HTTP ${sRes.status}`);
      const sData = await sRes.json();
      setLocalFallback(false);
      setSettings(sData);
      if (tRes.ok) {
        const tData = await tRes.json();
        setTimeSpent({
          days: Array.isArray(tData?.days) ? tData.days : [],
          total_ms: Number(tData?.total_ms) || 0,
        });
      }
    } catch {
      setError(t("Couldn’t load wellbeing settings."));
    } finally {
      setLoading(false);
    }
  }, [orgUuid, tz, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const patchSettings = useCallback(
    async (patch) => {
      if (!orgUuid || !settings) return;
      const optimistic = { ...settings, ...patch };
      setSettings(optimistic);
      if (localFallback) {
        writeLocalSettings(orgUuid, optimistic);
        toasts?.addSuccess?.(t("Settings saved."));
        return;
      }
      setSaving(true);
      try {
        const res = await fetch(
          `/api/organizations/${encodeURIComponent(orgUuid)}/reflections/settings?timezone=${encodeURIComponent(tz)}`,
          {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const saved = await res.json();
        setSettings(saved);
      } catch {
        setSettings(settings);
        toasts?.addError?.(t("Couldn’t save wellbeing settings."));
      } finally {
        setSaving(false);
      }
    },
    [orgUuid, settings, localFallback, tz, t, toasts],
  );

  const clearTime = useCallback(async () => {
    if (!orgUuid) return;
    if (localFallback) {
      setTimeSpent({ days: [], total_ms: 0 });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgUuid)}/reflections/time_spent`,
        { method: "DELETE", credentials: "include" },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setTimeSpent({ days: [], total_ms: 0 });
      toasts?.addSuccess?.(t("Recorded time cleared."));
    } catch {
      toasts?.addError?.(t("Couldn’t save wellbeing settings."));
    } finally {
      setSaving(false);
    }
  }, [orgUuid, localFallback, t, toasts]);

  const todayMs = useMemo(() => {
    if (typeof settings?.resolved?.total_ms === "number")
      return settings.resolved.total_ms;
    const today = todayStr();
    const entry = timeSpent.days.find((d) => d.date === today);
    return entry?.ms ?? 0;
  }, [settings, timeSpent]);

  const last7DaysMs = useMemo(() => {
    const cutoff = Date.now() - 7 * 86_400_000;
    return timeSpent.days.reduce((sum, d) => {
      const ts = Date.parse(`${d.date}T00:00:00`);
      return Number.isFinite(ts) && ts >= cutoff ? sum + (Number(d.ms) || 0) : sum;
    }, 0);
  }, [timeSpent]);

  const snoozedActive = useMemo(() => {
    if (!settings?.snoozed_until) return false;
    const ts = Date.parse(settings.snoozed_until);
    return Number.isFinite(ts) && ts > Date.now();
  }, [settings]);

  const limitItems = useMemo(
    () => [
      { value: "off", label: t("Off") },
      { value: "30", label: t("30 minutes") },
      { value: "60", label: t("1 hour") },
      { value: "120", label: t("2 hours") },
      { value: "180", label: t("3 hours") },
      { value: "240", label: t("4 hours") },
      { value: "360", label: t("6 hours") },
    ],
    [t],
  );

  const toggleNewDay = (day) => {
    setNewDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  };

  const addQuietWindow = () => {
    if (!newDays.length) {
      toasts?.addError?.(t("Select at least one day."));
      return;
    }
    const existing = Array.isArray(settings?.quiet_hours)
      ? settings.quiet_hours
      : [];
    void patchSettings({
      quiet_hours: [
        ...existing,
        { days: [...newDays].sort(), start: newStart, end: newEnd },
      ],
    });
  };

  const removeQuietWindow = (index) => {
    const existing = Array.isArray(settings?.quiet_hours)
      ? settings.quiet_hours
      : [];
    void patchSettings({
      quiet_hours: existing.filter((_, i) => i !== index),
    });
  };

  if (loading && !settings) {
    return jsx(SettingsSection, {
      id: "wellbeing-loading",
      title: t("Wellbeing"),
      description: t(
        "Manage usage reminders, daily time alerts, and quiet hours to maintain healthy focus habits.",
      ),
      children: jsxs("div", {
        className: "flex flex-col gap-3 py-2",
        children: [
          jsx(Skeleton, { className: "h-12 w-full rounded-lg" }),
          jsx(Skeleton, { className: "h-12 w-full rounded-lg" }),
          jsx(Skeleton, { className: "h-24 w-full rounded-lg" }),
        ],
      }),
    });
  }

  if (error) {
    return jsx(SettingsSection, {
      id: "wellbeing-error",
      title: t("Wellbeing"),
      children: jsx(StatusBanner, {
        kind: "error",
        action: jsx(Button, {
          variant: "secondary",
          size: "sm",
          onClick: () => void load(),
          children: t("Try again"),
        }),
        children: error,
      }),
    });
  }

  const limitValue =
    settings?.time_alert_daily_minutes === null ||
    settings?.time_alert_daily_minutes === undefined
      ? "off"
      : String(settings.time_alert_daily_minutes);

  const quietHours = Array.isArray(settings?.quiet_hours)
    ? settings.quiet_hours
    : [];

  return jsxs("div", {
    className: "flex flex-col gap-6",
    "data-testid": "claudex-wellbeing-panel",
    children: [
      localFallback &&
        jsx(StatusBanner, {
          kind: "status",
          children: t(
            "Stored locally in this browser because reflection sync is unavailable on this host.",
          ),
        }),
      jsx(SettingsSection, {
        id: "wellbeing-activity",
        title: t("Wellbeing"),
        description: t(
          "Manage usage reminders, daily time alerts, and quiet hours to maintain healthy focus habits.",
        ),
        children: jsxs("div", {
          className: "flex flex-col gap-4",
          children: [
            jsxs("div", {
              className: "grid grid-cols-1 gap-3 sm:grid-cols-2",
              children: [
                jsx(Card, {
                  title: t("Today’s activity"),
                  description: t("Active time recorded today"),
                  children: jsx("div", {
                    className: "text-heading-semibold text-primary tabular-nums pt-1",
                    children: formatDuration(todayMs),
                  }),
                }),
                jsx(Card, {
                  title: t("Last 7 days"),
                  description: t("Total time"),
                  children: jsxs("div", {
                    className: "flex items-center justify-between gap-2 pt-1",
                    children: [
                      jsx("span", {
                        className: "text-heading-semibold text-primary tabular-nums",
                        children: formatDuration(last7DaysMs),
                      }),
                      timeSpent.total_ms > 0 &&
                        jsx(Button, {
                          variant: "secondary",
                          size: "sm",
                          disabled: saving,
                          onClick: () => void clearTime(),
                          children: t("Clear recorded time"),
                        }),
                    ],
                  }),
                }),
              ],
            }),
            jsx(SettingsRow, {
              label: t("Enable wellbeing reminders"),
              description: t(
                "Show gentle check-ins when you reach your daily limit or enter quiet hours.",
              ),
              control: jsx(Switch, {
                "aria-label": t("Enable wellbeing reminders"),
                checked: Boolean(settings?.enabled),
                disabled: saving,
                onCheckedChange: (enabled) => void patchSettings({ enabled }),
              }),
            }),
            jsx(SettingsRow, {
              label: t("Daily time alert"),
              description: t(
                "Remind me after using Claudex for a set duration each day.",
              ),
              control: jsx("div", {
                className: "min-w-40",
                children: jsx(Select, {
                  value: limitValue,
                  disabled: saving || !settings?.enabled,
                  items: limitItems,
                  onChange: (value) =>
                    void patchSettings({
                      time_alert_daily_minutes:
                        !value || value === "off" ? null : Number(value),
                    }),
                }),
              }),
            }),
            jsx(SettingsRow, {
              label: t("Snooze reminders"),
              description: snoozedActive
                ? t("Snoozed until {time}", {
                    time: formatTime(settings.snoozed_until),
                  })
                : t(
                    "Temporarily pause wellbeing reminders without changing your schedule.",
                  ),
              control: jsxs("div", {
                className: "flex flex-wrap items-center gap-2",
                children: snoozedActive
                  ? [
                      jsx(Button, {
                        variant: "secondary",
                        size: "sm",
                        disabled: saving,
                        onClick: () => void patchSettings({ snoozed_until: null }),
                        children: t("Resume reminders"),
                      }),
                    ]
                  : [
                      jsx(Button, {
                        variant: "secondary",
                        size: "sm",
                        disabled: saving || !settings?.enabled,
                        onClick: () =>
                          void patchSettings({
                            snoozed_until: new Date(
                              Date.now() + 60 * 60_000,
                            ).toISOString(),
                          }),
                        children: t("Snooze 1 hour"),
                      }),
                      jsx(Button, {
                        variant: "secondary",
                        size: "sm",
                        disabled: saving || !settings?.enabled,
                        onClick: () => {
                          const endOfDay = new Date();
                          endOfDay.setHours(23, 59, 59, 999);
                          void patchSettings({
                            snoozed_until: endOfDay.toISOString(),
                          });
                        },
                        children: t("Rest of today"),
                      }),
                    ],
              }),
            }),
          ],
        }),
      }),
      jsx(SettingsSection, {
        id: "wellbeing-quiet-hours",
        title: t("Quiet hours"),
        description: t(
          "Set recurring windows when you prefer to step away from Claudex.",
        ),
        children: jsxs("div", {
          className: "flex flex-col gap-3",
          children: [
            quietHours.length === 0
              ? jsx("p", {
                  className: "text-sm text-secondary",
                  children: t("No quiet hours configured."),
                })
              : jsx("ul", {
                  className: "flex flex-col gap-2",
                  children: quietHours.map((win, idx) =>
                    jsx(
                      "li",
                      {
                        className:
                          "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-300 px-3 py-2",
                        children: [
                          jsxs("div", {
                            className: "flex flex-wrap items-center gap-2",
                            children: [
                              jsx(Badge, {
                                variant: "neutral",
                                children: formatDays(win.days || []),
                              }),
                              jsx("span", {
                                className: "text-sm font-medium text-primary tabular-nums",
                                children: `${win.start} – ${win.end}`,
                              }),
                            ],
                          }),
                          jsx(Button, {
                            variant: "ghost",
                            size: "sm",
                            disabled: saving,
                            onClick: () => removeQuietWindow(idx),
                            children: t("Remove"),
                          }),
                        ],
                      },
                      `${idx}-${win.start}-${win.end}`,
                    ),
                  ),
                }),
            jsxs("div", {
              className:
                "flex flex-col gap-3 rounded-lg border border-border-300 p-3",
              children: [
                jsx("div", {
                  className: "text-sm font-medium text-primary",
                  children: t("Add quiet hours"),
                }),
                jsxs("div", {
                  className: "flex flex-wrap items-center gap-1.5",
                  children: dayNames.map((label, dayIdx) => {
                    const active = newDays.includes(dayIdx);
                    return jsx(
                      Button,
                      {
                        variant: active ? "primary" : "secondary",
                        size: "sm",
                        disabled: saving,
                        onClick: () => toggleNewDay(dayIdx),
                        children: label,
                      },
                      dayIdx,
                    );
                  }),
                }),
                jsxs("div", {
                  className: "flex flex-wrap items-center gap-3",
                  children: [
                    jsxs("label", {
                      className: "flex items-center gap-2 text-sm text-secondary",
                      children: [
                        t("Start"),
                        jsx("input", {
                          type: "time",
                          value: newStart,
                          disabled: saving,
                          onChange: (e) => setNewStart(e.target.value),
                          className:
                            "rounded-md border border-border-300 bg-bg-000 px-2 py-1 text-sm text-primary",
                        }),
                      ],
                    }),
                    jsxs("label", {
                      className: "flex items-center gap-2 text-sm text-secondary",
                      children: [
                        t("End"),
                        jsx("input", {
                          type: "time",
                          value: newEnd,
                          disabled: saving,
                          onChange: (e) => setNewEnd(e.target.value),
                          className:
                            "rounded-md border border-border-300 bg-bg-000 px-2 py-1 text-sm text-primary",
                        }),
                      ],
                    }),
                    jsx(Button, {
                      variant: "primary",
                      size: "sm",
                      disabled: saving || newDays.length === 0,
                      onClick: addQuietWindow,
                      children: t("Add"),
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      }),
    ],
  });
}

export function HostReflectPanel() {
  const orgUuid = useActiveOrgUuid();
  const { t, formatDuration, formatMonth } = useWellbeingLabels();
  const toasts = useToasts();
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [busyMonth, setBusyMonth] = useState(null);
  const [error, setError] = useState(null);
  const [recaps, setRecaps] = useState([]);
  const tz = useMemo(() => browserTimezone(), []);

  const load = useCallback(async () => {
    if (!orgUuid) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgUuid)}/reflections/recaps?timezone=${encodeURIComponent(tz)}`,
        { credentials: "include" },
      );
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        setRecaps([]);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setRecaps(Array.isArray(data?.recaps) ? data.recaps : []);
    } catch {
      setError(t("Couldn’t load recaps."));
    } finally {
      setLoading(false);
    }
  }, [orgUuid, tz, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const generateMonth = useCallback(
    async (month) => {
      if (!orgUuid) return;
      if (month) setBusyMonth(month);
      else setGenerating(true);
      try {
        const res = await fetch(
          `/api/organizations/${encodeURIComponent(orgUuid)}/reflections/recaps/generate`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              month ? { month, timezone: tz } : { timezone: tz },
            ),
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const recap = await res.json();
        setRecaps((prev) => {
          const rest = prev.filter((item) => item.month !== recap.month);
          return [recap, ...rest].sort((a, b) => b.month.localeCompare(a.month));
        });
        toasts?.addSuccess?.(t("Recap updated."));
      } catch {
        toasts?.addError?.(t("Couldn’t generate recap."));
      } finally {
        setGenerating(false);
        setBusyMonth(null);
      }
    },
    [orgUuid, tz, t, toasts],
  );

  const deleteMonth = useCallback(
    async (month) => {
      if (!orgUuid) return;
      setBusyMonth(month);
      try {
        const res = await fetch(
          `/api/organizations/${encodeURIComponent(orgUuid)}/reflections/recaps/${encodeURIComponent(month)}`,
          { method: "DELETE", credentials: "include" },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setRecaps((prev) => prev.filter((item) => item.month !== month));
        toasts?.addSuccess?.(t("Recap deleted."));
      } catch {
        toasts?.addError?.(t("Couldn’t delete recap."));
      } finally {
        setBusyMonth(null);
      }
    },
    [orgUuid, t, toasts],
  );

  if (loading) {
    return jsx(SettingsSection, {
      id: "reflect-loading",
      title: t("Reflect"),
      description: t(
        "Review your monthly activity, top projects, and model usage across Claudex.",
      ),
      children: jsxs("div", {
        className: "flex flex-col gap-3 py-2",
        children: [
          jsx(Skeleton, { className: "h-24 w-full rounded-lg" }),
          jsx(Skeleton, { className: "h-24 w-full rounded-lg" }),
        ],
      }),
    });
  }

  return jsx(SettingsSection, {
    id: "reflect-recaps",
    title: t("Reflect"),
    description: t(
      "Review your monthly activity, top projects, and model usage across Claudex.",
    ),
    "data-testid": "claudex-reflect-panel",
    children: jsxs("div", {
      className: "flex flex-col gap-4",
      children: [
        error &&
          jsx(StatusBanner, {
            kind: "error",
            action: jsx(Button, {
              variant: "secondary",
              size: "sm",
              onClick: () => void load(),
              children: t("Try again"),
            }),
            children: error,
          }),
        jsx("div", {
          className: "flex items-center justify-end",
          children: jsx(Button, {
            variant: "primary",
            size: "sm",
            busy: generating,
            disabled: generating,
            onClick: () => void generateMonth(undefined),
            children: generating
              ? t("Generating…")
              : t("Generate this month’s recap"),
          }),
        }),
        recaps.length === 0
          ? jsx(Card, {
              title: t("No monthly recaps yet."),
              description: t(
                "Generate a recap to summarize your conversations, projects, and active time for the month.",
              ),
            })
          : jsx("div", {
              className: "flex flex-col gap-3",
              children: recaps.map((recap) => {
                const isBusy = busyMonth === recap.month;
                const modes = recap.by_mode ?? {};
                return jsx(
                  Card,
                  {
                    title: formatMonth(recap.month),
                    footer: jsxs("div", {
                      className: "flex items-center gap-2",
                      children: [
                        jsx(Button, {
                          variant: "secondary",
                          size: "sm",
                          disabled: isBusy,
                          onClick: () => void generateMonth(recap.month),
                          children: t("Refresh"),
                        }),
                        jsx(Button, {
                          variant: "ghost",
                          size: "sm",
                          disabled: isBusy,
                          onClick: () => void deleteMonth(recap.month),
                          children: t("Delete"),
                        }),
                      ],
                    }),
                    children: jsxs("div", {
                      className: "flex flex-col gap-3 pt-1",
                      children: [
                        jsxs("div", {
                          className: "grid grid-cols-2 gap-3 sm:grid-cols-4",
                          children: [
                            jsxs("div", {
                              children: [
                                jsx("div", {
                                  className: "text-xs text-secondary",
                                  children: t("Sessions"),
                                }),
                                jsx("div", {
                                  className:
                                    "text-body-medium font-semibold text-primary tabular-nums",
                                  children: String(recap.session_count ?? 0),
                                }),
                              ],
                            }),
                            jsxs("div", {
                              children: [
                                jsx("div", {
                                  className: "text-xs text-secondary",
                                  children: t("Turns"),
                                }),
                                jsx("div", {
                                  className:
                                    "text-body-medium font-semibold text-primary tabular-nums",
                                  children: String(recap.turn_count ?? 0),
                                }),
                              ],
                            }),
                            jsxs("div", {
                              children: [
                                jsx("div", {
                                  className: "text-xs text-secondary",
                                  children: t("Active days"),
                                }),
                                jsx("div", {
                                  className:
                                    "text-body-medium font-semibold text-primary tabular-nums",
                                  children: String(recap.active_days ?? 0),
                                }),
                              ],
                            }),
                            jsxs("div", {
                              children: [
                                jsx("div", {
                                  className: "text-xs text-secondary",
                                  children: t("Total time"),
                                }),
                                jsx("div", {
                                  className:
                                    "text-body-medium font-semibold text-primary tabular-nums",
                                  children: formatDuration(
                                    recap.total_time_ms ?? 0,
                                  ),
                                }),
                              ],
                            }),
                          ],
                        }),
                        jsxs("div", {
                          className: "flex flex-wrap items-center gap-2",
                          children: [
                            jsx(Badge, {
                              variant: "neutral",
                              children: `${t("Chat")}: ${modes.chat?.session_count ?? 0}`,
                            }),
                            jsx(Badge, {
                              variant: "neutral",
                              children: `${t("Cowork")}: ${modes.cowork?.session_count ?? 0}`,
                            }),
                            jsx(Badge, {
                              variant: "neutral",
                              children: `${t("Code")}: ${modes.code?.session_count ?? 0}`,
                            }),
                          ],
                        }),
                        Array.isArray(recap.top_projects) &&
                          recap.top_projects.length > 0 &&
                          jsxs("div", {
                            className: "text-xs text-secondary",
                            children: [
                              `${t("Top projects")}: `,
                              recap.top_projects
                                .slice(0, 3)
                                .map((p) => `${p.name} (${p.session_count})`)
                                .join(" · "),
                            ],
                          }),
                        Array.isArray(recap.top_models) &&
                          recap.top_models.length > 0 &&
                          jsxs("div", {
                            className: "text-xs text-secondary",
                            children: [
                              `${t("Top models")}: `,
                              recap.top_models
                                .slice(0, 3)
                                .map((m) => `${m.model} (${m.turn_count})`)
                                .join(" · "),
                            ],
                          }),
                      ],
                    }),
                  },
                  recap.month,
                );
              }),
            }),
      ],
    }),
  });
}
