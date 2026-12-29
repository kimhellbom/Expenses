import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Expense } from "../types";
import { ExpenseForm } from "./ExpenseForm";

vi.mock("../store", () => ({
  useStore: () => ({
    categories: [],
    expenses: [],
    fxCache: { base: "GBP", date: "2026-12-01", rates: { EUR: 1.1364 }, fetchedAt: 0 },
    fxStatus: "ok",
    online: true,
  }),
}));

it("edits a foreign expense at its saved rate, not today's", () => {
  const saved: Expense = {
    id: "e1",
    amountGBP: 85,
    originalAmount: 100,
    originalCurrency: "EUR",
    fxRate: 1.1765,
    categoryId: "lunch",
    note: "",
    date: "2026-01-01",
    createdAt: 1,
  };
  const html = renderToStaticMarkup(<ExpenseForm initial={saved} onDone={() => {}} />);
  // The amount section is folded, so the GBP value shows in its summary line.
  expect(html).toContain("€100.00 · £85.00");
});
