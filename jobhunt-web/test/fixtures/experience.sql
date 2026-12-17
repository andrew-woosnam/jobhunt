-- Fictional notebook for disposable local previews only.
INSERT INTO candidate_employments (id, employer, role, start_date, end_date, context) VALUES
(1, 'Alder Signal', 'Platform engineer', '2023-09', NULL,
 'The platform team maintained a shared telemetry service for three groups testing weather sensors. Field stations uploaded readings over intermittent radio links.'),
(2, 'Alder Signal', 'Systems engineer', '2021', '2023-08',
 'The field group assembled prototype sensor kits for short deployments.'),
(3, 'Mallow Works', 'Software developer', '2018-03', '2020', '');

INSERT INTO candidate_experiences (id, employment_id, title, summary, details, tags, caveats, status, sources) VALUES
('AS-007', 1, 'Recovering delayed sensor readings',
 'Designed a replay path that let field stations catch up after an outage without counting the same observation twice.',
 '## Where readings went missing
A station buffered observations while offline. If the connection dropped during an upload, the station could not tell which readings had reached storage. Retrying the whole file produced duplicate points on the daily chart.

I traced a sample across the radio gateway, the ingestion log and the chart query. The gateway assigned a new request ID to each retry, so deduplicating requests alone could never catch repeated readings.

## A stable identity for each observation
I paired the station identifier with a boot counter and a sequence number. This let stations reset their local sequence on restart while keeping old batches safe to resend.

- Persist the boot counter before accepting samples.
- Write the observation and its receipt in a single transaction.
- Acknowledge only the contiguous range of committed sequence numbers.

### Testing a broken connection
The field team supplied packet captures. I wrote a deterministic replay harness with checkpoints around the commit and acknowledgement boundaries.

1. Load a fixed trace with gaps and out-of-order packets.
2. Disconnect after a commit and before the station receives its receipt.
3. Replay the buffered file twice and compare both the row count and the distribution of timestamps with the original trace.

## What changed
On the test bench, median recovery time fell from 14 minutes to about 9 minutes across twelve paired runs. The duplicate count stayed at zero in those runs. The sample was too small to estimate the tail of the distribution.

## Open question
How should the service distinguish a replaced controller that reuses a station identifier and starts its boot counter at zero?',
 '["Telemetry","Idempotency","SQLite"]',
 'The timing covers bench tests only. Do not extrapolate to the fleet or claim sole credit for the firmware changes.',
 'verified', '- Lab notebook, run series B (synthetic)
- Replay design review, appendix 3 (synthetic)'),
('AS-012', 1, 'Tracing radio dropouts', 'Added a diagnostic view for field trials.',
 'Compared signal strength against missing sequence numbers. The team used the plot to choose a second antenna position.',
 '["Diagnostics"]', 'Trial notes omit the final antenna placement.', 'needs-detail', 'Trial notes, page 4 (synthetic)'),
('AS-002', 2, 'Calibrating a field kit', '', 'Documented the calibration procedure for a portable humidity reference.',
 '["Instrumentation"]', '', 'verified', ''),
('MW-03', 3, 'Importing legacy labels', 'Preserved literal markup in the catalog.',
 '## Input sample
<img src=x onerror="alert(1)"> & <script>alert(2)</script>

- Keep <b>raw text</b> unchanged.', '["Parsing"]', 'Example <em>only</em>.', 'verified', '<a href="https://example.invalid">Sample export</a>');

INSERT INTO candidate_experiences (id, employment_id, title) VALUES ('MW-01', 3, 'Catalog handoff');
INSERT INTO candidate_experiences (id, employment_id, title, archived_at)
VALUES ('MW-00', 3, 'Retired notebook entry', '2025-01-20T09:00:00Z');
