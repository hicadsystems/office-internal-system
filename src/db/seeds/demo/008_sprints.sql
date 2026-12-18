-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- Sprints on Fleet Tracker (FLT, led by lead1, dev1 a member); every name and goal is invented. Dates are counted from
-- the day the seed runs, so the active sprint is always halfway through:
--   Sprint 1   closed: 21 to 8 days ago. Committed FLT-1, FLT-2, FLT-5 and FLT-6 (15 points); FLT-1 and FLT-2 done;
--              FLT-5 carried over to Sprint 2 and FLT-6 to the backlog. A snapshot a day, its done tasks and carryovers.
--   Sprint 2   active: 7 days ago to 6 days ahead. Committed FLT-3, FLT-4, FLT-5 and FLT-10 (21 points); FLT-10 done
--              four days ago. A snapshot a day up to yesterday (the daily job writes today's).
--   Sprint 3   planned: 7 to 20 days ahead, holding FLT-6 (moved there from the backlog).
--   Backlog    FLT-7 and FLT-11 (in no sprint and not done).
-- Points on most tasks (FLT-7 and the subtasks have none). Two tasks are added: FLT-10 (done in Sprint 2) and FLT-11 (in
-- the backlog). Greenfield Results has no sprint (the backlog page's empty state). Inserts only what is missing.

-- two more Fleet Tracker tasks
INSERT INTO tasks (project_id, number, title, description, task_type_id, status_id, priority_id, assignee_id, reporter_id, due_date, created_by, updated_by)
SELECT p.id, v.n, v.title, v.description, ty.id, st.id, pr.id, a.id, r.id, NULL, r.id, r.id
  FROM (
    SELECT 'FLT' AS prefix, 10 AS n, 'Map clustering for 140 trucks' AS title, 'Group the trucks on the map below zoom 9, with a count on each cluster.' AS description,
           'FEATURE' AS type, 'DONE' AS status, 'HIGH' AS priority, 'dev1' AS assignee, 'lead1' AS reporter
    UNION ALL SELECT 'FLT', 11, 'Export trips as CSV', 'The same columns as the Excel export, for the client''s own tools.', 'FEATURE', 'BACKLOG', 'LOW', NULL, 'lead1'
  ) v
  JOIN projects p ON p.task_prefix = v.prefix
  JOIN ref_task_type ty ON ty.code = v.type
  JOIN ref_task_status st ON st.code = v.status
  JOIN ref_task_priority pr ON pr.code = v.priority
  JOIN users r ON r.username = v.reporter
  LEFT JOIN users a ON a.username = v.assignee
 WHERE NOT EXISTS (SELECT 1 FROM tasks x WHERE x.project_id = p.id AND x.number = v.n);

UPDATE projects p
   SET p.task_counter = GREATEST(p.task_counter, (SELECT COALESCE(MAX(t.number), 0) FROM tasks t WHERE t.project_id = p.id))
 WHERE p.task_prefix = 'FLT';

-- the three sprints
INSERT INTO sprints (project_id, name, goal, start_date, end_date, status, committed_tasks, committed_points, closed_at, created_by, updated_by)
SELECT p.id, v.name, v.goal, DATE_ADD(CURRENT_DATE, INTERVAL v.s DAY), DATE_ADD(CURRENT_DATE, INTERVAL v.e DAY), v.status,
       v.ct, v.cp, IF(v.status = 'closed', DATE_ADD(DATE_ADD(CURRENT_DATE, INTERVAL v.e DAY), INTERVAL 17 HOUR), NULL), u.id, u.id
  FROM (
    SELECT 'Sprint 1' AS name, 'Trip history and the driver sign-in' AS goal, -21 AS s, -8 AS e, 'closed' AS status, 4 AS ct, 15 AS cp
    UNION ALL SELECT 'Sprint 2', 'The fuel report and map clustering', -7, 6, 'active', 4, 21
    UNION ALL SELECT 'Sprint 3', 'Nightly summaries and the Node upgrade', 7, 20, 'planned', NULL, NULL
  ) v
  JOIN projects p ON p.task_prefix = 'FLT'
  JOIN users u ON u.username = 'lead1'
 WHERE NOT EXISTS (SELECT 1 FROM sprints x WHERE x.project_id = p.id AND x.name = v.name);

-- points on most tasks (only where none is set)
UPDATE tasks t
  JOIN projects p ON p.id = t.project_id AND p.task_prefix = 'FLT'
  JOIN (
    SELECT 1 AS n, 3 AS pts UNION ALL SELECT 2, 5 UNION ALL SELECT 3, 8 UNION ALL SELECT 4, 3 UNION ALL SELECT 5, 5
    UNION ALL SELECT 6, 2 UNION ALL SELECT 10, 5 UNION ALL SELECT 11, 2
  ) v ON v.n = t.number
   SET t.estimate_points = v.pts
 WHERE t.estimate_points IS NULL;

UPDATE tasks t
  JOIN projects p ON p.id = t.project_id AND p.task_prefix = 'GFR'
  JOIN (SELECT 1 AS n, 5 AS pts UNION ALL SELECT 2, 3 UNION ALL SELECT 3, 2) v ON v.n = t.number
   SET t.estimate_points = v.pts
 WHERE t.estimate_points IS NULL;

-- each task's sprint (only where it has none): the done tasks of Sprint 1 stay in it; the rest are in Sprint 2 or 3
UPDATE tasks t
  JOIN projects p ON p.id = t.project_id AND p.task_prefix = 'FLT'
  JOIN (
    SELECT 1 AS n, 'Sprint 1' AS sprint UNION ALL SELECT 2, 'Sprint 1'
    UNION ALL SELECT 3, 'Sprint 2' UNION ALL SELECT 4, 'Sprint 2' UNION ALL SELECT 5, 'Sprint 2' UNION ALL SELECT 10, 'Sprint 2'
    UNION ALL SELECT 6, 'Sprint 3'
  ) v ON v.n = t.number
  JOIN sprints s ON s.project_id = p.id AND s.name = v.sprint
   SET t.sprint_id = s.id
 WHERE t.sprint_id IS NULL;

-- Sprint 1's closing record: the done tasks and the carryovers, as they were then
INSERT INTO sprint_done_tasks (sprint_id, task_id, title, assignee_id, points, created_by, updated_by)
SELECT s.id, t.id, t.title, t.assignee_id, v.pts, u.id, u.id
  FROM (SELECT 1 AS n, 3 AS pts UNION ALL SELECT 2, 5) v
  JOIN projects p ON p.task_prefix = 'FLT'
  JOIN sprints s ON s.project_id = p.id AND s.name = 'Sprint 1'
  JOIN tasks t ON t.project_id = p.id AND t.number = v.n
  JOIN users u ON u.username = 'lead1'
 WHERE NOT EXISTS (SELECT 1 FROM sprint_done_tasks x WHERE x.sprint_id = s.id AND x.task_id = t.id);

INSERT INTO sprint_carryovers (sprint_id, task_id, to_sprint_id, title, status_name, points, created_by, updated_by)
SELECT s.id, t.id, nx.id, t.title, 'To Do', v.pts, u.id, u.id
  FROM (SELECT 5 AS n, 5 AS pts, 'Sprint 2' AS dest UNION ALL SELECT 6, 2, NULL) v
  JOIN projects p ON p.task_prefix = 'FLT'
  JOIN sprints s ON s.project_id = p.id AND s.name = 'Sprint 1'
  JOIN tasks t ON t.project_id = p.id AND t.number = v.n
  JOIN users u ON u.username = 'lead1'
  LEFT JOIN sprints nx ON nx.project_id = p.id AND nx.name = v.dest
 WHERE NOT EXISTS (SELECT 1 FROM sprint_carryovers x WHERE x.sprint_id = s.id AND x.task_id = t.id);

-- a snapshot a day: Sprint 1 from its first day to its last (FLT-1 done on day 3, FLT-2 on day 7), Sprint 2 from its
-- first day to yesterday (FLT-10 done on day 3)
INSERT INTO sprint_snapshots (sprint_id, snapshot_date, open_tasks, done_tasks, open_points, done_points)
SELECT s.id, DATE_ADD(s.start_date, INTERVAL v.d DAY), v.ot, v.dt, v.op, v.dp
  FROM (
    SELECT 'Sprint 1' AS sprint, 0 AS d, 4 AS ot, 0 AS dt, 15 AS op, 0 AS dp
    UNION ALL SELECT 'Sprint 1', 1, 4, 0, 15, 0
    UNION ALL SELECT 'Sprint 1', 2, 4, 0, 15, 0
    UNION ALL SELECT 'Sprint 1', 3, 3, 1, 12, 3
    UNION ALL SELECT 'Sprint 1', 4, 3, 1, 12, 3
    UNION ALL SELECT 'Sprint 1', 5, 3, 1, 12, 3
    UNION ALL SELECT 'Sprint 1', 6, 3, 1, 12, 3
    UNION ALL SELECT 'Sprint 1', 7, 2, 2, 7, 8
    UNION ALL SELECT 'Sprint 1', 8, 2, 2, 7, 8
    UNION ALL SELECT 'Sprint 1', 9, 2, 2, 7, 8
    UNION ALL SELECT 'Sprint 1', 10, 2, 2, 7, 8
    UNION ALL SELECT 'Sprint 1', 11, 2, 2, 7, 8
    UNION ALL SELECT 'Sprint 1', 12, 2, 2, 7, 8
    UNION ALL SELECT 'Sprint 1', 13, 2, 2, 7, 8
    UNION ALL SELECT 'Sprint 2', 0, 4, 0, 21, 0
    UNION ALL SELECT 'Sprint 2', 1, 4, 0, 21, 0
    UNION ALL SELECT 'Sprint 2', 2, 4, 0, 21, 0
    UNION ALL SELECT 'Sprint 2', 3, 3, 1, 16, 5
    UNION ALL SELECT 'Sprint 2', 4, 3, 1, 16, 5
    UNION ALL SELECT 'Sprint 2', 5, 3, 1, 16, 5
    UNION ALL SELECT 'Sprint 2', 6, 3, 1, 16, 5
  ) v
  JOIN projects p ON p.task_prefix = 'FLT'
  JOIN sprints s ON s.project_id = p.id AND s.name = v.sprint
 WHERE NOT EXISTS (SELECT 1 FROM sprint_snapshots x WHERE x.sprint_id = s.id AND x.snapshot_date = DATE_ADD(s.start_date, INTERVAL v.d DAY));
