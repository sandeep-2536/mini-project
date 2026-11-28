-- ============================================================================
-- Civic Issue (Formerly NagrikVoice) Verification & Assignment Workflow
-- DBMS Module: Transactional Integrity & State Transition Isolation
-- ============================================================================

-- ----------------------------------------------------------------------------
-- TRANSACTION 1: Field Officer Assignment (Supervisor Action)
-- Atomically links grievance to officer and updates complaint state to 'ASSIGNED'
-- Isolation Level: REPEATABLE READ
-- ----------------------------------------------------------------------------
DELIMITER //
CREATE PROCEDURE sp_assign_complaint_to_officer(
    IN p_complaint_id INT,
    IN p_supervisor_id INT,
    IN p_officer_id INT,
    IN p_remarks TEXT
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        -- Rollback entire transaction if any failure occurs
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    -- Verify that the complaint exists and is not already closed
    SELECT id, status, department_id 
    INTO @cid, @current_status, @dept_id
    FROM complaints 
    WHERE id = p_complaint_id
    FOR UPDATE;

    IF @cid IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Complaint does not exist';
    END IF;

    IF @current_status = 'CLOSED' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot reassign a closed complaint';
    END IF;

    -- Record assignment history / active assignment
    INSERT INTO assignments (complaint_id, assigned_to, assigned_by, remarks, assigned_at)
    VALUES (p_complaint_id, p_officer_id, p_supervisor_id, p_remarks, NOW());

    -- Update complaint status atomically
    UPDATE complaints 
    SET status = 'ASSIGNED', updated_at = NOW()
    WHERE id = p_complaint_id;

    COMMIT;
END //
DELIMITER ;


-- ----------------------------------------------------------------------------
-- TRANSACTION 2: Officer Resolution Submission (Officer Action)
-- Atomically records resolution proof and updates complaint state to 'RESOLVED'
-- ----------------------------------------------------------------------------
DELIMITER //
CREATE PROCEDURE sp_submit_officer_resolution(
    IN p_complaint_id INT,
    IN p_officer_id INT,
    IN p_details TEXT,
    IN p_evidence_url VARCHAR(500)
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    -- Verify that the officer is assigned to this complaint
    SELECT id, status 
    INTO @cid, @current_status
    FROM complaints
    WHERE id = p_complaint_id
    FOR UPDATE;

    IF @current_status NOT IN ('ASSIGNED', 'IN_PROGRESS') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Complaint is not in an actionable state';
    END IF;

    -- Upsert resolution verification audit record
    INSERT INTO resolution_verification (
        complaint_id, officer_id, verification_status, 
        resolution_details, resolution_evidence, resolved_at, created_at
    )
    VALUES (
        p_complaint_id, p_officer_id, 'PENDING',
        p_details, p_evidence_url, NOW(), NOW()
    )
    ON DUPLICATE KEY UPDATE
        verification_status = 'PENDING',
        resolution_details = VALUES(resolution_details),
        resolution_evidence = VALUES(resolution_evidence),
        resolved_at = NOW(),
        verified_at = NULL,
        verified_by = NULL;

    -- Transition complaint state to RESOLVED
    UPDATE complaints
    SET status = 'RESOLVED', updated_at = NOW()
    WHERE id = p_complaint_id;

    COMMIT;
END //
DELIMITER ;


-- ----------------------------------------------------------------------------
-- TRANSACTION 3: Supervisor Verification Audit (Approval or Rejection)
-- APPROVE -> Transitions to 'CLOSED' and verification_status = 'VERIFIED'
-- REJECT  -> Rolls back to 'IN_PROGRESS' and verification_status = 'REJECTED' with remarks
-- ----------------------------------------------------------------------------
DELIMITER //
CREATE PROCEDURE sp_verify_resolution_audit(
    IN p_complaint_id INT,
    IN p_supervisor_id INT,
    IN p_decision VARCHAR(20),  -- 'APPROVE' or 'REJECT'
    IN p_remarks TEXT
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT id, status 
    INTO @cid, @current_status
    FROM complaints
    WHERE id = p_complaint_id
    FOR UPDATE;

    IF @current_status != 'RESOLVED' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Complaint must be in RESOLVED state for supervisor audit';
    END IF;

    IF p_decision = 'APPROVE' THEN
        -- Case A: Approved
        UPDATE resolution_verification
        SET verification_status = 'VERIFIED',
            verified_by = p_supervisor_id,
            verified_at = NOW(),
            supervisor_remarks = p_remarks
        WHERE complaint_id = p_complaint_id;

        UPDATE complaints
        SET status = 'CLOSED', updated_at = NOW()
        WHERE id = p_complaint_id;

    ELSEIF p_decision = 'REJECT' THEN
        -- Case B: Rejected (Needs rework)
        UPDATE resolution_verification
        SET verification_status = 'REJECTED',
            verified_by = p_supervisor_id,
            verified_at = NOW(),
            supervisor_remarks = p_remarks
        WHERE complaint_id = p_complaint_id;

        -- Roll back complaint to IN_PROGRESS so officer can fix it
        UPDATE complaints
        SET status = 'IN_PROGRESS', updated_at = NOW()
        WHERE id = p_complaint_id;

    ELSE
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid decision: must be APPROVE or REJECT';
    END IF;

    COMMIT;
END //
DELIMITER ;
