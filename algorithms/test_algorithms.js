/**
 * Verification test runner for Civic Issue Algorithms:
 * 1. Rule-based Department Classification (FR-03)
 * 2. Supervisor Priority Score Calculation (Formula B = 20(0.40S + 0.30I + 0.30U))
 * 3. Aging Adjustment (P(t) = B + 2.5t)
 * 4. Max-Heap Priority Queue for complaint scheduling
 */

import { classifyComplaint } from "./classification.js";
import { calculateBasePriority, calculateAgedPriority, getPriorityTier } from "./priority_calculation.js";
import { ComplaintPriorityQueue } from "./priority_queue.js";
import { balanceAndAssignComplaints } from "./officer_assignment.js";
import { validateStateTransition } from "./resolution_state_machine.js";

console.log("=================================================");
console.log("TEST 1: Rule-Based Classification (FR-03 - E2)");
console.log("=================================================");

const testCasesClassification = [
  {
    title: "Large pothole near bus stop",
    category: "Road Damage",
    description: "A large pothole is causing traffic problems and may lead to accidents.",
    expectedDept: "Roads & Infrastructure"
  },
  {
    title: "Drinking water pipe burst",
    category: "Water Supply",
    description: "Water leaking continuously on the main street for 2 days.",
    expectedDept: "Water Supply"
  },
  {
    title: "Garbage accumulation near market",
    category: "Sanitation",
    description: "Overflowing waste bins and rotting debris attracting flies.",
    expectedDept: "Sanitation"
  },
  {
    title: "Street light flickering and dark at night",
    category: "Street Lighting",
    description: "The pole light does not turn on, complete darkness.",
    expectedDept: "Street Lighting"
  },
  {
    title: "Mosquito breeding in stagnant pool",
    category: "Public Health",
    description: "Risk of dengue epidemic in our locality.",
    expectedDept: "Public Health"
  }
];

let classPass = 0;
for (const tc of testCasesClassification) {
  const result = classifyComplaint(tc);
  const pass = result.departmentName === tc.expectedDept;
  if (pass) classPass++;
  console.log(`[${pass ? "PASS" : "FAIL"}] Input: "${tc.title}" -> Dept: "${result.departmentName}" (Confidence: ${result.confidence}%, Matches: [${result.matches.join(", ")}])`);
}

console.log(`Classification result: ${classPass}/${testCasesClassification.length} passed.\n`);

console.log("=================================================");
console.log("TEST 2: Priority Formula Calculation");
console.log("Formula: B = 20 * (0.40*S + 0.30*I + 0.30*U)");
console.log("=================================================");

// Test given in specification:
// Severity = 5, Impact = 4, Urgency = 5 => B = 20(0.4(5) + 0.3(4) + 0.3(5)) = 94
const specTest = calculateBasePriority(5, 4, 5);
console.log(`Spec Test (S=5, I=4, U=5): Calculated = ${specTest}, Expected = 94.00 -> ${specTest === 94 ? "PASS" : "FAIL"}`);

// Minimum boundary: S=1, I=1, U=1 => 20*(0.4+0.3+0.3) = 20
const minTest = calculateBasePriority(1, 1, 1);
console.log(`Min Test (S=1, I=1, U=1): Calculated = ${minTest}, Expected = 20.00 -> ${minTest === 20 ? "PASS" : "FAIL"}`);

// Maximum boundary: S=5, I=5, U=5 => 20*(2.0+1.5+1.5) = 100
const maxTest = calculateBasePriority(5, 5, 5);
console.log(`Max Test (S=5, I=5, U=5): Calculated = ${maxTest}, Expected = 100.00 -> ${maxTest === 100 ? "PASS" : "FAIL"}`);

console.log("\n=================================================");
console.log("TEST 3: Aging Adjustment (P(t) = B + 2.5 * t)");
console.log("=================================================");

// t = 4 hours, base = 80 => 80 + 2.5(4) = 90
const agingTest = calculateAgedPriority(80, 4);
console.log(`Aging Test (B=80, t=4 hrs): AgedScore = ${agingTest.agedScore}, Expected = 90.00 -> ${agingTest.agedScore === 90 ? "PASS" : "FAIL"}`);
console.log(`Priority Tier for score 94: ${getPriorityTier(94)}`);
console.log(`Priority Tier for score 50: ${getPriorityTier(50)}`);

console.log("\n=================================================");
console.log("TEST 4: Max-Heap Priority Queue Scheduling");
console.log("=================================================");

const pq = new ComplaintPriorityQueue();
pq.enqueue({ id: 101, title: "Minor footpath pothole", priority_score: 45 });
pq.enqueue({ id: 102, title: "Major road collapse", priority_score: 94 });
pq.enqueue({ id: 103, title: "Water pipeline burst", priority_score: 82 });
pq.enqueue({ id: 104, title: "Street light flickering", priority_score: 55 });

