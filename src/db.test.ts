import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  exportBackup,
  FX_CACHE_KEY,
  getExpenses,
  getPending,
  importBackup,
  importInbox,
  resolvePending,
  saveExpense,
  setMeta,
  type Backup,
} from "./db";

const BACKUP: Backup = {
  app: "expense-tracker",
  version: 1,
  exportedAt: "2026-01-01T00:00:00.000Z",
  categories: [{ id: "lunch", name: "Lunch", emoji: "🍱", order: 0, archived: false }],
  expenses: [
    {
      id: "e1",
      amountGBP: 85,
      originalAmount: 100,
      originalCurrency: "EUR",
      fxRate: 1.1765,
      categoryId: "lunch",
      note: "",
      date: "2026-01-01",
      createdAt: 1,
    },
  ],
};

beforeEach(async () => {
  await setMeta(FX_CACHE_KEY, undefined);
  await setMeta("capturePending", undefined);
  await setMeta("captureCapturedKeys", undefined);
  await importBackup(BACKUP);
});

describe("importBackup", () => {
  const [expense] = BACKUP.expenses;
  it.each([
    ["missing categories", { ...BACKUP, categories: undefined }],
    ["empty categories", { ...BACKUP, categories: [] }],
    ["a category without an id", { ...BACKUP, categories: [{ name: "Lunch" }] }],
    ["an expense without an id", { ...BACKUP, expenses: [{ ...expense, id: undefined }] }],
    ["an expense without an amount", { ...BACKUP, expenses: [{ ...expense, amountGBP: null }] }],
  ])("rejects %s and leaves existing data intact", async (_name, bad) => {
    await expect(importBackup(bad as unknown as Backup)).rejects.toThrow("Not a valid");
    const after = await exportBackup();
    expect(after.categories).toEqual(BACKUP.categories);
    expect(after.expenses).toEqual(BACKUP.expenses);
  });
});

describe("importInbox", () => {
  it("doesn't overwrite an edited capture when the inbox is re-imported after a restore", async () => {
    const lines = ["1756590300000|PRET|£5.00 with card"];
    await importInbox(lines);
    const [item] = await getPending();
    await resolvePending(item.fingerprint, "lunch", true);
    const captured = (await getExpenses()).find((e) => e.merchant === "PRET")!;
    // Older versions also dropped these two fields on edit.
    const edited = { ...captured, amountGBP: 6, originalAmount: 6, merchant: undefined, source: undefined };
    await saveExpense(edited);

    await setMeta("captureCapturedKeys", undefined); // not part of a backup
    expect(await importInbox(lines)).toMatchObject({ added: 0, pending: 0, duplicates: 1 });
    expect((await getExpenses()).find((e) => e.id === edited.id)?.amountGBP).toBe(6);
  });
});

describe("resolvePending", () => {
  it("keeps a foreign capture pending until a rate is available", async () => {
    await importInbox(["1756590300000|MIGROS|₺1.000,00 with card"]);
    const [item] = await getPending();

    await expect(resolvePending(item.fingerprint, "lunch", true)).rejects.toThrow("No TRY rate");
    expect(await getPending()).toHaveLength(1);
    expect(await getExpenses()).toEqual(BACKUP.expenses);

    await setMeta(FX_CACHE_KEY, { base: "GBP", date: "2026-01-01", rates: { TRY: 40 }, fetchedAt: 0 });
    await resolvePending(item.fingerprint, "lunch", true);
    expect(await getPending()).toHaveLength(0);
    const saved = (await getExpenses()).find((e) => e.merchant === "MIGROS");
    expect(saved).toMatchObject({ amountGBP: 25, originalAmount: 1000, fxRate: 40 });
  });
});
