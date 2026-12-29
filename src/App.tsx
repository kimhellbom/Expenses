import { useCallback, useState } from "react";
import { StoreProvider, useStore } from "./store";
import { TabBar, type Tab } from "./components/TabBar";
import { AddExpense } from "./screens/AddExpense";
import { History } from "./screens/History";
import { Stats } from "./screens/Stats";
import { Settings } from "./screens/Settings";
import { ReviewCaptures } from "./screens/ReviewCaptures";
import { Toast, type ToastData } from "./components/Toast";
import { deleteExpense, saveExpense } from "./db";
import { formatMoney } from "./format";
import type { Expense } from "./types";

function Shell() {
  const [tab, setTab] = useState<Tab>("add");
  const [reviewing, setReviewing] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  // An expense whose save was undone, handed back to the Add form.
  const [draft, setDraft] = useState<Expense>();
  const { ready, categories, reload } = useStore();
  const dismissToast = useCallback(() => setToast(null), []);

  if (!ready) {
    return (
      <div className="loading">
        <span className="loading-mark">£</span>
      </div>
    );
  }

  const openReview = () => setReviewing(true);

  function changeTab(next: Tab) {
    setReviewing(false);
    setDraft(undefined);
    // On Add the toast would cover the controls at the bottom.
    if (next === "add") setToast(null);
    setTab(next);
  }

  const describe = (e: Expense) => {
    const name = categories.find((c) => c.id === e.categoryId)?.name ?? "expense";
    return `${formatMoney(e.originalAmount, e.originalCurrency)} ${name}`;
  };

  function handleSaved(saved: Expense) {
    changeTab("history");
    setToast({
      message: `${describe(saved)} added`,
      onUndo: async () => {
        await deleteExpense(saved.id);
        await reload();
        setReviewing(false);
        setDraft(saved);
        setTab("add");
      },
    });
  }

  function handleDeleted(deleted: Expense) {
    setToast({
      message: `${describe(deleted)} deleted`,
      onUndo: async () => {
        await saveExpense(deleted);
        await reload();
      },
    });
  }

  return (
    <div className="app">
      <main className="screen">
        {reviewing ? (
          <ReviewCaptures onDone={() => setReviewing(false)} />
        ) : (
          <>
            {tab === "add" && <AddExpense draft={draft} onSaved={handleSaved} />}
            {tab === "history" && <History onReview={openReview} onDeleted={handleDeleted} />}
            {tab === "stats" && <Stats />}
            {tab === "settings" && <Settings onReview={openReview} />}
          </>
        )}
      </main>
      {toast && <Toast toast={toast} onDismiss={dismissToast} />}
      <TabBar active={tab} onChange={changeTab} />
    </div>
  );
}

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
