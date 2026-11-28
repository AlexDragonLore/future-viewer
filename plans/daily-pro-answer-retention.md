# Daily Pro answer retention

Clear the interpretation of readings older than each currently active subscriber's newest 50 questions. Rank all their readings by creation time and ID, including unanswered questions. Keep the question, cards, history flags and model metadata. Use the application's subscription status and expiry at the time of each run.

## QA / verification

Exercise the production query against disposable PostgreSQL 17 with multiple owners, an unanswered recent question, a timestamp tie at the boundary, guests, inactive and expired subscriptions, a repeat run and a subsequent question. Validate the systemd units on the target. Before and after the first run compare question IDs and text, protected answers, counts and allocated bytes for the database and the readings relation including indexes and TOAST.

## Deploy

Push the maintenance files to origin/main. Install only the SQL and the service/timer from the tested commit on the Future Viewer PostgreSQL host. Run systemctl start future-viewer-pro-answer-retention.service for the initial cleanup. Verify it before running VACUUM (FULL, ANALYZE) public.readings once with a short lock timeout. Enable the daily 04:00 Europe/Moscow timer and verify its next run, Compose services and the public health endpoint.

From the verified maintenance files on the host, install the SQL and units with:

```sh
sudo install -D -m 0644 cleanup.sql /usr/local/share/future-viewer/pro-answer-retention/cleanup.sql
sudo install -m 0644 future-viewer-pro-answer-retention.service future-viewer-pro-answer-retention.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start future-viewer-pro-answer-retention.service
```

After verifying the first cleanup and completing the one-time compaction, use
`sudo systemctl enable --now future-viewer-pro-answer-retention.timer`. The unit
reads database connection settings inside the existing Compose PostgreSQL container.
