import { useMemo, useState } from "react";
import { useStore } from "../store";
import { CURRENCIES, CURRENCY_SYMBOL, type Currency, type Expense } from "../types";
import { convertToGBP, rateFor, round2 } from "../fx";
import { newId, saveExpense } from "../db";
import { todayISO } from "../format";
import { CategoryGrid } from "./CategoryGrid";
import { AmountKeypad, amountToPence, penceToAmount } from "./AmountKeypad";

// Shared form for creating and editing an expense. Computes and stores the
// canonical GBP amount, keeping the original amount/currency/rate for reference.
export function ExpenseForm({
  initial,
  onDone,
  onCancel,
  floating = false,
}: {
  initial?: Expense;
  onDone: () => void;
  onCancel?: () => void;
  /** Render the primary action as an always-visible floating button (Add screen). */
  floating?: boolean;
}) {
  const { categories, fxCache, fxStatus, reload, online } = useStore();

  // Amount is held as a raw pence-digit string driven by the keypad.
  const [digits, setDigits] = useState(
    initial ? amountToPence(initial.originalAmount) : "",
  );
  const [currency, setCurrency] = useState<Currency>(
    initial?.originalCurrency ?? "GBP",
  );
  const [categoryId, setCategoryId] = useState<string | null>(
    initial?.categoryId ?? null,
  );
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [note, setNote] = useState(initial?.note ?? "");

  // Two-step entry on the Add screen: amount first (thumb-reachable keypad),
  // then category. Editing keeps the single all-in-one form.
  const [step, setStep] = useState<"amount" | "category">("amount");
  const amountEntered = digits !== "";

  // Rate = units of `currency` per 1 GBP. Editable so the user can override
  // when offline or paying at a known rate. Editing keeps the rate the expense
  // was saved with, so its GBP value doesn't drift with today's rate.
  const cacheRate = rateFor(currency, fxCache);
  const savedRate = initial?.originalCurrency === currency ? initial.fxRate : undefined;
  const [rateOverride, setRateOverride] = useState<string>("");
  const effectiveRate =
    currency === "GBP"
      ? 1
      : rateOverride.trim() !== ""
        ? Number(rateOverride)
        : (savedRate ?? cacheRate ?? NaN);

  const numericAmount = penceToAmount(digits);
  const gbp = useMemo(
    () =>
      Number.isFinite(numericAmount) && numericAmount > 0
        ? convertToGBP(numericAmount, currency, effectiveRate)
        : NaN,
    [numericAmount, currency, effectiveRate],
  );

  const needsRate = currency !== "GBP";
  const rateKnown = currency === "GBP" || Number.isFinite(effectiveRate);
  const canSave =
    !!categoryId &&
    Number.isFinite(numericAmount) &&
    numericAmount > 0 &&
    Number.isFinite(gbp);

  async function handleSave() {
    if (!canSave || !categoryId) return;
    const expense: Expense = {
      id: initial?.id ?? newId(),
      amountGBP: gbp,
      originalAmount: round2(numericAmount),
      originalCurrency: currency,
      fxRate: currency === "GBP" ? 1 : effectiveRate,
      categoryId,
      note: note.trim(),
      date,
      createdAt: initial?.createdAt ?? Date.now(),
    };
    await saveExpense(expense);
    await reload();
    onDone();
  }

  const currencyToggle = (
    <div className="currency-toggle">
      {CURRENCIES.map((c) => (
        <button
          key={c}
          type="button"
          className={`cur-btn ${currency === c ? "cur-btn-active" : ""}`}
          onClick={() => {
            setCurrency(c);
            setRateOverride("");
          }}
        >
          {CURRENCY_SYMBOL[c]} {c}
        </button>
      ))}
    </div>
  );

  const fxLine = needsRate ? (
    <div className="fx-line">
      {rateKnown ? (
        <span className="fx-converted">
          ≈ {Number.isFinite(gbp) ? `£${gbp.toFixed(2)}` : "—"} GBP
        </span>
      ) : (
        <span className="fx-warn">
          {fxStatus === "loading"
            ? `Fetching ${currency} rate…`
            : `No ${currency} rate ${online ? "available" : "(offline)"} — enter one below.`}
        </span>
      )}
      <details className="fx-details">
        <summary>
          rate: 1 GBP = {Number.isFinite(effectiveRate) ? effectiveRate : "?"} {currency}
          {effectiveRate === savedRate
            ? " (saved rate)"
            : effectiveRate === cacheRate && fxCache?.date
              ? ` (ECB ${fxCache.date})`
              : ""}
        </summary>
        <label className="fx-override">
          Override rate (1 GBP =)
          <input
            inputMode="decimal"
            placeholder={cacheRate ? String(cacheRate) : `${currency} per GBP`}
            value={rateOverride}
            onChange={(e) =>
              setRateOverride(e.target.value.replace(/[^0-9.]/g, ""))
            }
          />
          {currency}
        </label>
      </details>
    </div>
  ) : null;

  const detailsFields = (
    <details className="add-details">
      <summary>Date &amp; note (optional)</summary>
      <label className="field">
        <span className="field-label">Date</span>
        <input
          type="date"
          value={date}
          max={todayISO()}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="field-label">Note</span>
        <input
          type="text"
          placeholder="e.g. lunch with Sam"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
    </details>
  );

  // ---- Two-step Add flow (amount → category) ----
  if (floating) {
    return (
      <div className="add-flow">
        <div className="add-step" key={step}>
          {step === "amount" ? (
            <>
              {currencyToggle}
              <div className="add-spacer" />
              <div className="add-panel">
                <AmountKeypad digits={digits} currency={currency} onChange={setDigits} />
                {fxLine}
              </div>
              <button
                type="button"
                className="btn btn-primary add-cta"
                disabled={!amountEntered}
                onClick={() => setStep("category")}
              >
                Next →
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="add-back"
                onClick={() => setStep("amount")}
                aria-label="Back to amount"
              >
                ← {CURRENCY_SYMBOL[currency]}
                {penceToAmount(digits).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
                {needsRate && Number.isFinite(gbp) ? ` · £${gbp.toFixed(2)}` : ""}
              </button>
              {detailsFields}
              {/* Spacer pushes the grid + CTA into the lower, thumb-reachable half. */}
              <div className="add-spacer" />
              <CategoryGrid
                categories={categories}
                selectedId={categoryId}
                onSelect={setCategoryId}
              />
              <button
                type="button"
                className="btn btn-primary add-cta"
                disabled={!canSave}
                onClick={handleSave}
              >
                <span aria-hidden>✓ </span>Add expense
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---- Single-page form (editing an existing expense) ----
  return (
    <div className="form">
      <div className="amount-block">
        {currencyToggle}
        <AmountKeypad digits={digits} currency={currency} onChange={setDigits} />
        {fxLine}
      </div>

      <label className="field-label">Category</label>
      <CategoryGrid
        categories={categories}
        selectedId={categoryId}
        onSelect={setCategoryId}
      />

      <div className="row">
        <label className="field">
          <span className="field-label">Date</span>
          <input
            type="date"
            value={date}
            max={todayISO()}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>

      <label className="field">
        <span className="field-label">Note</span>
        <input
          type="text"
          placeholder="e.g. lunch with Sam"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canSave}
          onClick={handleSave}
        >
          {initial ? "Save changes" : "Add expense"}
        </button>
      </div>
    </div>
  );
}
