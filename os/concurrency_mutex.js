/**
 * OS Concurrency & Mutex Simulation for Civic Complaint Assignment
 * 
 * Demonstrates:
 * 1. Critical Section problem when multiple supervisors concurrently assign/dispatch complaints.
 * 2. Race condition: two officers assigned to the same complaint simultaneously.
 * 3. Solution: Mutex (Mutual Exclusion) Lock pattern using atomic test-and-set.
 */

class Mutex {
  constructor() {
    this.locked = false;
    this.waitingQueue = [];
  }

  async acquire() {
    return new Promise(resolve => {
      if (!this.locked) {
        this.locked = true;
        resolve();
      } else {
        this.waitingQueue.push(resolve);
      }
    });
  }

  release() {
    if (this.waitingQueue.length > 0) {
      const nextResolve = this.waitingQueue.shift();
      nextResolve();
    } else {
      this.locked = false;
    }
  }
}

// Simulated Shared Database Record
const sharedComplaint = {
  complaint_id: 1001,
  title: "Large pothole near bus stop",
  assigned_to: null,
  status: "SUBMITTED"
};

const complaintMutex = new Mutex();

async function unsafeAssignComplaint(supervisorName, officerName, delayMs) {
  console.log(`[UNSAFE] ${supervisorName} reading complaint #${sharedComplaint.complaint_id} status: ${sharedComplaint.status}`);
  
  // Simulate network/db processing delay
  await new Promise(r => setTimeout(r, delayMs));

  if (sharedComplaint.assigned_to === null) {
    sharedComplaint.assigned_to = officerName;
    sharedComplaint.status = "ASSIGNED";
    console.log(`[UNSAFE] ${supervisorName} assigned complaint to ${officerName}!`);
  } else {
    console.log(`[UNSAFE CONFLICT] ${supervisorName} detected complaint already assigned to ${sharedComplaint.assigned_to}!`);
  }
}

async function safeAssignComplaintWithMutex(supervisorName, officerName, delayMs) {
  console.log(`[MUTEX] ${supervisorName} requesting lock for complaint #${sharedComplaint.complaint_id}...`);
  await complaintMutex.acquire();
  console.log(`[MUTEX] ${supervisorName} ACQUIRED lock. Entering Critical Section.`);

  try {
    // Critical Section
    if (sharedComplaint.assigned_to === null) {
      await new Promise(r => setTimeout(r, delayMs));
      sharedComplaint.assigned_to = officerName;
      sharedComplaint.status = "ASSIGNED";
      console.log(`[MUTEX SUCCESS] ${supervisorName} assigned complaint to ${officerName}.`);
    } else {
      console.log(`[MUTEX BLOCKED] ${supervisorName} noticed complaint already assigned to ${sharedComplaint.assigned_to}. Aborting assignment.`);
    }
  } finally {
    console.log(`[MUTEX] ${supervisorName} RELEASING lock. Exiting Critical Section.`);
    complaintMutex.release();
  }
}

async function main() {
  console.log("====================================================");
  console.log("DEMONSTRATION 1: Concurrent Assignment WITH Race Condition");
  console.log("====================================================");
  sharedComplaint.assigned_to = null;
  sharedComplaint.status = "SUBMITTED";

  // Both supervisors attempt assignment simultaneously without mutex
  await Promise.all([
    unsafeAssignComplaint("Supervisor North", "Officer Hubballi", 30),
    unsafeAssignComplaint("Supervisor South", "Officer Dharwad", 30)
  ]);

  console.log("\n====================================================");
  console.log("DEMONSTRATION 2: Safe Assignment WITH Mutex Mutual Exclusion");
  console.log("====================================================");
  sharedComplaint.assigned_to = null;
  sharedComplaint.status = "SUBMITTED";

  // Both supervisors attempt assignment safely with Mutex
  await Promise.all([
    safeAssignComplaintWithMutex("Supervisor North", "Officer Hubballi", 30),
    safeAssignComplaintWithMutex("Supervisor South", "Officer Dharwad", 30)
  ]);

  console.log("\nFinal Complaint State:", sharedComplaint);
}

main();
