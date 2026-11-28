/**
 * OS Simulation: Two-Phase Commit (2PC) & Verification Protocol
 * 
 * Maps Distributed OS Consensus & Verification onto Civic Grievance Resolution:
 * 
 * - Coordinator: Department Supervisor
 * - Worker Core: Assigned Field Officer
 * 
 * Phase 1: Prepare Phase
 * - Worker finishes physical work and packages photographic evidence.
 * - Worker sends `VOTE_COMMIT_REQUEST` (Resolution Submission) to Coordinator.
 * - State moves to `RESOLVED` (Awaiting Consensus).
 * 
 * Phase 2: Decision Phase (Approve or Reject)
 * - Coordinator inspects evidence validity:
 *   Case A (Valid Evidence): Coordinator broadcasts `GLOBAL_COMMIT` -> Task state = `CLOSED`.
 *   Case B (Inadequate/Faulty Evidence): Coordinator broadcasts `GLOBAL_ABORT / ROLLBACK`
 *          -> Task state rolled back to `IN_PROGRESS` with error diagnostics.
 */

class GrievanceTask {
  constructor(id, title, assignedOfficer) {
    this.id = id;
    this.title = title;
    this.assignedOfficer = assignedOfficer;
    this.state = "IN_PROGRESS";
    this.resolutionDetails = null;
    this.evidence = null;
    this.supervisorRemarks = null;
  }
}

class TwoPhaseCommitVerificationProtocol {
  constructor(supervisorName) {
    this.supervisorName = supervisorName;
  }

  // Phase 1: Worker prepares resolution
  async submitResolutionByWorker(task, details, evidenceQualityScore) {
    console.log(`\n[PHASE 1: PREPARE] Officer ${task.assignedOfficer} executing task #${task.id}: "${task.title}"`);
    console.log(`[PHASE 1] Officer submitting resolution details: "${details}"`);

    task.resolutionDetails = details;
    task.evidence = `evidence-proof-${task.id}.jpg (Quality Score: ${evidenceQualityScore}/100)`;
    task.state = "RESOLVED"; // Pending Coordinator review
    console.log(`[PHASE 1] Task #${task.id} entered state: RESOLVED (Waiting for Supervisor Verification)`);

    return task;
  }

  // Phase 2: Coordinator verifies evidence and commits or rolls back
  async verifyAndDecideByCoordinator(task, approve, remarks) {
    console.log(`\n[PHASE 2: DECISION] Coordinator ${this.supervisorName} inspecting Task #${task.id}`);
    console.log(`[PHASE 2] Inspecting evidence: ${task.evidence}`);

    if (approve) {
      task.state = "CLOSED";
      task.supervisorRemarks = remarks || "Resolution verified and approved.";
      console.log(`[PHASE 2 COMMIT] Coordinator issued GLOBAL_COMMIT!`);
      console.log(`[PHASE 2 COMMIT] Task #${task.id} successfully TERMINATED (CLOSED). Remarks: "${task.supervisorRemarks}"`);
      return { status: "COMMITTED", nextState: task.state };
    } else {
      task.state = "IN_PROGRESS"; // Rollback to worker for rework
      task.supervisorRemarks = remarks || "Evidence insufficient. Work rejected.";
      console.log(`[PHASE 2 ABORT] Coordinator issued GLOBAL_ABORT / ROLLBACK!`);
      console.log(`[PHASE 2 ABORT] Task #${task.id} ROLLED BACK to IN_PROGRESS. Remarks: "${task.supervisorRemarks}"`);
      return { status: "ABORTED_ROLLBACK", nextState: task.state };
    }
  }
}

async function runTwoPhaseCommitDemo() {
  console.log("=================================================================");
  console.log("OS TWO-PHASE COMMIT (2PC) & RESOLUTION VERIFICATION SIMULATION");
  console.log("=================================================================");

  const protocol = new TwoPhaseCommitVerificationProtocol("North Zone Supervisor (Roads)");

  // Scenario 1: Successful Verification (GLOBAL_COMMIT)
  const task1 = new GrievanceTask(101, "Main road pothole repair", "Officer Ramesh");
  await protocol.submitResolutionByWorker(task1, "Hot-mix asphalt patch laid and rolled flat.", 95);
  await protocol.verifyAndDecideByCoordinator(task1, true, "Photographic proof matches standards. Road clear.");

  // Scenario 2: Rejected Verification (GLOBAL_ABORT / ROLLBACK)
  const task2 = new GrievanceTask(102, "Drainage unclogging near market", "Officer Suresh");
  await protocol.submitResolutionByWorker(task2, "Surface litter removed.", 35);
  await protocol.verifyAndDecideByCoordinator(task2, false, "Underlying drain still clogged. Clear sediment fully before re-submitting.");

  console.log("\nFinal States:");
  console.log(`- Task #101: ${task1.state} (Remarks: "${task1.supervisorRemarks}")`);
  console.log(`- Task #102: ${task2.state} (Remarks: "${task2.supervisorRemarks}")`);
  console.log("=================================================================");
}

runTwoPhaseCommitDemo();
