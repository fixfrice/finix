// UI-only state (selected month, filters, active account, etc.) goes here as Zustand
// stores. Money data is never mirrored into a store — it's read from SQLite via
// db/client.ts, which stays the single source of truth.
export {};
