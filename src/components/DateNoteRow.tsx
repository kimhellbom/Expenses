import { friendlyDate, todayISO, yesterdayISO } from "../format";

// One compact row: Today / Yesterday shortcuts, a picker for any other date,
// and the note. Kept to a single line so it can sit within thumb reach.
export function DateNoteRow({
  date,
  note,
  onDate,
  onNote,
}: {
  date: string;
  note: string;
  onDate: (iso: string) => void;
  onNote: (note: string) => void;
}) {
  const today = todayISO();
  const yesterday = yesterdayISO();
  const custom = date !== today && date !== yesterday;
  return (
    <div className="date-note">
      <button
        type="button"
        className={`date-chip ${date === today ? "date-chip-active" : ""}`}
        aria-pressed={date === today}
        onClick={() => onDate(today)}
      >
        Today
      </button>
      <button
        type="button"
        className={`date-chip ${date === yesterday ? "date-chip-active" : ""}`}
        aria-pressed={date === yesterday}
        onClick={() => onDate(yesterday)}
      >
        Yesterday
      </button>
      {/* The native input lies invisibly over the chip, so a tap opens the picker. */}
      <span className={`date-chip date-pick ${custom ? "date-chip-active" : ""}`}>
        {custom ? (
          friendlyDate(date).replace(/^\S+ /, "")
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden>
            <rect x="4" y="5" width="16" height="16" rx="2" />
            <path d="M4 10h16M8 3v4M16 3v4" />
          </svg>
        )}
        <input
          type="date"
          aria-label="Pick another date"
          value={date}
          max={today}
          // The picker's "Clear" yields "", which isn't a valid expense date.
          onChange={(e) => e.target.value && onDate(e.target.value)}
        />
      </span>
      <input
        type="text"
        className="note-input"
        aria-label="Note (optional)"
        placeholder="Add note"
        enterKeyHint="done"
        value={note}
        onChange={(e) => onNote(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </div>
  );
}
