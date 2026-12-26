-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- Servers, environments on several projects, their deployments and domains (every name, address and URL is invented;
-- the addresses are from the documentation ranges). The dates are counted from the day the seed first runs, so the
-- pills and the reminders always have something to show:
--   khb.example          expires in 5 days (inside the 7-day reminder)
--   greenfield.example   expires in 24 days (inside the 30-day reminder); its SSL is renewed by hand, in 40 days
--   apexrealty.example   expired 14 days ago, used by nothing
--   cp-shared-old        renews in 3 days; vps-lagos-02 in 17; cp-shared-01 in 20
-- Inserts only what is missing (servers and domains by name, environments by project and URL, deployments by
-- environment and version).

INSERT INTO servers (name, provider_id, address, os, renewal_date, notes)
SELECT v.name, sp.id, v.address, v.os, DATE_ADD(CURDATE(), INTERVAL v.days DAY), v.notes FROM (
  SELECT 'cp-shared-01' AS name, 'Whogohost' AS provider, 'https://cp1.host.example:2083' AS address, 'CloudLinux 8 (cPanel)' AS os, 20 AS days, 'Shared hosting: most client websites.' AS notes
  UNION ALL SELECT 'vps-lagos-01', 'Contabo', '203.0.113.21', 'Ubuntu 24.04', 49, 'Node apps behind Nginx.'
  UNION ALL SELECT 'vps-lagos-02', 'Contabo', '203.0.113.22', 'Ubuntu 22.04', 17, 'Staging for everything.'
  UNION ALL SELECT 'win-iis-01', 'Azure', '198.51.100.40', 'Windows Server 2022', 198, '.NET apps for the Health Board.'
  UNION ALL SELECT 'cp-shared-old', 'Whogohost', 'https://cp0.host.example:2083', 'CentOS 7 (cPanel)', 3, 'Being emptied: move what is left before renewal.'
) v JOIN ref_server_provider sp ON sp.name = v.provider
WHERE NOT EXISTS (SELECT 1 FROM servers s WHERE s.name = v.name);

INSERT INTO environments (project_id, environment_type_id, url, server_id, lifecycle, notes)
SELECT p.id, t.id, v.url, s.id, v.lifecycle, v.notes FROM (
  SELECT 'Fleet Tracker' AS project, 'LIVE' AS type, 'https://fleet.lagoon.example' AS url, 'vps-lagos-01' AS server, 'active' AS lifecycle, NULL AS notes
  UNION ALL SELECT 'Fleet Tracker', 'STAGING', 'https://staging-fleet.hicad.example', 'vps-lagos-02', 'active', 'Client QA signs off here.'
  UNION ALL SELECT 'Greenfield Results', 'STAGING', 'https://staging-gfr.hicad.example', 'vps-lagos-02', 'active', NULL
  UNION ALL SELECT 'Greenfield Results', 'LIVE', 'https://results.greenfield.example', 'cp-shared-01', 'active', NULL
  UNION ALL SELECT 'Payroll Migration', 'DEV', 'https://dev-pay.hicad.example', 'vps-lagos-02', 'active', NULL
  UNION ALL SELECT 'Health Board Website', 'LIVE', 'https://www.khb.example', 'win-iis-01', 'active', NULL
  UNION ALL SELECT 'Lagoon Staff Portal', 'LIVE', 'https://staff.lagoon.example', 'vps-lagos-01', 'decommissioned', 'Replaced by the Fleet Tracker sign-in.'
  UNION ALL SELECT 'Old Payroll (Access)', 'LIVE', 'https://payroll.hicad.example', 'cp-shared-old', 'decommissioned', 'The Access front end, shared from the old file server.'
) v
JOIN projects p ON p.name = v.project AND p.deleted_at IS NULL
JOIN ref_environment_type t ON t.code = v.type
JOIN servers s ON s.name = v.server
WHERE NOT EXISTS (SELECT 1 FROM environments e WHERE e.project_id = p.id AND e.url = v.url);

