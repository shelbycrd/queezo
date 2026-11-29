# Queezo Product Requirements

Queezo is a student workspace for studying, planning classes, managing deadlines, calculating grades, and timing focus sessions. Its primary audience is students who need a place to manage recurring classes and one-off academic work alongside their study tools.

| App | What students can do |
| --- | --- |
| Flashcards | Build decks, study in Classic or Multiple-Choice, and review with friends in Study Rooms. |
| GWA Calculator | Calculate a grade average weighted by course units. |
| Pomodoro | Run focus and break timers and keep a local task queue. |
| Class Schedule | Save weekly meetings, see the next class on Home, and restore earlier timetables. |
| Deadline Tracker | Track academic work with due dates, reminders, and completion history. |

## App 5 — Deadline Tracker

Students can add assignments, quizzes, examinations, projects, presentations, and other deadlines. A deadline can reference a subject from Class Schedule and use an optional description, a priority, and a due time. A date without a time is due at 11:59 PM in the chosen time zone.

- Open `/deadlines` from the main navigation. Start in List view and remember the last selected List or Calendar view on the device for the signed-in account.
- Filter by subject, type, priority, or status. The monthly calendar groups deadlines by their entered date. Selecting a day shows all matching deadlines for that day across result pages.
- Mark work Pending, In Progress, or Completed. Unfinished deadlines show urgency from the current time. Completed History retains the original due date, completion date, and late indicator. Students can filter, sort, reopen, or explicitly delete completed work.
- Link to an existing Class Schedule subject for its current name and color. When the subject is removed, the deadline remains available.
- Show the four most urgent unfinished deadlines on Home. Remind students in the existing Notifications panel, with configurable defaults, per-deadline overrides, and an account-wide switch.
- Reminder checks run while Queezo is open and when students return. A recent missed reminder can appear after sign-in or reconnect. Browser push and background delivery are outside V1.

The feature supports keyboard operation and responsive layouts. See [Deadline Tracker architecture](docs/architecture/02-architecture-and-components.md#deadline-tracker) for API, storage, and reminder semantics.
