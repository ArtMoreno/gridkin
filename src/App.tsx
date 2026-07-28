import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  HeartPulse,
  Import,
  Link2,
  ListChecks,
  Minus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Star,
  Unplug,
  Trash2,
  X,
} from "lucide-react";
import { disable, enable } from "@tauri-apps/plugin-autostart";
import "./App.css";
import type {
  ActivityEntry,
  ActivityIntensity,
  ActivityType,
} from "./types/activity";
import {
  ACTIVITY_TYPE_LABELS,
  INTENSITY_LABELS,
} from "./types/activity";
import type { GithubDay, GithubSyncStatus } from "./types/github";
import {
  TRACKER_COLOR_KEYS,
  type TrackerColorKey,
  type TrackerDefinition,
  type TrackerEntry,
  type TrackerEntryDraft,
  type TrackerGoalRule,
  type TrackerInputType,
} from "./types/tracker";
import type {
  ProviderConnection,
  ProviderKey,
  ProviderRecord,
} from "./types/integration";
import {
  formatLongDate,
  getCompactRange,
  getYearRange,
  todayLocal,
} from "./utils/dates";
import { buildCalendarWeeks, buildMonthLabels } from "./utils/calendar";
import {
  calculateActivityStreak,
  calculateTrackerEntryStreak,
  calculateTrackerStreak,
} from "./utils/streaks";
import { evaluateTrackerEntry } from "./utils/trackerEvaluation";
import {
  validateTracker,
  validateTrackerEntry,
} from "./utils/trackerValidation";
import {
  deleteActivityEntry,
  getActivityEntries,
  saveActivityEntry,
} from "./services/activityRepository";
import { initializeDatabase } from "./services/database";
import { getGithubDays, upsertGithubDays } from "./services/githubRepository";
import {
  hasGithubToken,
  saveGithubToken,
  syncGithubContributions,
} from "./services/githubService";
import {
  loadAllSettings,
  SETTING_KEYS,
  setSetting,
} from "./services/settingsRepository";
import {
  archiveTracker,
  deleteTracker,
  deleteTrackerEntry,
  getTrackerEntries,
  getTrackers,
  reorderTrackers,
  saveTracker,
  saveTrackerEntry,
  trackerHasEntries,
} from "./services/trackerRepository";
import {
  deleteProviderData,
  disconnectProvider,
  getProviderConnections,
  getProviderRecords,
  importProviderRecords,
  saveProviderConnection,
  summarizeProviderDays,
} from "./services/integrationRepository";
import {
  chooseHealthImportFile,
  connectStrava,
  disconnectStravaCredential,
  parseHealthImport,
  syncStrava,
} from "./services/integrationService";
import {
  hideWindow,
  minimizeWindow,
  setAlwaysOnTop,
  setCompactWindow,
  setExpandedHeight,
  startWindowDrag,
} from "./services/windowService";
import type { GridKinSettings } from "./types/settings";
import { DEFAULT_SETTINGS } from "./types/settings";

type Panel = "settings" | "manage" | "integrations" | null;
type GridValue = { level: number; label: string };

const GITHUB_LEVELS: Record<GithubDay["contributionLevel"], number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const INPUT_LABELS: Record<TrackerInputType, string> = {
  boolean: "Yes / No",
  number: "Number",
  duration: "Duration",
  rating: "Rating",
};

const GOAL_LABELS: Record<TrackerGoalRule, string> = {
  none: "Display only",
  equals: "Equals",
  at_least: "At least",
  at_most: "At most",
  between: "Between",
};

function newTracker(sortOrder: number): TrackerDefinition {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: "",
    description: null,
    inputType: "number",
    goalRule: "at_least",
    unit: null,
    prompt: null,
    targetValue: null,
    targetMin: null,
    targetMax: null,
    booleanTarget: true,
    ratingMin: 1,
    ratingMax: 5,
    colorKey: "cyan",
    tolerancePercent: 10,
    showStreak: true,
    showInWidget: true,
    isArchived: false,
    sortOrder,
    createdAt: now,
    updatedAt: now,
  };
}

