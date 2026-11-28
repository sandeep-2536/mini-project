-- =====================================================================
-- ACID Transactions & Concurrency Control in Civic Issue (E3 / DBMS)
-- Demonstrates multi-table atomicity and row-level locking.
-- =====================================================================

-- ---------------------------------------------------------------------
-- TRANSACTION 1: Atomic Complaint Intake (FR-02)
-- Guarantees that location insertion and complaint record insertion
-- either both succeed or roll back completely (Atomicity & Consistency).
-- ---------------------------------------------------------------------

START TRANSACTION;

-- Step 1: Insert Location Record
INSERT INTO locations (address, city, zip_code, latitude, longitude)
VALUES ('Near bus stop, Vidyanagar', 'Hubballi', '580031', 15.3647000, 75.1240000);

-- Capture newly generated location ID
SET @new_location_id = LAST_INSERT_ID();

-- Step 2: Insert Complaint Record with Foreign Key referencing Location
INSERT INTO complaints (
  user_id,
  department_id,
  location_id,
  title,
  category,
  description,
  evidence,
  priority_score,
  status
) VALUES (
  5, -- Authenticated Citizen ID from JWT
  1, -- Auto-classified Department ID (Roads & Infrastructure)
  @new_location_id,
  'Large pothole near bus stop',
  'Road Damage',
  'A large pothole is causing traffic problems and may lead to accidents.',
  JSON_ARRAY('uploads/pothole-photo.jpg'),
  60.00, -- Initial baseline priority
  'SUBMITTED'
);

-- Capture complaint ID
SET @new_complaint_id = LAST_INSERT_ID();

-- If all checks pass, commit transaction
COMMIT;
-- In case of failure: ROLLBACK;

-- ---------------------------------------------------------------------
-- TRANSACTION 2: Pessimistic Row Locking for Supervisor Assignment
-- Demonstrates isolation level and concurrency control using SELECT ... FOR UPDATE.
-- Prevents two supervisors from assigning conflicting field officers.
-- ---------------------------------------------------------------------

START TRANSACTION;

-- Acquire exclusive row lock on complaint record
SELECT complaint_id, status, department_id 
FROM complaints 
WHERE complaint_id = 1001 
FOR UPDATE;

-- Update status and supervisor assessment
UPDATE complaints 
SET 
  severity = 5,
  impact = 4,
  urgency = 5,
  priority_score = 94.00, -- Calculated: 20*(0.4*5 + 0.3*4 + 0.3*5)
  supervisor_notes = 'High traffic zone near bus stop. Immediate road patch required.',
  supervisor_assessed_at = NOW(),
  status = 'ASSIGNED'
WHERE complaint_id = 1001;

-- Insert assignment record
INSERT INTO assignments (complaint_id, user_id)
VALUES (1001, 3); -- Assigned to Hubballi Field Officer

COMMIT;
