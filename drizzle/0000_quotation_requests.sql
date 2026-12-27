CREATE TABLE quotation_requests (
  id TEXT PRIMARY KEY NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  city TEXT NOT NULL,
  spaces TEXT NOT NULL,
  budget TEXT NOT NULL,
  amount_inr INTEGER CHECK (amount_inr IS NULL OR amount_inr > 0),
  start_time TEXT NOT NULL,
  notes TEXT NOT NULL,
  designs TEXT NOT NULL
);
