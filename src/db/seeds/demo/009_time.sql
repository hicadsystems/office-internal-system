-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- Two weeks of time for the demo people on the demo projects (every note invented), counted back from the day the seed
-- runs and kept to the working days (Monday to Friday), so My Time always has this week and last week:
--   dev1    Fleet Tracker (a member): the fuel report, the receipts bug and map clustering, billable; sprint
--           ceremonies not billable. A timer running on FLT-3 since 85 minutes before the seed ran.
--   lead1   Fleet Tracker and Greenfield Results (the lead of both): reviews and client calls, billable and not.
--   dev2    Payroll Migration (the lead): mapping the old tables, billable.
-- The demo administrator has none: the skeleton walkthrough removes that account to prove production seeding, and an
-- entry would hold it (an administrator logs on any project, as the time walkthrough shows).
-- No entry is in the future and no day passes 24 hours. None is on an invoice (billing, WP11, sets invoice_id).
-- Inserts only what is missing: an entry is the same person, project, day and note.
INSERT INTO time_entries (user_id, project_id, task_id, work_date, minutes, note, billable, created_by, updated_by)
SELECT u.id, p.id, t.id, DATE_SUB(CURRENT_DATE, INTERVAL v.ago DAY), v.minutes, v.note, v.billable, u.id, u.id
  FROM (
    SELECT 'dev1' AS who, 'FLT' AS prefix, 3 AS task_n, 1 AS ago, 210 AS minutes, 1 AS billable, 'Fuel query and the depot index' AS note
    UNION ALL SELECT 'dev1', 'FLT', 9, 1, 120, 1, 'Cost per kilometre chart'
    UNION ALL SELECT 'dev1', 'FLT', NULL, 1, 30, 0, 'Daily stand-up'
    UNION ALL SELECT 'dev1', 'FLT', 3, 2, 240, 1, 'Report page and totals'
    UNION ALL SELECT 'dev1', 'FLT', 5, 2, 90, 1, 'Resize receipts on the phone'
    UNION ALL SELECT 'dev1', 'FLT', NULL, 2, 30, 0, 'Daily stand-up'
    UNION ALL SELECT 'dev1', 'FLT', 5, 3, 180, 1, 'Receipt upload limits and tests'
    UNION ALL SELECT 'dev1', 'FLT', 10, 3, 150, 1, 'Map clustering below zoom 9'
    UNION ALL SELECT 'dev1', 'FLT', 10, 4, 270, 1, 'Cluster counts and the legend'
    UNION ALL SELECT 'dev1', 'FLT', NULL, 4, 60, 0, 'Sprint planning'
    UNION ALL SELECT 'dev1', 'FLT', 8, 7, 200, 1, 'Fuel price table per depot'
    UNION ALL SELECT 'dev1', 'FLT', 3, 8, 230, 1, 'Fuel report: the first query'
    UNION ALL SELECT 'dev1', 'FLT', 2, 9, 165, 1, 'Driver sign-in with the staff portal'
    UNION ALL SELECT 'dev1', 'FLT', NULL, 10, 45, 0, 'Sprint review'
    UNION ALL SELECT 'dev1', 'FLT', 1, 11, 255, 1, 'Trip history export'
    UNION ALL SELECT 'dev1', 'FLT', 1, 12, 180, 1, 'Trip export: one sheet per truck'
    UNION ALL SELECT 'lead1', 'FLT', 4, 1, 90, 1, 'Review of the clustering change'
    UNION ALL SELECT 'lead1', 'GFR', 1, 1, 240, 1, 'Report card layout against the printed card'
    UNION ALL SELECT 'lead1', 'FLT', NULL, 2, 60, 1, 'Client call: month-end fuel claims'
    UNION ALL SELECT 'lead1', 'GFR', 2, 2, 180, 1, 'Term results import: the old columns'
    UNION ALL SELECT 'lead1', 'FLT', NULL, 3, 45, 0, 'Sprint planning'
    UNION ALL SELECT 'lead1', 'GFR', 1, 3, 210, 1, 'Report card PDF'
    UNION ALL SELECT 'lead1', 'GFR', 3, 8, 150, 1, 'Campus filter on the results page'
    UNION ALL SELECT 'lead1', 'FLT', 6, 9, 75, 0, 'Node 22 upgrade plan'
    UNION ALL SELECT 'lead1', 'GFR', NULL, 10, 60, 1, 'Client call with the three campuses'
    UNION ALL SELECT 'lead1', 'FLT', 2, 11, 120, 1, 'Driver sign-in review'
    UNION ALL SELECT 'dev2', 'PAY', 1, 1, 300, 1, 'Map the Access payroll tables'
    UNION ALL SELECT 'dev2', 'PAY', 2, 2, 60, 1, 'Payslip samples from payroll'
    UNION ALL SELECT 'dev2', 'PAY', 1, 3, 240, 1, 'Allowance tables and their codes'
    UNION ALL SELECT 'dev2', 'PAY', NULL, 8, 90, 0, 'Kick-off notes'
    UNION ALL SELECT 'dev2', 'PAY', 1, 9, 210, 1, 'Employee table mapping'
  ) v
  JOIN users u ON u.username = v.who
  JOIN projects p ON p.task_prefix = v.prefix AND p.deleted_at IS NULL
  LEFT JOIN tasks t ON t.project_id = p.id AND t.number = v.task_n AND t.deleted_at IS NULL
 WHERE WEEKDAY(DATE_SUB(CURRENT_DATE, INTERVAL v.ago DAY)) < 5
   AND NOT EXISTS (
     SELECT 1 FROM time_entries x
      WHERE x.user_id = u.id AND x.project_id = p.id AND x.note = v.note
        AND x.work_date = DATE_SUB(CURRENT_DATE, INTERVAL v.ago DAY)
   );

-- dev1's running timer, on FLT-3 (one a person: INSERT IGNORE on the person's unique row)
INSERT IGNORE INTO time_timers (user_id, project_id, task_id, note, started_at, created_by, updated_by)
SELECT u.id, p.id, t.id, 'Fuel report filters', UTC_TIMESTAMP() - INTERVAL 85 MINUTE, u.id, u.id
  FROM users u
  JOIN projects p ON p.task_prefix = 'FLT' AND p.deleted_at IS NULL
  JOIN tasks t ON t.project_id = p.id AND t.number = 3
 WHERE u.username = 'dev1';
