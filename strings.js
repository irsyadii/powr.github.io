// @ts-check
/** All user-visible strings. English. Interpolated strings are whole-sentence functions so a translator
 * can reorder words; plurals go through Intl.PluralRules. */

const pr = new Intl.PluralRules('en');
/** @param {number} n @param {string} one @param {string} other */
const plural = (n, one, other) => (pr.select(n) === 'one' ? one : other);

export const S = {
  appName: 'POWR',
  // tabs
  tabHistory: 'History', tabWorkout: 'Workout', tabExercises: 'Exercises', tabProfile: 'Profile',
  back: 'Back', close: 'Close', cancel: 'Cancel', save: 'Save', done: 'Done', delete: 'Delete', edit: 'Edit',
  undo: 'Undo', more: 'More options', next: 'Next', apply: 'Apply', add: 'Add', create: 'Create', rename: 'Rename',
  yes: 'Yes', no: 'No', none: 'None', off: 'Off', on: 'On', search: 'Search', clear: 'Clear', retry: 'Try again',
  loadMore: 'Load more',

  // first run
  welcomeTitle: 'Set up POWR',
  welcomeLead: 'Three quick choices. You can change them later in Settings.',
  stepOf: (/** @type {number} */ a, /** @type {number} */ b) => `Step ${a} of ${b}`,
  skip: 'Skip', continue: 'Continue', finishSetup: 'Start using POWR',
  units: 'Units', weekStartsOn: 'Week starts on', monday: 'Monday', sunday: 'Sunday', saturday: 'Saturday',
  defaultRest: 'Default rest timer', barWeight: 'Bar weight',
  offlineReadiness: 'Offline readiness',
  iosInstallTitle: 'Install before you log',
  iosInstallSteps: ['Tap the Share button in Safari.', 'Choose “Add to Home Screen”.', 'Open POWR from the Home Screen icon.'],
  iosSeparate: 'Data in a Safari tab and data in the installed app are stored separately. Log real workouts only in the installed app.',
  androidInstall: 'Open the browser menu and choose “Install app” or “Add to Home screen”, then open POWR from its icon.',
  installedOk: 'Running as an installed app.',
  notSecure: 'This page is not served over HTTPS, so it cannot work offline. See the README for supported hosting.',

  // history
  historyTitle: 'History',
  historyEmpty: 'Your finished workouts appear here.',
  startEmpty: 'Start Empty Workout',
  prBadge: (/** @type {number} */ n) => `${n} ${plural(n, 'PR', 'PRs')}`,
  setsCount: (/** @type {number} */ n) => `${n} ${plural(n, 'set', 'sets')}`,
  workoutDetail: 'Workout',
  repeatWorkout: 'Repeat workout', saveAsRoutine: 'Save as routine', deleteWorkout: 'Delete workout',
  deleteWorkoutQ: 'Delete this workout?', deleteWorkoutBody: 'This cannot be undone. Records are recalculated.',
  workoutDeleted: 'Workout deleted', editWorkout: 'Edit workout', saveChanges: 'Save changes', discardChanges: 'Discard changes',
  workoutUpdated: 'Workout updated', notes: 'Notes', tags: 'Tags', tagsHint: 'Separate tags with commas',

  // workout tab
  workoutTitle: 'Workout', routines: 'Routines', newRoutine: 'New Routine', newFolder: 'New folder', folders: 'Folders', folder: 'Folder',
  noFolder: 'No folder', start: 'Start', lastPerformed: (/** @type {string} */ d) => `Last performed ${d}`, neverPerformed: 'Not performed yet',
  routinesEmpty: 'Create a routine with New Routine, or open a past workout in History and choose “Save as routine”.',
  duplicate: 'Duplicate', moveToFolder: 'Move to folder', deleteRoutineQ: 'Delete this routine?', deleteRoutineBody: 'Past workouts are kept.',
  folderName: 'Folder name', deleteFolderQ: 'Delete this folder?', deleteFolderBody: 'Its routines move to “No folder”.',
  manageFolders: 'Manage folders', moveUp: 'Move up', moveDown: 'Move down',
  workoutInProgress: 'A workout is already in progress.', resume: 'Resume',
  copySuffix: ' (copy)',

  // active
  minimise: 'Minimise workout', finish: 'Finish', renameWorkout: 'Workout name', elapsed: 'Elapsed',
  addExercise: 'Add Exercise', cancelWorkout: 'Cancel Workout', addSet: 'Add set',
  cancelWorkoutQ: 'Cancel this workout?', cancelWorkoutBody: 'All sets logged in this workout will be discarded.',
  discardWorkout: 'Discard workout', keepWorkout: 'Keep workout',
  colSet: 'Set', colPrevious: 'Previous', colReps: 'Reps', colTime: 'Time', colDone: 'Done',
  restLabel: (/** @type {string} */ t) => `Rest ${t}`, restOff: 'Rest Off', restTimer: 'Rest Timer',
  exNotes: 'Notes', addNote: 'Add note', supersetWithNext: 'Superset with next', removeSuperset: 'Remove from superset',
  superset: 'Superset', warmupCalc: 'Warm-up calculator', plateCalc: 'Plate calculator', replace: 'Replace exercise',
  removeExercise: 'Remove exercise', exerciseRemoved: 'Exercise removed',
  setOptions: 'Set options', setType: 'Set type', normalSet: 'Normal', warmupSet: 'W – Warm up set', dropSet: 'D – Dropset', failureSet: 'F – Failure set',
  rpe: 'RPE', deleteSet: 'Delete set', setDeleted: 'Set deleted',
  completeSet: (/** @type {number} */ n) => `Complete set ${n}`, uncompleteSet: (/** @type {number} */ n) => `Mark set ${n} not done`,
  setLabel: (/** @type {string} */ ex, /** @type {number} */ n) => `${ex}, set ${n}`,
  previousCopy: 'Copy previous values',
  needReps: 'Enter reps first.', needRepsFailure: 'A failure set needs at least 1 completed rep.',
  needTime: 'Enter a time first.', needDistance: 'Enter a distance or time first.',
  restFinished: 'Rest finished', restFinishedAgo: (/** @type {string} */ t) => `Rest finished ${t} ago`,
  skipRest: 'Skip', restMinus: 'Subtract 15 seconds', restPlus: 'Add 15 seconds',
  wakeLockNotice: 'Keep the screen on to hear the rest timer.',
  workoutBar: 'Return to workout',
  prToast: 'NEW PR',
  emptyWorkoutHint: 'Add an exercise to start logging.',
  replaceTitle: 'Replace exercise',
  previousNone: 'No previous',
  kbDone: 'Done', kbNext: 'Next', kbMinus: (/** @type {string} */ s) => `Decrease by ${s}`, kbPlus: (/** @type {string} */ s) => `Increase by ${s}`,

  // finish
  setsNotCompleted: (/** @type {number} */ n) => `${n} ${plural(n, 'set', 'sets')} not completed`,
  completeThem: 'Complete them', discardUnchecked: 'Discard unchecked sets', keepEditing: 'Keep editing',
  needOneSet: 'Complete at least one set to save the workout.',
  saveWorkoutTitle: 'Save workout', workoutName: 'Workout name', volume: 'Volume', setsDone: 'Sets done',
  duration: 'Duration', durationHint: 'h:mm:ss or minutes', startTime: 'Start date and time', saveWorkout: 'Save workout',
  updateRoutine: 'Update routine', updateRoutineHint: 'Exercises or set counts changed. Save them to the routine too.',
  invalidDuration: 'Enter a duration like 1:05:00.',
  saving: 'Saving…', saved: 'Saved',
  summaryTitle: 'Workout saved', workoutNumber: (/** @type {number} */ n) => `Workout #${n}`,
  streakWeeks: (/** @type {number} */ n) => `${n}-week streak`,
  weeksShort: (/** @type {number} */ n) => `${n} ${plural(n, 'week', 'weeks')}`,
  prHighlights: 'Personal records', noPrs: 'No new records this time.',

  // exercises
  exercisesTitle: 'Exercises', searchExercises: 'Search exercises', muscle: 'Muscle', equipment: 'Equipment',
  sortAZ: 'A–Z', sortRecent: 'Recent', allMuscles: 'All muscles', allEquipment: 'All equipment',
  createExercise: 'Create exercise', editExercise: 'Edit exercise', exerciseName: 'Name', exerciseType: 'Type',
  primaryMuscle: 'Primary muscle', secondaryMuscles: 'Secondary muscles', defaultRestFor: 'Default rest',
  useAppDefault: 'App default', duplicateName: 'An exercise with this name already exists.', nameRequired: 'Enter a name.',
  noResults: 'No exercises match.', custom: 'Custom', archive: 'Hide exercise', unarchive: 'Show exercise', archived: 'Hidden',
  showHidden: 'Show hidden', selectExercises: 'Add exercises', addN: (/** @type {number} */ n) => `Add ${n}`,
  chartsTab: 'Charts', historyTab: 'History', recordsTab: 'Records', notesTab: 'Notes',
  heaviestWeight: 'Heaviest weight', best1rm: 'Best 1RM', sessionVolume: 'Session volume', totalReps: 'Total reps',
  setRecords: 'Set records', repsCol: 'Reps', bestWeight: 'Best weight', noHistory: 'No sessions logged yet.',
  notesPlaceholder: 'Cues, seat settings, grip…',
  range: { '1M': '1M', '3M': '3M', '6M': '6M', '1Y': '1Y', All: 'All' },
  chartTable: 'Chart data',

  types: /** @type {Record<string,string>} */ ({
    weight_reps: 'Weight and reps', bodyweight_reps: 'Bodyweight reps', weighted_bodyweight: 'Weighted bodyweight',
    assisted_bodyweight: 'Assisted bodyweight', duration: 'Duration', distance_duration: 'Distance and time',
  }),
  prKinds: /** @type {Record<string,string>} */ ({
    heaviest: 'Heaviest weight', e1rm: 'Best 1RM', setVolume: 'Best set volume', sessionVolume: 'Best session volume',
    mostReps: 'Best set', sessionReps: 'Most session reps', longestTime: 'Longest time', longestDistance: 'Longest distance',
  }),
  bestPace: 'Best pace',

  // profile
  profileTitle: 'Profile', workouts: 'Workouts', currentStreak: 'Streak', lastBackup: 'Last backup', never: 'Never',
  backupOverdue: 'Back up now', stats: 'Stats', period: { '7': '7 d', '30': '30 d', '90': '90 d', all: 'All' },
  perWeek: 'Workouts per week', weeklyVolume: 'Weekly volume', setsPerMuscle: 'Sets per muscle group', totalTime: 'Total time',
  calendar: 'Calendar', prevMonth: 'Previous month', nextMonth: 'Next month', noWorkoutsDay: 'No workouts on this day.',
  measurements: 'Body measurements', bodyweight: 'Body weight', waist: 'Waist', addEntry: 'Add entry', date: 'Date', value: 'Value',
  deleteEntryQ: 'Delete this entry?', settings: 'Settings', noData: 'Nothing logged in this period.',

  // settings
  settingsTitle: 'Settings', secWorkouts: 'Workouts', secSounds: 'Sounds', secData: 'Data', secOffline: 'Offline status', secAbout: 'About',
  rpeToggle: 'Log RPE per set', plateInventory: 'Plate inventory', plateInventoryHint: 'Plate sizes you can load, separated by commas.',
  warmupPreset: 'Warm-up preset', warmupPresetHint: 'One step per line: “bar × 10” or “50% × 5”.', keyboardSteps: 'Keyboard step sizes',
  weightStep: 'Weight step', repsStep: 'Reps step',
  timerSound: 'Timer Sound', timerVolume: 'Timer Volume', checkSetVolume: 'Check Set volume', livePrVolume: 'Live Personal Record volume',
  vol: /** @type {Record<string,string>} */ ({ high: 'High', normal: 'Normal', low: 'Low', off: 'Off' }),
  tones: /** @type {Record<string,string>} */ ({ bell: 'Bell', beep: 'Beep', pulse: 'Pulse' }),
  preview: 'Play',
  exportJson: 'Export backup (JSON)', exportCsv: 'Export sets (CSV)', importBackup: 'Import backup',
  storageStatus: 'Storage', persistent: 'Persistent storage', requestPersist: 'Request persistent storage',
  persistGranted: 'Granted. The browser will not clear this data under storage pressure.',
  persistDenied: 'Not granted. The browser decides this automatically; installing the app and using it regularly helps.',
  restoreSnapshot: 'Restore data from before the last import', snapshotTaken: (/** @type {string} */ d) => `Snapshot taken ${d}`,
  noSnapshot: 'No pre-import snapshot.', restoreQ: 'Replace all current data with the pre-import snapshot?',
  restored: 'Data restored', originWarning: 'Your data is stored for this exact web address. If the app moves to another address, export here and import there.',
  importChoose: 'Choose a POWR backup file (.json).', importFound: 'Backup contents', merge: 'Merge', replaceAll: 'Replace all',
  mergeHint: 'Merge keeps your data and adds or updates items from the file (newer edits win).',
  replaceHint: 'Replace deletes everything on this device and loads the file.',
  replaceQ: 'Delete all data on this device and replace it with the backup?', importDone: 'Import complete',
  importFailed: (/** @type {string} */ e) => `Import failed: ${e}`,
  exported: 'Backup created', exportFailed: 'Export failed',
  backupReminder: 'Back up your workouts. Data lives only on this phone.', backupNow: 'Back up', dismiss: 'Dismiss',
  saveFailed: 'Could not save — export your data now', exportNow: 'Export now',
  readOnlyTitle: 'Storage is unavailable',
  readOnlyBody: 'POWR could not open on-device storage. This happens in some private-browsing modes or when storage is blocked. You can look around, but nothing will be saved.',
  continueReadOnly: 'Continue without saving',
  updateReady: 'Update ready', updateApply: 'Reload', updateDeferred: 'Update ready. It will apply after you save this workout.',
  // offline status
  secureContext: 'Secure context', swState: 'Service worker', swScope: 'Scope', cacheName: 'Cache', cacheFiles: 'Cached files',
  standalone: 'Installed (standalone)', storageUsage: 'Storage used', buildVersion: 'App build', lastUpdateCheck: 'Last update check',
  recentErrors: 'Recent errors', noErrors: 'No errors recorded.', clearErrors: 'Clear errors', repair: 'Repair',
  filesIncomplete: 'Offline files incomplete', filesOk: 'All offline files cached', checkUpdate: 'Check for update',
  notSupported: 'Not supported', unknown: 'Unknown',
  // about
  version: 'Version', howCalculated: 'How numbers are calculated', licences: 'Licences', recovery: 'Recovery',
  calcText: [
    'Weights are stored in kilograms without rounding and converted only for display (rounded to 0.01).',
    'Volume: weight × reps, summed over completed sets of weight-and-reps and weighted-bodyweight exercises. Warm-up sets are excluded.',
    'Records count completed sets only. Warm-up sets never count; drop and failure sets do. A record must beat the previous best (a tie is not a record). The first session of an exercise sets the baseline.',
    'Assisted bodyweight exercises have no weight-based records. Cardio tracks longest distance and longest time; pace is shown but is not a record.',
    'Streak: consecutive calendar weeks with at least one workout, counted up to this week or last week.',
    'Plate calculator: the heaviest load at or below the target that your plates can make, using the largest plates first.',
    'Warm-up calculator: empty bar × 10, then 50 % × 5, 70 % × 3, 85 % × 1 of the working weight, each rounded to the nearest loadable weight.',
    'These are POWR’s own rules. They are not taken from any other app.',
  ],
  // recovery
  recoveryTitle: 'Recovery',
  recoveryBody: 'If POWR is stuck on an old or broken version, this removes the offline app files and the service worker. Your workout data is kept. Reload afterwards while online.',
  recoveryAction: 'Unregister service worker and clear app caches (your workout data is kept)',
  recoveryDone: 'Service worker removed and caches cleared. Reload while online.',
  reload: 'Reload',
  // errors
  genericError: 'Something went wrong.',
  notFound: 'Not found.',
};

/** @param {number} n @param {string} one @param {string} other */
export { plural };
