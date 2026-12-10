import { vi } from "vitest";

// 0148 bounce 1: `data/settled-days.json` holds real settled days, and the worker serves them before any stub. Tests
// that build Oct–Nov days from made-up feed answers would see real rows instead, so every test starts with an empty
// copy (a mutable object: tests/unit/settledDays0148.test.ts fills it). The real file is checked from disk.
vi.mock("../../data/settled-days.json", () => ({ default: { _readme: "", days: {} } }));

// 0158 bounce 2: likewise `data/est-snapshots.json` (the committed pre-report bars): every test starts with none, and
// tests/unit/estSnapshots0158.test.ts fills it. The real file is validated from disk.
vi.mock("../../data/est-snapshots.json", () => ({ default: { _readme: "", days: {} } }));
