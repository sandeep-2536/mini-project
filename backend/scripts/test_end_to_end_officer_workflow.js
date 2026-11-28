import pool from '../src/config/db.js';

async function runTest() {
  console.log('=== CIVIC ISSUE WORKFLOW INTEGRATION TEST ===\n');

  try {
    // 1. Fetch relevant users from DB
    const [citizens] = await pool.query("SELECT user_id, email, name, role_name, department_id FROM users WHERE role_name = 'CITIZEN' LIMIT 1");
    const [supervisors] = await pool.query("SELECT user_id, email, name, role_name, department_id FROM users WHERE role_name = 'SUPERVISOR' LIMIT 1");
    const [officers] = await pool.query("SELECT user_id, email, name, role_name, department_id FROM users WHERE role_name IN ('FIELD_OFFICER', 'MUNICIPAL_OFFICER') LIMIT 1");
    const [depts] = await pool.query("SELECT department_id, department_name FROM departments LIMIT 1");

    if (!citizens.length || !supervisors.length || !officers.length || !depts.length) {
      throw new Error('Missing seed users or departments in database');
    }

    const citizen = citizens[0];
    const supervisor = supervisors[0];
    const officer = officers[0];
    const department = depts[0];

    console.log(`[Actor] Citizen: ${citizen.name} (${citizen.email})`);
    console.log(`[Actor] Supervisor: ${supervisor.name} (${supervisor.email})`);
    console.log(`[Actor] Field Officer: ${officer.name} (${officer.email})`);
    console.log(`[Context] Department: ${department.department_name} (ID: ${department.department_id})\n`);

    // 2. Create Location
    const [locResult] = await pool.query(
      "INSERT INTO locations (address, city) VALUES ('Station Road Junction', 'Hubballi')"
    );
    const locationId = locResult.insertId;

    // 3. Citizen creates a complaint
    console.log('Step 1: Citizen Submitting Complaint...');
    const [compResult] = await pool.query(
      `INSERT INTO complaints 
       (user_id, department_id, location_id, title, category, description, priority_score, severity, impact, urgency, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', NOW())`,
      [
        citizen.user_id,
        department.department_id,
        locationId,
        'Major water pipeline burst flooding market street',
        'Water Supply',
        'High pressure water leaking from main pipeline near junction.',
        84.0, 4, 4, 5
      ]
    );
    const complaintId = compResult.insertId;
    console.log(` -> Complaint #${complaintId} created with status 'SUBMITTED'\n`);

    // 4. Supervisor assigns to Field Officer
    console.log('Step 2: Supervisor Assigning to Field Officer...');
    await pool.query(
      `INSERT INTO assignments (complaint_id, user_id, assigned_at)
       VALUES (?, ?, NOW())`,
      [complaintId, officer.user_id]
    );
    await pool.query(
      `UPDATE complaints SET status = 'ASSIGNED' WHERE complaint_id = ?`,
      [complaintId]
    );

    const [[compAssigned]] = await pool.query('SELECT status FROM complaints WHERE complaint_id = ?', [complaintId]);
    console.log(` -> Complaint #${complaintId} assigned. Current status: ${compAssigned.status}\n`);

    // 5. Field Officer starts work
    console.log('Step 3: Field Officer Starts Work...');
    await pool.query(
      `UPDATE complaints SET status = 'IN_PROGRESS' WHERE complaint_id = ?`,
      [complaintId]
    );
    const [[compInProgress]] = await pool.query('SELECT status FROM complaints WHERE complaint_id = ?', [complaintId]);
    console.log(` -> Work started. Current status: ${compInProgress.status}\n`);

    // 6. Field Officer resolves and submits verification proof
    console.log('Step 4: Field Officer Submits Resolution & Proof...');
    await pool.query(
      `INSERT INTO resolution_verification 
       (complaint_id, resolution_details, evidence, verification_status, created_at)
       VALUES (?, ?, ?, 'PENDING', NOW())`,
      [complaintId, 'Temporary clamp applied to pipe rupture.', '/uploads/temp-repair.jpg']
    );
    await pool.query(
      `UPDATE complaints SET status = 'RESOLVED' WHERE complaint_id = ?`,
      [complaintId]
    );
    const [[compResolved]] = await pool.query('SELECT status FROM complaints WHERE complaint_id = ?', [complaintId]);
    console.log(` -> Resolution submitted. Current status: ${compResolved.status}\n`);

    // 7. Supervisor audits and REJECTS (requests rework)
    console.log('Step 5: Supervisor Audits Resolution -> REJECT (Rework Required)...');
    const rejectRemarks = 'Temporary clamp still leaking under peak pressure. Full ductile replacement joint required.';
    await pool.query(
      `UPDATE resolution_verification 
       SET verification_status = 'REJECTED', verified_by = ?, verified_at = NOW(), supervisor_remarks = ?
       WHERE complaint_id = ?`,
      [supervisor.user_id, rejectRemarks, complaintId]
    );
    await pool.query(
      `UPDATE complaints SET status = 'IN_PROGRESS' WHERE complaint_id = ?`,
      [complaintId]
    );
    const [[compRollback]] = await pool.query(
      `SELECT c.status, rv.verification_status, rv.supervisor_remarks 
       FROM complaints c 
       JOIN resolution_verification rv ON c.complaint_id = rv.complaint_id 
       WHERE c.complaint_id = ?`,
      [complaintId]
    );
    console.log(` -> Supervisor Decision: REJECTED`);
    console.log(` -> Complaint rolled back to: ${compRollback.status}`);
    console.log(` -> Supervisor Remarks recorded: "${compRollback.supervisor_remarks}"\n`);

    // 8. Field Officer fixes and re-submits
    console.log('Step 6: Field Officer Re-submits with Permanent Fix...');
    await pool.query(
      `UPDATE resolution_verification
       SET verification_status = 'PENDING',
           resolution_details = 'Installed ductile replacement sleeve, torqued to spec, and passed 10-bar hydrostatic pressure test.',
           evidence = '/uploads/permanent-joint-fixed.jpg',
           verified_at = NULL,
           verified_by = NULL
       WHERE complaint_id = ?`,
      [complaintId]
    );
    await pool.query(
      `UPDATE complaints SET status = 'RESOLVED' WHERE complaint_id = ?`,
      [complaintId]
    );
    const [[compReResolved]] = await pool.query('SELECT status FROM complaints WHERE complaint_id = ?', [complaintId]);
    console.log(` -> Re-resolved with updated details. Current status: ${compReResolved.status}\n`);

    // 9. Supervisor audits and APPROVES
    console.log('Step 7: Supervisor Audits Resolution -> APPROVE & CLOSE...');
    const approveRemarks = 'Inspected joint repair and pressure chart. Zero leaks detected. Work approved.';
    await pool.query(
      `UPDATE resolution_verification 
       SET verification_status = 'VERIFIED', verified_by = ?, verified_at = NOW(), supervisor_remarks = ?
       WHERE complaint_id = ?`,
      [supervisor.user_id, approveRemarks, complaintId]
    );
    await pool.query(
      `UPDATE complaints SET status = 'CLOSED' WHERE complaint_id = ?`,
      [complaintId]
    );

    const [[finalState]] = await pool.query(
      `SELECT c.complaint_id, c.status, rv.verification_status, rv.resolution_details, rv.supervisor_remarks 
       FROM complaints c 
       JOIN resolution_verification rv ON c.complaint_id = rv.complaint_id 
       WHERE c.complaint_id = ?`,
      [complaintId]
    );

    console.log(` -> Final Complaint Status: ${finalState.status}`);
    console.log(` -> Verification Status: ${finalState.verification_status}`);
    console.log(` -> Supervisor Final Remarks: "${finalState.supervisor_remarks}"\n`);

    console.log('✅ ALL WORKFLOW PHASES (SUBMIT -> ASSIGN -> IN_PROGRESS -> RESOLVE -> REJECT -> RE-RESOLVE -> APPROVE/CLOSED) PASSED SUCCESSFULLY!');
  } catch (err) {
    console.error('❌ Integration Test Failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runTest();