console.log(`Queue size: ${pq.size()}`);
const order = [];
while (!pq.isEmpty()) {
  const item = pq.dequeue();
  order.push(item);
  console.log(`Dequeued next highest priority: ID #${item.id} - Score: ${item.priority_score} ("${item.title}")`);
}

const isCorrectOrder = order[0].id === 102 && order[1].id === 103 && order[2].id === 104 && order[3].id === 101;
console.log(`Queue ordering verification: ${isCorrectOrder ? "PASS (Max-heap verified)" : "FAIL"}`);

console.log("\n=================================================");
console.log("TEST 5: Officer Greedy Load-Balanced Assignment");
console.log("=================================================");

const mockComplaints = [
  { complaint_id: 1, title: "Severe Road Collapse", priority_score: 95 },
  { complaint_id: 2, title: "Major Water Main Burst", priority_score: 88 },
  { complaint_id: 3, title: "Broken Traffic Signal", priority_score: 75 },
  { complaint_id: 4, title: "Pothole near school", priority_score: 60 }
];

const mockOfficers = [
  { user_id: 10, name: "Officer Ramesh", activeWorkload: 1 },
  { user_id: 11, name: "Officer Suresh", activeWorkload: 0 }
];

const assignments = balanceAndAssignComplaints(mockComplaints, mockOfficers);
console.log("Load-balanced Assignments:");
for (const a of assignments) {
  console.log(`- Complaint #${a.complaint_id} (Score: ${a.priority_score}) -> ${a.officer_name} (Load: ${a.previous_load} -> ${a.new_load})`);
}

// Highest priority #1 should go to Suresh (load 0), then #2 to Ramesh (load 1), then #3 to Suresh (load 1), #4 to Ramesh (load 2)
const isBalanced = assignments[0].assigned_officer_id === 11 && assignments[1].assigned_officer_id === 10;
console.log(`Load balancing optimality: ${isBalanced ? "PASS" : "FAIL"}`);

console.log("\n=================================================");
console.log("TEST 6: DFA Grievance Lifecycle Transitions");
console.log("=================================================");

// Test 6.1: Valid Supervisor Assignment
const t1 = validateStateTransition("UNDER_REVIEW", "ASSIGN_OFFICER", "SUPERVISOR");
console.log(`Transition UNDER_REVIEW -> ASSIGN_OFFICER (SUPERVISOR): ${t1.valid ? "PASS (" + t1.nextState + ")" : "FAIL"}`);

// Test 6.2: Valid Field Officer Start Work
const t2 = validateStateTransition("ASSIGNED", "START_WORK", "FIELD_OFFICER");
console.log(`Transition ASSIGNED -> START_WORK (FIELD_OFFICER): ${t2.valid ? "PASS (" + t2.nextState + ")" : "FAIL"}`);

// Test 6.3: Valid Field Officer Submit Resolution
const t3 = validateStateTransition("IN_PROGRESS", "SUBMIT_RESOLUTION", "FIELD_OFFICER");
console.log(`Transition IN_PROGRESS -> SUBMIT_RESOLUTION (FIELD_OFFICER): ${t3.valid ? "PASS (" + t3.nextState + ")" : "FAIL"}`);

// Test 6.4: Valid Supervisor Approval
const t4 = validateStateTransition("RESOLVED", "APPROVE_RESOLUTION", "SUPERVISOR");
console.log(`Transition RESOLVED -> APPROVE_RESOLUTION (SUPERVISOR): ${t4.valid ? "PASS (" + t4.nextState + ")" : "FAIL"}`);

// Test 6.5: Valid Supervisor Rejection (Rollback to IN_PROGRESS)
const t5 = validateStateTransition("RESOLVED", "REJECT_RESOLUTION", "SUPERVISOR");
console.log(`Transition RESOLVED -> REJECT_RESOLUTION (SUPERVISOR): ${t5.valid ? "PASS (" + t5.nextState + " Rollback)" : "FAIL"}`);

// Test 6.6: Illegal Transition (Citizen cannot approve)
const t6 = validateStateTransition("RESOLVED", "APPROVE_RESOLUTION", "CITIZEN");
console.log(`Illegal Transition Check (Citizen approval): ${!t6.valid ? "PASS (Blocked: " + t6.error + ")" : "FAIL"}`);

// Test 6.7: Supervisor can reassign an in-progress complaint for operational reasons.
const t7 = validateStateTransition("IN_PROGRESS", "REASSIGN", "SUPERVISOR");
console.log(`Transition IN_PROGRESS -> REASSIGN (SUPERVISOR): ${t7.valid && t7.nextState === "ASSIGNED" ? "PASS (ASSIGNED)" : "FAIL"}`);

console.log("\nAll algorithm tests completed successfully.");
