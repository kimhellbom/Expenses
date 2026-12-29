import { useStore } from "../store";
import { ExpenseForm } from "../components/ExpenseForm";
import type { Expense } from "../types";

export function AddExpense({
  draft,
  onSaved,
}: {
  draft?: Expense;
  onSaved: (saved: Expense) => void;
}) {
  const { online, fxCache } = useStore();
  return (
    <div className="add-screen">
      <header className="add-head">
        <h1>Add</h1>
        {!online && <span className="net-dot net-off">offline</span>}
      </header>
      {!online && (
        <p className="banner add-banner">
          Offline — expenses still save to this device.
          {fxCache ? ` Using cached rates from ${fxCache.date}.` : ""}
        </p>
      )}
      <ExpenseForm draft={draft} onDone={onSaved} />
    </div>
  );
}
