import { useMemo, useRef, useState } from "react";
import { useStore } from "../store";
import { CURRENCIES, CURRENCY_SYMBOL, type Currency, type Expense } from "../types";
import { convertToGBP, rateFor, round2 } from "../fx";
import { newId, saveExpense } from "../db";
import { formatMoney, todayISO } from "../format";
import { frequentCategories } from "../stats";
import { CategoryGrid } from "./CategoryGrid";
import { DateNoteRow } from "./DateNoteRow";
import { AmountKeypad, amountToPence, penceToAmount } from "./AmountKeypad";

// Taps landing this soon after a step appears belong to the previous step (e.g.
// a double-tap on "Next"); ignore them, since one category tap saves.
const STEP_GUARD_MS = 350;

// Shared form for creating and editing an expense. Computes and stores the
// canonical GBP amount, keeping the original amount/currency/rate for reference.
export function ExpenseForm({
  initial,
  draft,
  onDone,
  onCancel,
}: {
  /** Expense being edited. Absent = the two-step Add flow. */
  initial?: Expense;
  /** An undone expense to pick up again in the Add flow, at the category step. */
  draft?: Expense;
  onDone: (saved: Expense) => void;
  onCancel?: () => void;
}) {
  const seed = initial ?? draft;
  const { categories, expenses, fxCache, fxStatus, reload, online } = useStore();

  // Amount is held as a raw pence-digit string driven by the keypad.
  const [digits, setDigits] = useState(
    seed ? amountToPence(seed.originalAmount) : "",
  );
  const [currency, setCurrency] = useState<Currency>(
    seed?.originalCurrency ?? "GBP",
  );
  const [categoryId, setCategoryId] = useState<string | null>(
    initial?.categoryId ?? null,
  );
  // null = "today", resolved at save time so a form left open overnight stays right.
  const [pickedDate, setPickedDate] = useState<string | null>(seed?.date ?? null);
  const date = pickedDate ?? todayISO();
  const [note, setNote] = useState(seed?.note ?? "");

  // Two-step entry on the Add screen: amount first (thumb-reachable keypad),
  // then a category tap, which saves.
  const [step, setStep] = useState<"amount" | "category">(draft ? "category" : "amount");
  const stepShownAt = useRef(Date.now());
  const saving = useRef(false);
  // Editing: the amount and category pickers stay folded until tapped.
  const [open, setOpen] = useState<"amount" | "category" | null>(null);
  const frequent = useMemo(
    () => frequentCategories(expenses, categories),
    [expenses, categories],
  );

  // Rate = units of `currency` per 1 GBP. Editable so the user can override
  // when offline or paying at a known rate. Editing keeps the rate the expense
  // was saved with, so its GBP value doesn't drift with today's rate.
  const cacheRate = rateFor(currency, fxCache);
  // Foreign rows at rate 1 were captured by older versions with no rate: ignore it.
  const savedRate =
    seed?.originalCurrency === currency && seed.fxRate !== 1 ? seed.fxRate : undefined;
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
  const amountValid = Number.isFinite(gbp);

  async function save(categoryId: string | null) {
    if (!amountValid || !categoryId || saving.current) return;
    saving.current = true;
    const expense: Expense = {
      ...initial, // keeps merchant + source on auto-captured rows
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
    try {
      await saveExpense(expense);
      await reload();
      onDone(expense);
    } finally {
      saving.current = false;
    }
  }

  function goTo(next: "amount" | "category") {
    stepShownAt.current = Date.now();
    setStep(next);
  }

  function saveOnTap(id: string) {
    if (Date.now() - stepShownAt.current < STEP_GUARD_MS) return;
    void save(id);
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

  const dateNoteRow = (
    <DateNoteRow date={date} note={note} onDate={setPickedDate} onNote={setNote} />
  );
  const amountText = formatMoney(penceToAmount(digits), currency);
  const gbpText = needsRate && amountValid ? ` · ${formatMoney(gbp, "GBP")}` : "";

  // ---- Two-step Add flow (amount → category) ----
  if (!initial) {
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
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-primary add-cta"
                  disabled={!amountValid}
                  onClick={() => goTo("category")}
                >
                  Next →
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="add-summary">
                <button
                  type="button"
                  className="add-back"
                  onClick={() => goTo("amount")}
                  aria-label="Back to amount"
                >
                  ← {amountText}
                  {gbpText}
                </button>
                <span className="muted">Tap a category to save</span>
              </div>
              {/* Spacer pushes everything else into the lower, thumb-reachable half. */}
              <div className="add-spacer" />
              {dateNoteRow}
              <CategoryGrid categories={categories} selectedId={null} onSelect={saveOnTap} />
              {frequent.length === 3 && (
                <div className="cat-frequent" role="group" aria-label="Most used">
                  {frequent.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="cat-chip"
                      onClick={() => saveOnTap(c.id)}
                    >
                      <span aria-hidden>{c.emoji}</span>
                      <span className="cat-chip-name">{c.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // ---- Editing: everything folded to one line each, actions pinned ----
  const category = categories.find((c) => c.id === categoryId);
  const toggle = (section: "amount" | "category") =>
    setOpen((cur) => (cur === section ? null : section));

  return (
    <div className="add-flow edit-flow">
      <div className="add-spacer" />
      <button
        type="button"
        className="edit-row"
        aria-expanded={open === "amount"}
        onClick={() => toggle("amount")}
      >
        <span className="field-label">Amount</span>
        <span className="edit-value">
          {amountText}
          {gbpText}
        </span>
      </button>
      {open === "amount" && (
        <div className="amount-block">
          {currencyToggle}
          <AmountKeypad digits={digits} currency={currency} onChange={setDigits} />
          {fxLine}
        </div>
      )}
      <button
        type="button"
        className="edit-row"
        aria-expanded={open === "category"}
        onClick={() => toggle("category")}
      >
        <span className="field-label">Category</span>
        <span className="edit-value">
          {category ? `${category.emoji} ${category.name}` : "Choose…"}
        </span>
      </button>
      {open === "category" && (
        <CategoryGrid
          categories={categories}
          selectedId={categoryId}
          onSelect={(id) => {
            setCategoryId(id);
            setOpen(null);
          }}
        />
      )}
      {dateNoteRow}
      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!amountValid || !categoryId}
          onClick={() => save(categoryId)}
        >
          Save changes
        </button>
      </div>
    </div>
  );
}
