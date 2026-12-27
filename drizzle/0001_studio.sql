CREATE TABLE studio_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL,
  data TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE traffic (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  event TEXT NOT NULL,
  source TEXT NOT NULL,
  location TEXT NOT NULL,
  browser TEXT NOT NULL,
  device TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX traffic_created ON traffic (created);
--> statement-breakpoint
CREATE INDEX traffic_kind ON traffic (event,created);
--> statement-breakpoint
CREATE INDEX quotation_time ON quotation_requests (received_at);
--> statement-breakpoint
ALTER TABLE quotation_requests ADD COLUMN stage TEXT NOT NULL DEFAULT 'New';
--> statement-breakpoint
ALTER TABLE quotation_requests ADD COLUMN mail_status TEXT NOT NULL DEFAULT 'Not sent';
--> statement-breakpoint
ALTER TABLE quotation_requests ADD COLUMN wa_status TEXT NOT NULL DEFAULT 'Not sent';
--> statement-breakpoint
ALTER TABLE quotation_requests ADD COLUMN mail_date TEXT;
--> statement-breakpoint
ALTER TABLE quotation_requests ADD COLUMN wa_date TEXT;
