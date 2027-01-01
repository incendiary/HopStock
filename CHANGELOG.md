# Changelog

## 3.0.0

### Breaking changes

- Docker Compose now requires `HOPSTOCK_TOKEN`. Put it in a `.env` file beside `docker-compose.yml`.
- Without a token, HopStock listens on this machine only and answers only to loopback host names, even when `HOST` is set.
- Cross-site browser requests that change data are refused.
- Lending an item that is already on loan returns 409.
- Node.js 22.22.2 or later in the 22 line, 24.15.0 or later in the 24 line, or 26 is required.
- `/api/stats`: `valueSummary.total_value` is replaced by `totals`, one total per currency.
- A backup interval above 596 hours stops the server at start-up.
- The licence is now PolyForm Noncommercial 1.0.0.

### Other changes

- Backups can be restored, and a failed backup is reported (see "Backup and restore" in the README).
- CSV import accepts values that span several lines.
- Names, dates, prices and other input are checked before they are stored.
- Value totals are price times quantity, kept separate per currency.
- Receipt scanning is fixed.
- Failed actions in the app now show an error, and several form and list faults are fixed.
- New `TRUST_PROXY` setting for use behind a reverse proxy.
- Container images are published only for version tags, after CI passes.