INSERT INTO deployments (environment_id, version, deployed_at, deployed_by, deployment_status_id, notes)
SELECT e.id, v.version, DATE_SUB(UTC_TIMESTAMP(), INTERVAL v.hours HOUR), u.id, st.id, v.notes FROM (
  SELECT 'https://fleet.lagoon.example' AS url, 'v2.14.0 (a1c9e3f)' AS version, 30 AS hours, 'lead1' AS username, 'OK' AS status, 'Fuel report and map clustering.' AS notes
  UNION ALL SELECT 'https://fleet.lagoon.example', 'v2.13.2 (77d01aa)', 380, 'dev1', 'OK', 'Hotfix: trip totals.'
  UNION ALL SELECT 'https://fleet.lagoon.example', 'v2.13.1 (5e2b119)', 400, 'dev1', 'ROLLED_BACK', 'Rolled back: slow trip query.'
  UNION ALL SELECT 'https://staging-fleet.hicad.example', 'v2.15.0-rc1 (c03be71)', 6, 'dev1', 'OK', NULL
  UNION ALL SELECT 'https://staging-gfr.hicad.example', 'v0.9.0 (9a8b7c6)', 50, 'lead1', 'OK', 'Ready for client QA.'
  UNION ALL SELECT 'https://www.khb.example', 'v1.2.0 (1f2e3d4)', 300, 'dev2', 'FAILED', 'IIS app pool did not start; v1.1.3 still live.'
  UNION ALL SELECT 'https://www.khb.example', 'v1.1.3 (aa11bb2)', 700, 'dev2', 'OK', NULL
  UNION ALL SELECT 'https://staff.lagoon.example', 'v1.4.2', 4800, 'dev2', 'OK', 'Last release before the portal was retired.'
) v
JOIN environments e ON e.url = v.url
JOIN users u ON u.username = v.username
JOIN ref_deployment_status st ON st.code = v.status
WHERE NOT EXISTS (SELECT 1 FROM deployments d WHERE d.environment_id = e.id AND d.version = v.version);

INSERT INTO domains (name, registrar_id, expiry_date, auto_renew, ssl_expiry_date)
SELECT v.name, rg.id, DATE_ADD(CURDATE(), INTERVAL v.days DAY), v.auto_renew,
       IF(v.ssl_days IS NULL, NULL, DATE_ADD(CURDATE(), INTERVAL v.ssl_days DAY)) FROM (
  SELECT 'lagoon.example' AS name, 'Qservers' AS registrar, 110 AS days, 1 AS auto_renew, NULL AS ssl_days
  UNION ALL SELECT 'khb.example', 'Whogohost', 5, 0, NULL
  UNION ALL SELECT 'greenfield.example', 'Whogohost', 24, 0, 40
  UNION ALL SELECT 'hicad.example', 'Namecheap', 279, 1, NULL
  UNION ALL SELECT 'apexrealty.example', 'GoDaddy', -14, 0, NULL
) v JOIN ref_registrar rg ON rg.name = v.registrar
WHERE NOT EXISTS (SELECT 1 FROM domains d WHERE d.name = v.name);

INSERT IGNORE INTO domain_environments (domain_id, environment_id)
SELECT d.id, e.id FROM (
  SELECT 'lagoon.example' AS domain, 'https://fleet.lagoon.example' AS url
  UNION ALL SELECT 'lagoon.example', 'https://staff.lagoon.example'
  UNION ALL SELECT 'khb.example', 'https://www.khb.example'
  UNION ALL SELECT 'greenfield.example', 'https://results.greenfield.example'
  UNION ALL SELECT 'hicad.example', 'https://staging-fleet.hicad.example'
  UNION ALL SELECT 'hicad.example', 'https://staging-gfr.hicad.example'
  UNION ALL SELECT 'hicad.example', 'https://dev-pay.hicad.example'
  UNION ALL SELECT 'hicad.example', 'https://payroll.hicad.example'
) v
JOIN domains d ON d.name = v.domain
JOIN environments e ON e.url = v.url;
