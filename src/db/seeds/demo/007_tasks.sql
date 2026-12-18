-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- Tasks on the demo projects (every title and comment is invented), in every status category (To Do, In Progress,
-- Done), with subtasks, comments with a mention, one task overdue and one due tomorrow (the daily job tasks.due finds
-- them). Due dates are counted from the day the seed runs, so the overdue task stays overdue:
--   Fleet Tracker (FLT)        lead1 (lead), dev1 (member): seven tasks, FLT-3 with two subtasks (FLT-8, FLT-9);
--                              FLT-5 overdue (dev1), FLT-4 due tomorrow (lead1); comments on FLT-3 and FLT-5
--   Greenfield Results (GFR)   lead1: three tasks
--   Payroll Migration (PAY)    dev2: two tasks
-- The demo administrator is on no task (the skeleton walkthrough removes that account). Inserts only what is missing
-- (by project and number), then moves each project's task counter up to its highest number, so the next task takes the
-- next key.

INSERT INTO tasks (project_id, number, title, description, task_type_id, status_id, priority_id, assignee_id, reporter_id, due_date, created_by, updated_by)
SELECT p.id, v.n, v.title, v.description, ty.id, st.id, pr.id, a.id, r.id,
       IF(v.due IS NULL, NULL, DATE_ADD(CURRENT_DATE, INTERVAL v.due DAY)), r.id, r.id
  FROM (
    SELECT 'FLT' AS prefix, 1 AS n, 'Trip history export to Excel' AS title, 'One sheet per truck, a row per trip, with distance and fuel.' AS description,
           'FEATURE' AS type, 'DONE' AS status, 'NORMAL' AS priority, 'dev1' AS assignee, 'lead1' AS reporter, -20 AS due
    UNION ALL SELECT 'FLT', 2, 'Driver app sign-in with staff portal accounts', 'Drivers use the Lagoon Staff Portal account they already have.', 'FEATURE', 'DONE', 'HIGH', 'lead1', 'lead1', -10
    UNION ALL SELECT 'FLT', 3, 'Fuel report: cost per kilometre by truck', 'A monthly report of fuel cost per kilometre for each truck, with the depot average beside it.', 'FEATURE', 'IN_PROGRESS', 'HIGH', 'dev1', 'lead1', 2
    UNION ALL SELECT 'FLT', 4, 'Map markers overlap at low zoom', 'Cluster the markers below zoom 9.', 'BUG', 'IN_REVIEW', 'NORMAL', 'lead1', 'dev1', 1
    UNION ALL SELECT 'FLT', 5, 'Drivers cannot upload receipts over 5 MB', 'Phone photos of receipts are often 6 to 8 MB. Resize on the phone before upload.', 'BUG', 'TODO', 'URGENT', 'dev1', 'lead1', -2
    UNION ALL SELECT 'FLT', 6, 'Upgrade Node to 22 on vps-lagos-01', NULL, 'CHORE', 'TODO', 'NORMAL', 'lead1', 'lead1', 8
    UNION ALL SELECT 'FLT', 7, 'Nightly trip summary e-mail', 'One e-mail to the operations manager at 06:00 with yesterday''s trips.', 'FEATURE', 'BACKLOG', 'LOW', NULL, 'dev1', NULL
    UNION ALL SELECT 'GFR', 1, 'Report card PDF layout', 'Match the printed card the schools use today.', 'FEATURE', 'IN_PROGRESS', 'NORMAL', 'lead1', 'lead1', 5
    UNION ALL SELECT 'GFR', 2, 'Term results import from the old system', NULL, 'SUPPORT', 'TODO', 'HIGH', 'lead1', 'lead1', 12
    UNION ALL SELECT 'GFR', 3, 'Campus filter on the results page', NULL, 'FEATURE', 'DONE', 'NORMAL', 'lead1', 'lead1', NULL
    UNION ALL SELECT 'PAY', 1, 'Map the Access payroll tables to the new schema', NULL, 'CHORE', 'BACKLOG', 'NORMAL', 'dev2', 'dev2', NULL
    UNION ALL SELECT 'PAY', 2, 'Sample payslip from the old system', 'Ask payroll for three payslips with every kind of allowance.', 'SUPPORT', 'TODO', 'LOW', 'dev2', 'dev2', 20
  ) v
  JOIN projects p ON p.task_prefix = v.prefix
  JOIN ref_task_type ty ON ty.code = v.type
  JOIN ref_task_status st ON st.code = v.status
  JOIN ref_task_priority pr ON pr.code = v.priority
  JOIN users r ON r.username = v.reporter
  LEFT JOIN users a ON a.username = v.assignee
 WHERE NOT EXISTS (SELECT 1 FROM tasks x WHERE x.project_id = p.id AND x.number = v.n);

-- FLT-3's subtasks (one level deep)
INSERT INTO tasks (project_id, number, title, description, task_type_id, status_id, priority_id, assignee_id, reporter_id, due_date, parent_id, created_by, updated_by)
SELECT p.id, v.n, v.title, NULL, ty.id, st.id, pr.id, a.id, r.id, NULL, parent.id, r.id, r.id
  FROM (
    SELECT 'FLT' AS prefix, 8 AS n, 3 AS parent_n, 'Fuel price table per depot' AS title, 'FEATURE' AS type, 'DONE' AS status, 'dev1' AS assignee
    UNION ALL SELECT 'FLT', 9, 3, 'Cost per kilometre query and chart', 'FEATURE', 'IN_PROGRESS', 'dev1'
  ) v
  JOIN projects p ON p.task_prefix = v.prefix
  JOIN tasks parent ON parent.project_id = p.id AND parent.number = v.parent_n
  JOIN ref_task_type ty ON ty.code = v.type
  JOIN ref_task_status st ON st.code = v.status
  JOIN ref_task_priority pr ON pr.code = 'NORMAL'
  JOIN users r ON r.username = 'lead1'
  JOIN users a ON a.username = v.assignee
 WHERE NOT EXISTS (SELECT 1 FROM tasks x WHERE x.project_id = p.id AND x.number = v.n);

-- the next task of each demo project takes the next key
UPDATE projects p
   SET p.task_counter = GREATEST(p.task_counter, (SELECT COALESCE(MAX(t.number), 0) FROM tasks t WHERE t.project_id = p.id))
 WHERE p.task_prefix IN ('FLT', 'GFR', 'PAY');

-- comments, one with a mention
INSERT INTO task_comments (task_id, author_id, body, created_by, updated_by)
SELECT t.id, u.id, v.body, u.id, u.id
  FROM (
    SELECT 'FLT' AS prefix, 3 AS n, 'lead1' AS author, 'Use the depot fuel prices, not the national average.' AS body
    UNION ALL SELECT 'FLT', 3, 'dev1', '@lead1 the trips table is slow on a year of data. I added an index on truck and date; can you check the plan?'
    UNION ALL SELECT 'FLT', 5, 'lead1', '@dev1 the client says this blocks the month-end fuel claims. Please take it first.'
  ) v
  JOIN projects p ON p.task_prefix = v.prefix
  JOIN tasks t ON t.project_id = p.id AND t.number = v.n
  JOIN users u ON u.username = v.author
 WHERE NOT EXISTS (SELECT 1 FROM task_comments c WHERE c.task_id = t.id AND c.body = v.body);
