-- =====================================================================
-- Indexing Strategies and Query Optimization in NagrikVoice (DBMS)
-- Demonstrates query plan analysis, B-Tree index utilization, and execution.
-- =====================================================================

USE nagrikvoice;

-- 1. Indexing on Foreign Keys to eliminate table scans
-- EXPLAIN: Finding all complaints submitted by a citizen
EXPLAIN SELECT complaint_id, title, status, priority_score, created_at
FROM complaints
WHERE user_id = 5
ORDER BY created_at DESC;

-- 2. Composite Index: idx_complaints_department_status (department_id, status)
-- Used by supervisor dashboards to filter complaints by department & status
EXPLAIN SELECT complaint_id, title, priority_score, status, created_at
FROM complaints
WHERE department_id = 1 AND status = 'SUBMITTED';

-- 3. Composite Index: idx_complaints_priority_created (priority_score DESC, created_at ASC)
-- Optimized for Priority Scheduling Queue dispatch without costly filesort
EXPLAIN SELECT c.complaint_id, c.title, c.priority_score, c.created_at, l.city, l.address
FROM complaints c
JOIN locations l ON c.location_id = l.location_id
WHERE c.status IN ('SUBMITTED', 'UNDER_REVIEW')
ORDER BY c.priority_score DESC, c.created_at ASC
LIMIT 10;

-- 4. Full Aggregation Query with JOINs used in Supervisor Dashboard
EXPLAIN SELECT 
  c.complaint_id,
  c.title,
  c.category,
  c.description,
  c.priority_score,
  c.severity,
  c.impact,
  c.urgency,
  c.status,
  c.created_at,
  u.name AS citizen_name,
  u.email AS citizen_email,
  d.department_name,
  l.address,
  l.city,
  TIMESTAMPDIFF(HOUR, c.created_at, NOW()) AS age_in_hours,
  ROUND(c.priority_score + (2.5 * TIMESTAMPDIFF(HOUR, c.created_at, NOW())), 2) AS aged_priority_score
FROM complaints c
JOIN users u ON c.user_id = u.user_id
JOIN locations l ON c.location_id = l.location_id
LEFT JOIN departments d ON c.department_id = d.department_id
ORDER BY c.priority_score DESC, c.created_at ASC;