function Heatmap({
  values,
  startDate,
  endDate,
  color,
  compact,
  onPick,
}: {
  values: Map<string, GridValue>;
  startDate: string;
  endDate: string;
  color: "github" | "activity" | TrackerColorKey;
  compact: boolean;
  onPick?: (date: string) => void;
}) {
  const weeks = useMemo(
    () => buildCalendarWeeks(startDate, endDate, values),
    [endDate, startDate, values],
  );
  const labels = useMemo(
    () => buildMonthLabels(weeks, startDate, endDate, compact),
    [compact, endDate, startDate, weeks],
  );
  const monthMap = new Map(labels.map((label) => [label.weekIndex, label.label]));

  return (
    <div className="grid-wrap">
      <div
        className="month-row"
        style={{ gridTemplateColumns: `34px repeat(${weeks.length}, 1fr)` }}
      >
        <span />
        {weeks.map((week, index) => (
          <span key={week.startDate}>{monthMap.get(index) ?? ""}</span>
        ))}
      </div>
      <div className="calendar-row">
        <div className="weekdays">
          <span>Mon</span>
          <span>Wed</span>
          <span>Fri</span>
        </div>
        <div className={`weeks heat-${color}`}>
          {weeks.map((week) => (
            <div className="week" key={week.startDate}>
              {week.cells.map((cell) => {
                const value = cell.value;
                return (
                  <button
                    type="button"
                    key={cell.date}
                    className={`cell level-${value?.level ?? 0} ${
                      cell.isToday ? "today" : ""
                    } ${cell.isFuture || cell.isOutsideRange ? "disabled" : ""}`}
                    aria-label={value?.label ?? `No entry, ${formatLongDate(cell.date)}`}
                    title={value?.label ?? `No entry · ${formatLongDate(cell.date)}`}
                    disabled={cell.isFuture || cell.isOutsideRange}
                    onClick={() => onPick?.(cell.date)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Modal({
  title,
  eyebrow,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div
        className={`modal ${wide ? "modal-wide" : ""}`}
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h3>{title}</h3>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function App() {
  const [settingsState, setSettingsState] =
    useState<GridKinSettings>(DEFAULT_SETTINGS);
  const [activityEntries, setActivityEntries] = useState<ActivityEntry[]>([]);
  const [githubDays, setGithubDays] = useState<GithubDay[]>([]);
  const [trackers, setTrackers] = useState<TrackerDefinition[]>([]);
  const [archivedTrackers, setArchivedTrackers] = useState<TrackerDefinition[]>([]);
  const [trackerEntries, setTrackerEntries] = useState<TrackerEntry[]>([]);
  const [providerConnections, setProviderConnections] = useState<
    ProviderConnection[]
  >([]);
  const [providerRecords, setProviderRecords] = useState<ProviderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<GithubSyncStatus>("idle");
  const [panel, setPanel] = useState<Panel>(null);
  const [activityDate, setActivityDate] = useState<string | null>(null);
  const [activityIntensity, setActivityIntensity] =
    useState<ActivityIntensity>(0);
  const [activityType, setActivityType] =
    useState<ActivityType>("active_day");
  const [activityDuration, setActivityDuration] = useState("");
  const [activityNote, setActivityNote] = useState("");
  const [editingTracker, setEditingTracker] =
    useState<TrackerDefinition | null>(null);
  const [trackerErrors, setTrackerErrors] = useState<Record<string, string>>({});
  const [inputTypeLocked, setInputTypeLocked] = useState(false);
  const [entryTarget, setEntryTarget] = useState<{
    tracker: TrackerDefinition;
    date: string;
  } | null>(null);
  const [entryNumeric, setEntryNumeric] = useState("");
  const [entryBoolean, setEntryBoolean] = useState<boolean | null>(null);
  const [entryHours, setEntryHours] = useState("0");
  const [entryMinutes, setEntryMinutes] = useState("0");
  const [entryNote, setEntryNote] = useState("");
  const [entryError, setEntryError] = useState<string | null>(null);
  const [githubTokenInput, setGithubTokenInput] = useState("");
  const [integrationBusy, setIntegrationBusy] = useState<string | null>(null);
  const [stravaClientId, setStravaClientId] = useState("");
  const [stravaClientSecret, setStravaClientSecret] = useState("");

  const range = settingsState.compactMode
    ? getCompactRange()
    : getYearRange();

  const refreshData = useCallback(
    async (startDate: string, endDate: string) => {
      const [
        activity,
        github,
        activeTrackers,
        allTrackers,
        entries,
        connections,
        importedRecords,
      ] =
        await Promise.all([
          getActivityEntries(startDate, endDate),
          getGithubDays(startDate, endDate),
          getTrackers(false),
          getTrackers(true),
          getTrackerEntries(startDate, endDate),
          getProviderConnections(),
          getProviderRecords(startDate, endDate),
        ]);
      setActivityEntries(activity);
      setGithubDays(github);
      setTrackers(activeTrackers);
      setArchivedTrackers(allTrackers.filter((tracker) => tracker.isArchived));
      setTrackerEntries(entries);
      setProviderConnections(connections);
      setProviderRecords(importedRecords);
    },
    [],
  );

  useEffect(() => {
    void (async () => {
      try {
        await initializeDatabase();
        const stored = await loadAllSettings();
        setSettingsState(stored);
        const initialRange = stored.compactMode
          ? getCompactRange()
          : getYearRange();
        await refreshData(initialRange.startDate, initialRange.endDate);
        await setAlwaysOnTop(stored.alwaysOnTop);
      } catch (error) {
        setNotice(`GridKin could not open its local database: ${String(error)}`);
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshData]);

  const visibleTrackers = useMemo(() => {
    if (settingsState.compactMode) {
      return trackers
        .filter((tracker) =>
          settingsState.compactTrackerIds.includes(tracker.id),
        )
        .slice(0, 2);
    }
    return trackers
      .filter((tracker) => tracker.showInWidget)
      .slice(0, settingsState.visibleTrackerLimit);
  }, [settingsState, trackers]);

  useEffect(() => {
    if (loading) return;
    void (async () => {
      if (settingsState.compactMode) {
        await setCompactWindow(true);
      } else {
        await setExpandedHeight(visibleTrackers.length);
      }
    })();
  }, [loading, settingsState.compactMode, visibleTrackers.length]);

  const githubMap = useMemo(
    () =>
      new Map(
        githubDays.map((day) => [
          day.date,
          {
            level: GITHUB_LEVELS[day.contributionLevel],
            label: `${day.contributionCount} contribution${
              day.contributionCount === 1 ? "" : "s"
            } · ${formatLongDate(day.date)}`,
          },
        ]),
      ),
    [githubDays],
  );

  const providerDays = useMemo(
    () => summarizeProviderDays(providerRecords),
    [providerRecords],
  );

  const importedActivityEntries = useMemo<ActivityEntry[]>(
    () =>
      providerDays.flatMap((day) => {
        const activeMinutes = Math.max(day.workoutMinutes, day.exerciseMinutes);
        const hasMovement = activeMinutes > 0 || day.steps > 0;
        if (!hasMovement) return [];
        const intensity: ActivityIntensity =
          activeMinutes >= 60
            ? 4
            : activeMinutes >= 30
              ? 3
              : activeMinutes > 0
                ? 2
                : 1;
        return [
          {
            date: day.date,
            activityType: "active_day",
            intensity,
            durationMinutes: activeMinutes || null,
            note: null,
            createdAt: "",
            updatedAt: "",
          },
        ];
      }),
    [providerDays],
  );

  const combinedActivityEntries = useMemo(() => {
    const manualDates = new Set(activityEntries.map((entry) => entry.date));
    return [
      ...activityEntries,
      ...importedActivityEntries.filter((entry) => !manualDates.has(entry.date)),
    ];
  }, [activityEntries, importedActivityEntries]);

  const activityMap = useMemo(
    () => {
      const importedByDate = new Map(
        providerDays.map((day) => [day.date, day]),
      );
      return new Map(
        combinedActivityEntries.map((entry) => {
          const imported = importedByDate.get(entry.date);
          const importedText = imported
            ? [
                imported.workoutMinutes > 0
                  ? `${Math.round(imported.workoutMinutes)} workout min`
                  : null,
                imported.steps > 0
                  ? `${Math.round(imported.steps).toLocaleString()} steps`
                  : null,
                imported.providers.join(" + ").replace(/_/g, " "),
              ]
                .filter(Boolean)
                .join(" · ")
            : "";
          return [
            entry.date,
            {
              level: entry.intensity,
              label: `${INTENSITY_LABELS[entry.intensity]}${
                entry.activityType
                  ? ` ${ACTIVITY_TYPE_LABELS[entry.activityType].toLowerCase()}`
                  : ""
              }${importedText ? ` · ${importedText}` : ""} · ${formatLongDate(entry.date)}`,
            },
          ];
        }),
      );
    },
    [combinedActivityEntries, providerDays],
  );

  const totalContributions = githubDays.reduce(
    (sum, day) => sum + day.contributionCount,
    0,
  );

  function showError(error: unknown) {
    setNotice(error instanceof Error ? error.message : String(error));
  }

  async function patchSettings(patch: Partial<GridKinSettings>) {
    const next = { ...settingsState, ...patch };
    setSettingsState(next);
    for (const [key, value] of Object.entries(patch)) {
      const storageKey = {
        githubLogin: SETTING_KEYS.githubLogin,
        alwaysOnTop: SETTING_KEYS.alwaysOnTop,
        compactMode: SETTING_KEYS.compactMode,
        launchAtStartup: SETTING_KEYS.launchAtStartup,
        lastGithubSyncAt: SETTING_KEYS.lastGithubSyncAt,
        compactTrackerIds: SETTING_KEYS.compactTrackerIds,
        visibleTrackerLimit: SETTING_KEYS.visibleTrackerLimit,
      }[key as keyof GridKinSettings];
      if (storageKey) await setSetting(storageKey, value);
    }
  }

  async function toggleCompact() {
    try {
      const compactMode = !settingsState.compactMode;
      await patchSettings({ compactMode });
      const nextRange = compactMode ? getCompactRange() : getYearRange();
      await refreshData(nextRange.startDate, nextRange.endDate);
    } catch (error) {
      showError(error);
    }
  }

  async function togglePin() {
    try {
      const alwaysOnTop = !settingsState.alwaysOnTop;
      await setAlwaysOnTop(alwaysOnTop);
      await patchSettings({ alwaysOnTop });
    } catch (error) {
      showError(error);
    }
  }

  async function syncGithub() {
    if (syncStatus === "syncing") return;
    setSyncStatus("syncing");
    try {
      if (!settingsState.githubLogin || !(await hasGithubToken())) {
        setPanel("settings");
        setSyncStatus("authentication_error");
        setNotice("Add your GitHub username and token to sync contributions.");
        return;
      }
      const payload = await syncGithubContributions({
        login: settingsState.githubLogin,
        from: range.startDate,
        to: range.endDate,
      });
      const syncedAt = new Date().toISOString();
      await upsertGithubDays(payload.days, syncedAt);
      await patchSettings({
        githubLogin: payload.login,
        lastGithubSyncAt: syncedAt,
      });
      setGithubDays(await getGithubDays(range.startDate, range.endDate));
      setSyncStatus("success");
      setNotice("GitHub activity is up to date.");
    } catch (error) {
      setSyncStatus("error");
      showError(error);
    }
  }

  const providerName = (provider: ProviderKey) =>
    ({
      apple_health: "Apple Health",
      strava: "Strava",
      csv: "CSV Import",
      json: "JSON Import",
      fitbit: "Fitbit",
      oura: "Oura",
      whoop: "WHOOP",
    })[provider];

  async function refreshIntegrations() {
    const [connections, records] = await Promise.all([
      getProviderConnections(),
      getProviderRecords(range.startDate, range.endDate),
    ]);
    setProviderConnections(connections);
    setProviderRecords(records);
  }

  async function importHealthData() {
    try {
      const path = await chooseHealthImportFile();
      if (!path) return;
      setIntegrationBusy("import");
      const payload = await parseHealthImport(path);
      if (payload.records.length === 0) {
        setNotice(payload.warnings[0] ?? "No supported health records were found.");
        return;
      }
      await importProviderRecords(payload);
      await saveProviderConnection({
        provider: payload.source,
        displayName: providerName(payload.source),
        status: "imported",
        accountLabel:
          payload.dateFrom && payload.dateTo
            ? `${payload.dateFrom} — ${payload.dateTo}`
            : null,
        lastSyncAt: new Date().toISOString(),
        metadataJson: JSON.stringify({
          recordCount: payload.importedCount,
          warnings: payload.warnings,
        }),
      });
      await refreshIntegrations();
      setNotice(
        `Imported ${payload.importedCount.toLocaleString()} daily health summaries.`,
      );
    } catch (error) {
      showError(error);
    } finally {
      setIntegrationBusy(null);
    }
  }

  async function connectToStrava(event: FormEvent) {
    event.preventDefault();
    try {
      setIntegrationBusy("strava-connect");
      const result = await connectStrava({
        clientId: stravaClientId.trim(),
        clientSecret: stravaClientSecret.trim(),
      });
      await saveProviderConnection({
        provider: "strava",
        displayName: "Strava",
        status: "connected",
        accountLabel: result.athleteLabel,
      });
      setStravaClientSecret("");
      await syncStravaData(result.athleteLabel);
    } catch (error) {
      showError(error);
    } finally {
      setIntegrationBusy(null);
    }
  }

  async function syncStravaData(accountLabel?: string) {
    try {
      setIntegrationBusy("strava-sync");
      const payload = await syncStrava({
        from: range.startDate,
        to: range.endDate,
      });
      await importProviderRecords(payload);
      const existing = providerConnections.find(
        (connection) => connection.provider === "strava",
      );
      await saveProviderConnection({
        provider: "strava",
        displayName: "Strava",
        status: "connected",
        accountLabel:
          accountLabel ?? existing?.accountLabel ?? "Strava athlete",
        lastSyncAt: new Date().toISOString(),
        metadataJson: JSON.stringify({ recordCount: payload.importedCount }),
      });
      await refreshIntegrations();
      setNotice(`Synced ${payload.importedCount} Strava activity records.`);
    } catch (error) {
      showError(error);
    } finally {
      setIntegrationBusy(null);
    }
  }

  async function disconnectIntegration(
    provider: ProviderKey,
    deleteData: boolean,
  ) {
    try {
      if (provider === "strava") await disconnectStravaCredential();
      if (deleteData) await deleteProviderData(provider);
      else await disconnectProvider(provider);
      await refreshIntegrations();
      setNotice(
        deleteData
          ? `${providerName(provider)} connection and imported data removed.`
          : `${providerName(provider)} disconnected; imported history was preserved.`,
      );
    } catch (error) {
      showError(error);
    }
  }

  function openActivity(date: string) {
    const existing = activityEntries.find((entry) => entry.date === date);
    setActivityDate(date);
    setActivityIntensity(existing?.intensity ?? 0);
    setActivityType(existing?.activityType ?? "active_day");
    setActivityDuration(existing?.durationMinutes?.toString() ?? "");
    setActivityNote(existing?.note ?? "");
  }

  async function submitActivity(event: FormEvent) {
    event.preventDefault();
    if (!activityDate) return;
    try {
      const duration =
        activityDuration === "" ? null : Number(activityDuration);
      if (
        duration !== null &&
        (!Number.isFinite(duration) || duration < 0 || duration > 1440)
      ) {
        setNotice("Activity duration must be between 0 and 1,440 minutes.");
        return;
      }
      await saveActivityEntry({
        date: activityDate,
        intensity: activityIntensity,
        activityType: activityIntensity === 0 ? null : activityType,
        durationMinutes: duration,
        note: activityNote,
      });
      setActivityEntries(
        await getActivityEntries(range.startDate, range.endDate),
      );
      setActivityDate(null);
    } catch (error) {
      showError(error);
    }
  }

  async function removeActivity() {
    if (!activityDate) return;
    try {
      await deleteActivityEntry(activityDate);
      setActivityEntries(
        await getActivityEntries(range.startDate, range.endDate),
      );
      setActivityDate(null);
    } catch (error) {
      showError(error);
    }
  }

  async function openTrackerEditor(tracker?: TrackerDefinition) {
    const next = tracker
      ? { ...tracker }
      : newTracker(Math.max(0, ...trackers.map((item) => item.sortOrder + 1)));
    setEditingTracker(next);
    setTrackerErrors({});
    setInputTypeLocked(tracker ? await trackerHasEntries(tracker.id) : false);
  }

  async function submitTracker(event: FormEvent) {
    event.preventDefault();
    if (!editingTracker) return;
    const errors = validateTracker(editingTracker);
    setTrackerErrors(errors);
    if (Object.keys(errors).length > 0) return;
    try {
      const visibleCount = trackers.filter(
        (tracker) =>
          tracker.showInWidget && tracker.id !== editingTracker.id,
      ).length;
      if (
        editingTracker.showInWidget &&
        visibleCount >= settingsState.visibleTrackerLimit
      ) {
        setTrackerErrors({
          showInWidget: `Only ${settingsState.visibleTrackerLimit} trackers can be visible.`,
        });
        return;
      }
      await saveTracker(editingTracker);
      await refreshData(range.startDate, range.endDate);
      setEditingTracker(null);
    } catch (error) {
      showError(error);
    }
  }

  function openTrackerEntry(tracker: TrackerDefinition, date: string) {
    const existing = trackerEntries.find(
      (entry) => entry.trackerId === tracker.id && entry.date === date,
    );
    const numeric = existing?.numericValue ?? null;
    setEntryTarget({ tracker, date });
    setEntryNumeric(numeric?.toString() ?? "");
    setEntryBoolean(existing?.booleanValue ?? null);
    setEntryHours(
      numeric === null ? "0" : Math.floor(numeric / 60).toString(),
    );
    setEntryMinutes(numeric === null ? "0" : (numeric % 60).toString());
    setEntryNote(existing?.note ?? "");
    setEntryError(null);
  }

  async function submitTrackerEntry(event: FormEvent) {
    event.preventDefault();
    if (!entryTarget) return;
    const { tracker, date } = entryTarget;
    const draft: TrackerEntryDraft = {
      trackerId: tracker.id,
      date,
      numericValue:
        tracker.inputType === "boolean"
          ? null
          : tracker.inputType === "duration"
            ? Number(entryHours || 0) * 60 + Number(entryMinutes || 0)
            : entryNumeric === ""
              ? null
              : Number(entryNumeric),
      booleanValue: tracker.inputType === "boolean" ? entryBoolean : null,
      note: entryNote,
    };
    const validationError = validateTrackerEntry(tracker, draft);
    setEntryError(validationError);
    if (validationError) return;
    try {
      await saveTrackerEntry(draft);
      setTrackerEntries(
        await getTrackerEntries(range.startDate, range.endDate),
      );
      setEntryTarget(null);
    } catch (error) {
      showError(error);
    }
  }

  async function removeTrackerEntry() {
    if (!entryTarget) return;
    try {
      await deleteTrackerEntry(entryTarget.tracker.id, entryTarget.date);
      setTrackerEntries(
        await getTrackerEntries(range.startDate, range.endDate),
      );
      setEntryTarget(null);
    } catch (error) {
      showError(error);
    }
  }

  async function moveTracker(id: string, direction: -1 | 1) {
    const index = trackers.findIndex((tracker) => tracker.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= trackers.length) return;
    const ids = trackers.map((tracker) => tracker.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await reorderTrackers(ids);
    await refreshData(range.startDate, range.endDate);
  }

  async function toggleTrackerVisible(tracker: TrackerDefinition) {
    if (
      !tracker.showInWidget &&
      trackers.filter((item) => item.showInWidget).length >=
        settingsState.visibleTrackerLimit
    ) {
      setNotice(
        `Expanded mode is limited to ${settingsState.visibleTrackerLimit} visible trackers.`,
      );
      return;
    }
    await saveTracker({ ...tracker, showInWidget: !tracker.showInWidget });
    await refreshData(range.startDate, range.endDate);
  }

  async function toggleFavorite(tracker: TrackerDefinition) {
    const current = settingsState.compactTrackerIds;
    const selected = current.includes(tracker.id);
    if (!selected && current.length >= 2) {
      setNotice("Compact mode supports up to two favorite trackers.");
      return;
    }
    await patchSettings({
      compactTrackerIds: selected
        ? current.filter((id) => id !== tracker.id)
        : [...current, tracker.id],
    });
  }

  async function duplicateTracker(tracker: TrackerDefinition) {
    const now = new Date().toISOString();
    await saveTracker({
      ...tracker,
      id: crypto.randomUUID(),
      name: `${tracker.name} copy`.slice(0, 40),
      sortOrder: trackers.length,
      showInWidget: false,
      createdAt: now,
      updatedAt: now,
    });
    await refreshData(range.startDate, range.endDate);
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    try {
      if (githubTokenInput.trim()) {
        await saveGithubToken(githubTokenInput);
        setGithubTokenInput("");
      }
      if (settingsState.launchAtStartup) await enable();
      else await disable();
      await Promise.all([
        setSetting(SETTING_KEYS.githubLogin, settingsState.githubLogin.trim()),
        setSetting(SETTING_KEYS.alwaysOnTop, settingsState.alwaysOnTop),
        setSetting(SETTING_KEYS.launchAtStartup, settingsState.launchAtStartup),
        setSetting(
          SETTING_KEYS.visibleTrackerLimit,
          settingsState.visibleTrackerLimit,
        ),
      ]);
      await setAlwaysOnTop(settingsState.alwaysOnTop);
      setPanel(null);
      setNotice("Settings saved.");
    } catch (error) {
      showError(error);
    }
  }

  const trackerGrid = (tracker: TrackerDefinition) => {
    const entries = trackerEntries.filter(
      (entry) => entry.trackerId === tracker.id,
    );
    return new Map(
      entries.flatMap((entry) => {
        const evaluated = evaluateTrackerEntry(tracker, entry);
        return evaluated
          ? [
              [
                entry.date,
                {
                  level: evaluated.level,
                  label: `${evaluated.accessibleDescription} · ${formatLongDate(entry.date)}`,
                },
              ] as const,
            ]
          : [];
      }),
    );
  };

  const trackerSummary = (tracker: TrackerDefinition) => {
    const entries = trackerEntries.filter(
      (entry) => entry.trackerId === tracker.id,
    );
    if (!tracker.showStreak) {
      return `${entries.length} entr${entries.length === 1 ? "y" : "ies"}`;
    }
    const streak =
      tracker.goalRule === "none"
        ? calculateTrackerEntryStreak(tracker, entries)
        : calculateTrackerStreak(tracker, entries);
    return `${streak}-day ${
      tracker.goalRule === "none" ? "entry " : ""
    }streak`;
  };

  const titlebarMouseDown = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    void startWindowDrag();
  };

  return (
    <main className={`app ${settingsState.compactMode ? "compact" : ""}`}>
      <header className="titlebar" onMouseDown={titlebarMouseDown}>
        <div className="brand">
          <img src="/gridkin-mark.png" alt="" />
          <span>GRIDKIN</span>
        </div>
        <div className="title-actions">
          <button
            type="button"
            className="checkin-button"
            onClick={() => openActivity(todayLocal())}
            title="Check in"
          >
            <ListChecks size={14} />
            <span>Check In</span>
          </button>
          <button
            type="button"
            className={syncStatus === "syncing" ? "spinning" : ""}
            onClick={() => void syncGithub()}
            title="Sync GitHub"
          >
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            className={settingsState.alwaysOnTop ? "active" : ""}
            onClick={() => void togglePin()}
            title={settingsState.alwaysOnTop ? "Unpin window" : "Pin window"}
          >
            {settingsState.alwaysOnTop ? <Pin size={14} /> : <PinOff size={14} />}
          </button>
          <button type="button" onClick={() => void toggleCompact()} title="Toggle compact mode">
            <Minus size={15} />
          </button>
          <button type="button" onClick={() => setPanel("integrations")} title="Health integrations">
            <HeartPulse size={14} />
          </button>
          <button type="button" onClick={() => setPanel("settings")} title="Settings">
            <Settings size={14} />
          </button>
          <button type="button" onClick={() => void minimizeWindow()} title="Minimize">
            <ChevronDown size={15} />
          </button>
          <button type="button" onClick={() => void hideWindow()} title="Hide GridKin">
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="app-scroll">
        {notice && (
          <div className="notice" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
              <X size={13} />
            </button>
          </div>
        )}

        {loading ? (
          <div className="loading">
            <RefreshCw size={16} />
            Opening your local GridKin…
          </div>
        ) : (
          <>
            <section className="section">
              <div className="section-head">
                <div>
                  <h2>GitHub</h2>
                  <span className="muted">
                    {settingsState.lastGithubSyncAt
                      ? `Synced ${new Date(settingsState.lastGithubSyncAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
                      : settingsState.githubLogin
                        ? "Ready to sync"
                        : "Connect in Settings"}
                  </span>
                </div>
                <strong>{totalContributions.toLocaleString()} contributions</strong>
              </div>
              <Heatmap
                values={githubMap}
                startDate={range.startDate}
                endDate={range.endDate}
                color="github"
                compact={settingsState.compactMode}
              />
            </section>

            <section className="section">
              <div className="section-head">
                <div>
                  <h2>Activity</h2>
                  <span className="muted">
                    {calculateActivityStreak(combinedActivityEntries)}-day streak
                    {providerConnections.length > 0
                      ? ` · ${providerConnections.length} source${providerConnections.length === 1 ? "" : "s"}`
                      : ""}
                  </span>
                </div>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => openActivity(todayLocal())}
                >
                  Log today <Plus size={13} />
                </button>
              </div>
              <Heatmap
                values={activityMap}
                startDate={range.startDate}
                endDate={range.endDate}
                color="activity"
                compact={settingsState.compactMode}
                onPick={openActivity}
              />
              <div className="legend">
                <span>Less</span>
                {[0, 1, 2, 3, 4].map((level) => (
                  <i key={level} className={`cell level-${level} heat-activity`} />
                ))}
                <span>More</span>
              </div>
            </section>

            {visibleTrackers.map((tracker) => (
              <section className="section tracker-section" key={tracker.id}>
                <div className="section-head">
                  <div>
                    <h2>
                      <i className={`tracker-marker marker-${tracker.colorKey}`} />
                      {tracker.name}
                    </h2>
                    <span className="muted">{trackerSummary(tracker)}</span>
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => openTrackerEntry(tracker, todayLocal())}
                  >
                    Log today <Plus size={13} />
                  </button>
                </div>
                <Heatmap
                  values={trackerGrid(tracker)}
                  startDate={range.startDate}
                  endDate={range.endDate}
                  color={tracker.colorKey}
                  compact={settingsState.compactMode}
                  onPick={(date) => openTrackerEntry(tracker, date)}
                />
              </section>
            ))}

            {!settingsState.compactMode && visibleTrackers.length === 0 && (
              <button className="empty-tracker" type="button" onClick={() => void openTrackerEditor()}>
                <Plus size={16} />
                <span>
                  <strong>Add a tracker</strong>
                  <small>Track water, reading, sleep, or anything measurable.</small>
                </span>
              </button>
            )}
          </>
        )}
      </div>

      <footer>
        <div className="footer-actions">
          <button type="button" onClick={() => setPanel("manage")}>
            <MoreHorizontal size={14} />
            Trackers
          </button>
          <button type="button" onClick={() => setPanel("integrations")}>
            <HeartPulse size={13} />
            Integrations
          </button>
        </div>
        <span>Stored locally</span>
      </footer>

      {activityDate && (
        <Modal
          eyebrow="ACTIVITY"
          title={formatLongDate(activityDate)}
          onClose={() => setActivityDate(null)}
        >
          <form onSubmit={submitActivity}>
            <label className="field">
              <span>What did you do?</span>
              <select
                value={activityType}
                disabled={activityIntensity === 0}
                onChange={(event) =>
                  setActivityType(event.target.value as ActivityType)
                }
              >
                {Object.entries(ACTIVITY_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Intensity</legend>
              <div className="choice-grid five">
                {([0, 1, 2, 3, 4] as ActivityIntensity[]).map((value) => (
                  <button
                    type="button"
                    key={value}
                    className={activityIntensity === value ? "selected orange" : ""}
                    onClick={() => setActivityIntensity(value)}
                  >
                    {INTENSITY_LABELS[value]}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="inline-fields">
              <label className="field">
                <span>Duration</span>
                <div className="input-unit">
                  <input
                    type="number"
                    min="0"
                    max="1440"
                    value={activityDuration}
                    onChange={(event) => setActivityDuration(event.target.value)}
                    placeholder="Optional"
                  />
                  <small>min</small>
                </div>
              </label>
            </div>
            <label className="field">
              <span>Note</span>
              <textarea
                rows={2}
                maxLength={500}
                value={activityNote}
                onChange={(event) => setActivityNote(event.target.value)}
                placeholder="Optional"
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="danger-quiet" onClick={() => void removeActivity()}>
                <Trash2 size={14} /> Delete
              </button>
              <button className="primary orange-primary" type="submit">
                <Check size={14} /> Save activity
              </button>
            </div>
          </form>
        </Modal>
      )}

      {entryTarget && (
        <Modal
          eyebrow={entryTarget.tracker.name.toUpperCase()}
          title={formatLongDate(entryTarget.date)}
          onClose={() => setEntryTarget(null)}
        >
          <form onSubmit={submitTrackerEntry}>
            {entryTarget.tracker.prompt && (
              <p className="prompt">{entryTarget.tracker.prompt}</p>
            )}
            {entryTarget.tracker.inputType === "boolean" && (
              <div className="choice-grid two">
                <button
                  type="button"
                  className={entryBoolean === true ? "selected" : ""}
                  onClick={() => setEntryBoolean(true)}
                >
                  Yes
                </button>
                <button
                  type="button"
                  className={entryBoolean === false ? "selected" : ""}
                  onClick={() => setEntryBoolean(false)}
                >
                  No
                </button>
              </div>
            )}
            {entryTarget.tracker.inputType === "number" && (
              <label className="field">
                <span>Value</span>
                <div className="input-unit">
                  <input
                    autoFocus
                    type="number"
                    step={entryTarget.tracker.unit === "lb" ? "0.1" : "any"}
                    value={entryNumeric}
                    onChange={(event) => setEntryNumeric(event.target.value)}
                  />
                  {entryTarget.tracker.unit && (
                    <small>{entryTarget.tracker.unit}</small>
                  )}
                </div>
              </label>
            )}
            {entryTarget.tracker.inputType === "duration" && (
              <div className="inline-fields">
                <label className="field">
                  <span>Hours</span>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    value={entryHours}
                    onChange={(event) => setEntryHours(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Minutes</span>
                  <input
                    type="number"
                    min="0"
                    max="59"
                    value={entryMinutes}
                    onChange={(event) => setEntryMinutes(event.target.value)}
                  />
                </label>
              </div>
            )}
            {entryTarget.tracker.inputType === "rating" && (
              <div className="rating-row">
                {Array.from(
                  {
                    length:
                      (entryTarget.tracker.ratingMax ?? 5) -
                      (entryTarget.tracker.ratingMin ?? 1) +
                      1,
                  },
                  (_, index) => (entryTarget.tracker.ratingMin ?? 1) + index,
                ).map((value) => (
                  <button
                    type="button"
                    key={value}
                    className={Number(entryNumeric) === value ? "selected" : ""}
                    onClick={() => setEntryNumeric(String(value))}
                  >
                    {value}
                  </button>
                ))}
              </div>
            )}
            <label className="field">
              <span>Note</span>
              <textarea
                rows={2}
                maxLength={500}
                value={entryNote}
                onChange={(event) => setEntryNote(event.target.value)}
                placeholder="Optional"
              />
            </label>
            {entryError && <p className="form-error">{entryError}</p>}
            <div className="modal-actions">
              <button type="button" className="danger-quiet" onClick={() => void removeTrackerEntry()}>
                <Trash2 size={14} /> Delete
              </button>
              <button className="primary" type="submit">
                <Check size={14} /> Save entry
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editingTracker && (
        <Modal
          eyebrow={trackers.some((tracker) => tracker.id === editingTracker.id) ? "EDIT TRACKER" : "NEW TRACKER"}
          title={editingTracker.name || "Untitled tracker"}
          onClose={() => setEditingTracker(null)}
          wide
        >
          <form onSubmit={submitTracker}>
            <div className="form-grid">
              <label className="field">
                <span>Name</span>
                <input
                  autoFocus
                  maxLength={40}
                  value={editingTracker.name}
                  onChange={(event) =>
                    setEditingTracker({ ...editingTracker, name: event.target.value })
                  }
                />
                {trackerErrors.name && <small className="form-error">{trackerErrors.name}</small>}
              </label>
              <label className="field">
                <span>Input type</span>
                <select
                  value={editingTracker.inputType}
                  disabled={inputTypeLocked}
                  onChange={(event) =>
                    setEditingTracker({
                      ...editingTracker,
                      inputType: event.target.value as TrackerInputType,
                      goalRule:
                        event.target.value === "boolean"
                          ? "equals"
                          : editingTracker.goalRule,
                    })
                  }
                >
                  {Object.entries(INPUT_LABELS).map(([value, label]) => (
                    <option value={value} key={value}>{label}</option>
                  ))}
                </select>
                {inputTypeLocked && <small>Input type is locked because entries exist.</small>}
              </label>
              <label className="field">
                <span>Goal</span>
                <select
                  value={editingTracker.goalRule}
                  onChange={(event) =>
                    setEditingTracker({
                      ...editingTracker,
                      goalRule: event.target.value as TrackerGoalRule,
                    })
                  }
                >
                  {Object.entries(GOAL_LABELS)
                    .filter(([value]) =>
                      editingTracker.inputType === "boolean"
                        ? value === "equals"
                        : true,
                    )
                    .map(([value, label]) => (
                    <option value={value} key={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Unit</span>
                <input
                  maxLength={12}
                  placeholder="oz, kcal, pages…"
                  value={editingTracker.unit ?? ""}
                  onChange={(event) =>
                    setEditingTracker({ ...editingTracker, unit: event.target.value || null })
                  }
                />
              </label>
              {["at_least", "at_most", "equals"].includes(editingTracker.goalRule) && (
                <label className="field">
                  <span>Target</span>
                  <input
                    type="number"
                    step="any"
                    value={editingTracker.targetValue ?? ""}
                    onChange={(event) =>
                      setEditingTracker({
                        ...editingTracker,
                        targetValue: event.target.value === "" ? null : Number(event.target.value),
                      })
                    }
                  />
                  {trackerErrors.targetValue && <small className="form-error">{trackerErrors.targetValue}</small>}
                </label>
              )}
              {editingTracker.goalRule === "between" && (
                <>
                  <label className="field">
                    <span>Minimum</span>
                    <input
                      type="number"
                      step="any"
                      value={editingTracker.targetMin ?? ""}
                      onChange={(event) =>
                        setEditingTracker({
                          ...editingTracker,
                          targetMin: event.target.value === "" ? null : Number(event.target.value),
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Maximum</span>
                    <input
                      type="number"
                      step="any"
                      value={editingTracker.targetMax ?? ""}
                      onChange={(event) =>
                        setEditingTracker({
                          ...editingTracker,
                          targetMax: event.target.value === "" ? null : Number(event.target.value),
                        })
                      }
                    />
                  </label>
                </>
              )}
              {editingTracker.inputType === "boolean" && (
                <label className="field">
                  <span>Goal answer</span>
                  <select
                    value={editingTracker.booleanTarget ? "true" : "false"}
                    onChange={(event) =>
                      setEditingTracker({
                        ...editingTracker,
                        booleanTarget: event.target.value === "true",
                      })
                    }
                  >
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                </label>
              )}
              {editingTracker.inputType === "rating" && (
                <>
                  <label className="field">
                    <span>Rating minimum</span>
                    <input
                      type="number"
                      value={editingTracker.ratingMin ?? 1}
                      onChange={(event) =>
                        setEditingTracker({ ...editingTracker, ratingMin: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Rating maximum</span>
                    <input
                      type="number"
                      value={editingTracker.ratingMax ?? 5}
                      onChange={(event) =>
                        setEditingTracker({ ...editingTracker, ratingMax: Number(event.target.value) })
                      }
                    />
                  </label>
                </>
              )}
            </div>
            {(trackerErrors.range || trackerErrors.rating) && (
              <p className="form-error">{trackerErrors.range || trackerErrors.rating}</p>
            )}
            <label className="field">
              <span>Daily prompt</span>
              <input
                maxLength={120}
                placeholder="How much water did you drink?"
                value={editingTracker.prompt ?? ""}
                onChange={(event) =>
                  setEditingTracker({ ...editingTracker, prompt: event.target.value || null })
                }
              />
            </label>
            <fieldset>
              <legend>Color</legend>
              <div className="color-row">
                {TRACKER_COLOR_KEYS.map((color) => (
                  <button
                    type="button"
                    key={color}
                    title={color}
                    className={`color-choice marker-${color} ${editingTracker.colorKey === color ? "selected" : ""}`}
                    onClick={() => setEditingTracker({ ...editingTracker, colorKey: color })}
                  />
                ))}
              </div>
            </fieldset>
            <div className="toggle-row">
              <label><input type="checkbox" checked={editingTracker.showInWidget} onChange={(event) => setEditingTracker({ ...editingTracker, showInWidget: event.target.checked })} /> Show in widget</label>
              <label><input type="checkbox" checked={editingTracker.showStreak} onChange={(event) => setEditingTracker({ ...editingTracker, showStreak: event.target.checked })} /> Show streak</label>
            </div>
            {trackerErrors.showInWidget && <p className="form-error">{trackerErrors.showInWidget}</p>}
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setEditingTracker(null)}>Cancel</button>
              <button className="primary" type="submit"><Check size={14} /> Save tracker</button>
            </div>
          </form>
        </Modal>
      )}

      {panel === "integrations" && (
        <Modal
          title="Health integrations"
          eyebrow="LOCAL-FIRST"
          onClose={() => setPanel(null)}
          wide
        >
          <p className="help integration-intro">
            GridKin imports daily fitness summaries only. Health data stays in
            the local SQLite database and provider credentials stay in Windows
            Credential Manager.
          </p>

          <section className="integration-card">
            <div className="integration-heading">
              <div className="provider-symbol provider-strava">
                <HeartPulse size={15} />
              </div>
              <div>
                <h4>Strava</h4>
                <span>Workouts, duration, distance, and activity type</span>
              </div>
              {providerConnections.some(
                (connection) => connection.provider === "strava",
              ) && <i className="status-dot connected" title="Connected" />}
            </div>
            {providerConnections.some(
              (connection) => connection.provider === "strava",
            ) ? (
              <>
                <div className="connection-summary">
                  <div>
                    <strong>
                      {providerConnections.find(
                        (connection) => connection.provider === "strava",
                      )?.accountLabel ?? "Strava athlete"}
                    </strong>
                    <span>
                      {providerConnections.find(
                        (connection) => connection.provider === "strava",
                      )?.lastSyncAt
                        ? `Last synced ${new Date(
                            providerConnections.find(
                              (connection) =>
                                connection.provider === "strava",
                            )?.lastSyncAt ?? "",
                          ).toLocaleString()}`
                        : "Connected · not synced yet"}
                    </span>
                  </div>
                  <button
                    className="secondary"
                    type="button"
                    disabled={integrationBusy !== null}
                    onClick={() => void syncStravaData()}
                  >
                    <RefreshCw size={13} />
                    {integrationBusy === "strava-sync" ? "Syncing…" : "Sync now"}
                  </button>
                </div>
                <div className="integration-actions">
                  <button
                    type="button"
                    onClick={() => void disconnectIntegration("strava", false)}
                  >
                    <Unplug size={13} /> Disconnect
                  </button>
                  <button
                    type="button"
                    className="danger-text"
                    onClick={() => {
                      if (
                        confirm(
                          "Remove the Strava connection and all imported Strava data?",
                        )
                      )
                        void disconnectIntegration("strava", true);
                    }}
                  >
                    <Trash2 size={13} /> Delete imported data
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={connectToStrava}>
                <p className="help">
                  For this open-source build, create a Strava API application,
                  set its callback domain to <code>127.0.0.1</code>, then enter
                  its credentials. GridKin opens Strava’s authorization page and
                  receives the callback locally.
                </p>
                <div className="form-grid">
                  <label className="field">
                    <span>Client ID</span>
                    <input
                      inputMode="numeric"
                      value={stravaClientId}
                      onChange={(event) =>
                        setStravaClientId(event.target.value)
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Client secret</span>
                    <input
                      type="password"
                      value={stravaClientSecret}
                      onChange={(event) =>
                        setStravaClientSecret(event.target.value)
                      }
                    />
                  </label>
                </div>
                <button
                  className="primary"
                  type="submit"
                  disabled={integrationBusy !== null}
                >
                  <Link2 size={14} />
                  {integrationBusy === "strava-connect"
                    ? "Waiting for Strava…"
                    : "Connect Strava"}
                </button>
              </form>
            )}
          </section>

          <section className="integration-card">
            <div className="integration-heading">
              <div className="provider-symbol provider-apple">
                <Import size={15} />
              </div>
              <div>
                <h4>Apple Health and local files</h4>
                <span>Apple export ZIP/XML or GridKin CSV/JSON</span>
              </div>
            </div>
            <p className="help">
              In Apple Health on iPhone, choose your profile, then Export All
              Health Data. Select the ZIP directly here. Re-importing updates
              existing daily summaries instead of duplicating them.
            </p>
            <button
              className="primary"
              type="button"
              disabled={integrationBusy !== null}
              onClick={() => void importHealthData()}
            >
              <Import size={14} />
              {integrationBusy === "import"
                ? "Reading health data…"
                : "Choose health data file"}
            </button>
            <details className="schema-details">
              <summary>CSV / JSON format</summary>
              <code>
                date,metric_type,value,unit,external_id,activity_type,source_label
              </code>
              <span>
                Supported metrics: steps, active_energy, distance,
                exercise_minutes, sleep_minutes, workout_minutes, workout_count.
              </span>
            </details>
          </section>

          {providerConnections.filter(
            (connection) => connection.provider !== "strava",
          ).length > 0 && (
            <section className="connected-imports">
              <h4>Imported sources</h4>
              {providerConnections
                .filter((connection) => connection.provider !== "strava")
                .map((connection) => (
                  <div className="import-row" key={connection.provider}>
                    <i className="status-dot connected" />
                    <div>
                      <strong>{connection.displayName}</strong>
                      <span>
                        {connection.accountLabel ?? "Local import"}
                        {connection.lastSyncAt
                          ? ` · ${new Date(connection.lastSyncAt).toLocaleDateString()}`
                          : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="danger-text"
                      onClick={() => {
                        if (
                          confirm(
                            `Delete all imported ${connection.displayName} data?`,
                          )
                        )
                          void disconnectIntegration(connection.provider, true);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
            </section>
          )}

          <section className="community-providers">
            <h4>Community provider targets</h4>
            <div>
              <span>Fitbit</span>
              <span>Oura</span>
              <span>WHOOP</span>
              <span>Health Connect</span>
            </div>
            <p className="help">
              The repository includes the provider contract and implementation
              guide so contributors can add these without changing GridKin’s
              calendar or database model.
            </p>
          </section>
        </Modal>
      )}

      {panel === "settings" && (
        <Modal title="Settings" eyebrow="GRIDKIN" onClose={() => setPanel(null)} wide>
          <form onSubmit={saveSettings}>
            <section className="settings-group">
              <h4>GitHub</h4>
              <div className="form-grid">
                <label className="field">
                  <span>Username</span>
                  <input
                    value={settingsState.githubLogin}
                    onChange={(event) => setSettingsState({ ...settingsState, githubLogin: event.target.value })}
                    placeholder="octocat"
                  />
                </label>
                <label className="field">
                  <span>Personal access token</span>
                  <input
                    type="password"
                    value={githubTokenInput}
                    onChange={(event) => setGithubTokenInput(event.target.value)}
                    placeholder="Stored in Windows Credential Manager"
                  />
                </label>
              </div>
              <p className="help">The token requires read:user access. It is never stored in SQLite or sent anywhere except GitHub.</p>
            </section>
            <section className="settings-group">
              <h4>Window</h4>
              <div className="toggle-stack">
                <label><input type="checkbox" checked={settingsState.alwaysOnTop} onChange={(event) => setSettingsState({ ...settingsState, alwaysOnTop: event.target.checked })} /> Keep GridKin on top</label>
                <label><input type="checkbox" checked={settingsState.launchAtStartup} onChange={(event) => setSettingsState({ ...settingsState, launchAtStartup: event.target.checked })} /> Launch when I sign in</label>
              </div>
              <label className="field short-field">
                <span>Visible tracker limit</span>
                <select value={settingsState.visibleTrackerLimit} onChange={(event) => setSettingsState({ ...settingsState, visibleTrackerLimit: Number(event.target.value) })}>
                  <option value={4}>4 trackers</option>
                  <option value={5}>5 trackers</option>
                  <option value={6}>6 trackers</option>
                </select>
              </label>
            </section>
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setPanel(null)}>Cancel</button>
              <button className="primary" type="submit"><Check size={14} /> Save settings</button>
            </div>
          </form>
        </Modal>
      )}

      {panel === "manage" && (
        <Modal title="Manage trackers" eyebrow="CUSTOM TRACKERS" onClose={() => setPanel(null)} wide>
          <div className="manage-toolbar">
            <p>{trackers.length} active · {archivedTrackers.length} archived</p>
            <button className="primary small" type="button" onClick={() => void openTrackerEditor()}>
              <Plus size={14} /> Add tracker
            </button>
          </div>
          <div className="tracker-list">
            {trackers.map((tracker, index) => (
              <div className="tracker-row" key={tracker.id}>
                <i className={`tracker-marker marker-${tracker.colorKey}`} />
                <div className="tracker-row-copy">
                  <strong>{tracker.name}</strong>
                  <span>{INPUT_LABELS[tracker.inputType]} · {GOAL_LABELS[tracker.goalRule]}</span>
                </div>
                <div className="tracker-row-actions">
                  <button type="button" onClick={() => void moveTracker(tracker.id, -1)} disabled={index === 0} title="Move up"><ArrowUp size={13} /></button>
                  <button type="button" onClick={() => void moveTracker(tracker.id, 1)} disabled={index === trackers.length - 1} title="Move down"><ArrowDown size={13} /></button>
                  <button type="button" className={tracker.showInWidget ? "active" : ""} onClick={() => void toggleTrackerVisible(tracker)} title="Toggle widget visibility">{tracker.showInWidget ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                  <button type="button" className={settingsState.compactTrackerIds.includes(tracker.id) ? "favorite" : ""} onClick={() => void toggleFavorite(tracker)} title="Compact favorite"><Star size={13} /></button>
                  <button type="button" onClick={() => void openTrackerEditor(tracker)} title="Edit"><Pencil size={13} /></button>
                  <button type="button" onClick={() => void duplicateTracker(tracker)} title="Duplicate"><Copy size={13} /></button>
                  <button type="button" onClick={async () => { await archiveTracker(tracker.id, true); await refreshData(range.startDate, range.endDate); }} title="Archive"><Archive size={13} /></button>
                </div>
              </div>
            ))}
            {trackers.length === 0 && <p className="empty-copy">No custom trackers yet.</p>}
          </div>
          {archivedTrackers.length > 0 && (
            <>
              <h4 className="subheading">Archived</h4>
              <div className="tracker-list archived">
                {archivedTrackers.map((tracker) => (
                  <div className="tracker-row" key={tracker.id}>
                    <i className={`tracker-marker marker-${tracker.colorKey}`} />
                    <div className="tracker-row-copy"><strong>{tracker.name}</strong><span>Entries preserved</span></div>
                    <div className="tracker-row-actions">
                      <button type="button" onClick={async () => { await archiveTracker(tracker.id, false); await refreshData(range.startDate, range.endDate); }} title="Restore"><RotateCcw size={13} /></button>
                      <button type="button" className="danger" onClick={async () => { if (confirm(`Permanently delete “${tracker.name}” and all its entries?`)) { await deleteTracker(tracker.id); await refreshData(range.startDate, range.endDate); } }} title="Delete permanently"><Trash2 size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}
    </main>
  );
}
