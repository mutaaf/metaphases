import { vi } from "vitest";

// 0148 bounce 1: `data/settled-days.json` holds real settled days, and the worker serves them before any stub. Tests
// that build Oct–Nov days from made-up feed answers would see real rows instead, so every test starts with an empty
// copy (a mutable object: tests/unit/settledDays0148.test.ts fills it). The real file is checked from disk.
vi.mock("../../data/settled-days.json", () => ({ default: { _readme: "", days: {} } }));
