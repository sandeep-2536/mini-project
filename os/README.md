
# Civic Issue — Operating Systems (OS) Concepts Mapping

This document explains how core **Operating Systems (OS)** concepts are mapped to the design and execution of the **Civic Issue — Grievance Management Platform (NagrikVoice)**.

The platform manages citizen complaints through different stages, including submission, review, assignment, field-level resolution, and verification.

The OS module demonstrates how process management, priority scheduling, synchronization, producer-consumer architecture, commit protocols, and worker scheduling can be understood through the complaint management workflow.

---

## 1. Process Lifecycle vs. Complaint Lifecycle

An Operating System manages processes through different execution states. Similarly, a complaint in Civic Issue passes through different stages before it is completed.

The complaint lifecycle can be compared with an OS process lifecycle.

### 1.1 Process and Complaint State Diagram

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED : Citizen creates complaint
    SUBMITTED --> UNDER_REVIEW : Supervisor reviews complaint
    UNDER_REVIEW --> ASSIGNED : Complaint assigned to Field Officer
    ASSIGNED --> IN_PROGRESS : Officer begins field work
    IN_PROGRESS --> RESOLVED : Officer submits resolution evidence
    RESOLVED --> CLOSED : Supervisor verifies resolution
    UNDER_REVIEW --> REJECTED : Invalid or duplicate complaint
```

### 1.2 OS and Civic Issue State Mapping

| OS Process State | Civic Issue Complaint State | Description |
|---|---|---|
| NEW | `SUBMITTED` | A new process is created and admitted into the intake queue. |
| READY | `UNDER_REVIEW` | The complaint waits for supervisor assessment and dispatch. |
| SCHEDULED | `ASSIGNED` | The complaint is assigned to an available Field Officer. |
| RUNNING | `IN_PROGRESS` | The Field Officer actively works on the complaint. |
| WAITING | `RESOLVED` (Pending Verification) | The submitted resolution waits for supervisor verification. |
| TERMINATED | `CLOSED` | The complaint is completed after successful verification. |

### 1.3 Explanation

- Citizens submit complaints, similar to processes entering the system.
- Supervisors review and classify complaints.
- Approved complaints are assigned to Field Officers.
- Officers perform the required field work.
- Completed work is submitted for verification.
- Verified complaints are closed.

This mapping illustrates how process lifecycle concepts can be applied to a real-world complaint management workflow.

---

## 2. Priority Scheduling and Starvation Avoidance Using Aging

**Implementation File:** `priority_scheduling_simulation.js`

Priority scheduling is an OS scheduling technique in which processes are selected based on their priority.

In Civic Issue, complaints can have different priority levels depending on their urgency and impact.

### 2.1 The Problem: Starvation

Starvation occurs when a low-priority process continuously waits because higher-priority processes keep getting selected.

For example:

- A major water pipeline burst may receive a priority score of 95.
- A minor footpath crack may receive a priority score of 25.

If high-priority complaints continuously arrive, lower-priority complaints may remain pending for an excessively long time.

### 2.2 Solution: Dynamic Aging

Aging gradually increases the priority of processes that have been waiting for a long time.

The effective priority is calculated using:

\[
P(t) = B + \alpha \cdot t
\]

Where:

- \(P(t)\) = Effective priority after waiting.
- \(B\) = Supervisor-assessed base priority score.
- \(\alpha\) = Aging factor.
- \(t\) = Elapsed waiting time in hours.

The parameters used in this simulation are:

- Base priority: \(20 \leq B \leq 100\)
- Aging factor: \(\alpha = 2.5\) points per hour.

### 2.3 Example

Consider a complaint with:

- Initial priority = 25
- Waiting time = 24 hours
- Aging factor = 2.5

Calculation:

\[
P(t) = 25 + 2.5 \times 24
\]

\[
P(t) = 85
\]

The complaint's effective priority increases to 85.

This allows older pending complaints to receive greater scheduling attention.

**Note:** The formula illustrates the simulation's aging approach. Actual scheduling guarantees depend on the implementation, priority limits, and dispatch policy.

---

## 3. Critical Section Problem and Mutual Exclusion (Mutex)

**Implementation File:** `concurrency_mutex.js`

The critical section problem occurs when multiple processes or threads attempt to access and modify shared resources simultaneously.

### 3.1 Race Condition in Civic Issue

Consider two supervisors attempting to assign the same complaint to different Field Officers at the same time.

A possible sequence is:

1. Thread A reads the complaint and finds that it is unassigned.
2. Thread B also reads the complaint and finds that it is unassigned.
3. Thread A assigns the complaint to Officer A.
4. Thread B assigns the complaint to Officer B.

This can result in conflicting assignment operations.

### 3.2 Solution: Mutual Exclusion

Mutual exclusion ensures that only one execution thread can access a protected critical section at a time.

Two synchronization approaches are considered:

**1. Application-Level Mutex**

- Controls simultaneous access to a shared complaint resource.
- Queues competing assignment operations.
- Helps prevent conflicting operations within the application process.

**2. Database-Level Locking**

MySQL supports row-level locking through `SELECT ... FOR UPDATE` within a transaction.

Example:

```sql
START TRANSACTION;

SELECT *
FROM complaints
WHERE complaint_id = 1
FOR UPDATE;

-- Validate and perform the assignment update.

COMMIT;
```

The row lock helps prevent concurrent transactions from modifying the same locked complaint until the transaction completes.

---

## 4. Producer-Consumer Architecture

**Implementation File:** `producer_consumer_queue.js`

The Producer-Consumer problem is a classic OS synchronization problem in which producers generate data and consumers process that data through a shared buffer.

### 4.1 Mapping to Civic Issue

| Producer-Consumer Component | Civic Issue Component |
|---|---|
| Producer | Citizen submitting a complaint |
| Shared Buffer | Complaint intake queue |
| Consumer | Field Officer processing an assigned complaint |
| Synchronization | Queue management and access control |

### 4.2 Working

1. Citizens submit complaints to the platform.
2. Complaint records enter the intake queue.
3. The queue maintains pending complaint information.
4. Supervisors review and assign complaints.
5. Field Officers process assigned complaints.
6. Processed complaints move through the resolution and verification workflow.

### 4.3 Benefits

- Separates complaint submission from complaint processing.
- Helps manage incoming work.
- Supports organized complaint dispatch.
- Provides a conceptual model for handling multiple requests.

Bounded buffers and rate limiters can help control the volume of incoming requests when implemented in the system.

---

## 5. Two-Phase Commit (2PC) and Verification Protocol

**Implementation File:** `two_phase_commit_simulation.js`

Two-Phase Commit (2PC) is a distributed transaction protocol that coordinates a transaction between participants through a prepare phase and a commit or abort decision.

In Civic Issue, the concept is mapped to the Field Officer resolution and Supervisor verification workflow.

### 5.1 Phase 1: Prepare Phase

- The assigned Field Officer completes the required field work.
- The officer submits photographic or other resolution evidence.
- The complaint moves to the `RESOLVED` state.
- The resolution is made available for verification.

### 5.2 Phase 2: Decision Phase

The Supervisor reviews the submitted evidence.

**Approval:**

- The resolution is marked as verified.
- The complaint moves to `CLOSED`.
- The workflow is considered successfully completed.

**Rejection:**

- The verification is marked as rejected.
- The complaint returns to `IN_PROGRESS`.
- Diagnostic remarks can be provided so the Field Officer can take further action.

### 5.3 Workflow Diagram

```mermaid
flowchart TD
    A[Field Officer completes work] --> B[Submit resolution evidence]
    B --> C[Prepare Phase: RESOLVED]
    C --> D[Supervisor reviews evidence]
    D --> E{Verification decision}
    E -->|Approve| F[Commit: VERIFIED]
    F --> G[Complaint CLOSED]
    E -->|Reject| H[Reject / Abort decision]
    H --> I[Complaint returns to IN_PROGRESS]
    I --> J[Officer performs further work]
```

**Important:** This is a conceptual mapping of the 2PC protocol to the complaint verification workflow. A real distributed 2PC implementation requires transaction coordination and participant handling; an approval/rejection workflow alone is not automatically a complete 2PC implementation.

---

## 6. Multi-Core CPU Dispatcher and Worker Affinity Scheduling

**Implementation File:** `worker_thread_dispatch.js`

In an Operating System, a CPU scheduler distributes processes across available CPU cores to improve resource utilization and execution efficiency.

In Civic Issue, the Supervisor can be compared to a central dispatcher, while Field Officers can be compared to available worker resources.

### 6.1 Dispatcher Mapping

| CPU Scheduling Concept | Civic Issue Equivalent |
|---|---|
| CPU Dispatcher | Supervisor / Complaint Dispatcher |
| Ready Queue | Pending complaint queue |
| CPU Core | Available Field Officer |
| Process | Complaint |
| Scheduling Algorithm | Shortest Queue First (SQF) |
| Worker Affinity | Preference for an appropriate or previously associated officer |

### 6.2 Shortest Queue First (SQF)

Shortest Queue First selects the worker with the smallest current workload.

For example:

| Field Officer | Assigned Complaints |
|---|---:|
| Officer A | 5 |
| Officer B | 2 |
| Officer C | 4 |

Under SQF, Officer B is selected because the officer has the smallest queue.

### 6.3 Worker Affinity

Worker affinity refers to preferring a particular worker for a task based on an existing association or suitability.

In Civic Issue, this can be understood as assigning complaints based on department, area, expertise, or previous assignment context.

### 6.4 Benefits

- Helps distribute workload.
- Reduces the possibility of overloading a single officer.
- Supports organized complaint dispatch.
- Helps match work with available resources.

---

## 7. Running the OS Simulations

The OS simulation programs can be executed using Node.js.

### 7.1 Requirements

- Node.js installed.
- Project files available locally.
- Terminal opened in the project root directory.

Check the Node.js installation:

```bash
node --version
```

### 7.2 Execute the Simulation Files

Run each simulation separately:

**1. Priority Scheduling and Aging**

```bash
node os/priority_scheduling_simulation.js
```

**2. Mutual Exclusion and Concurrency**

```bash
node os/concurrency_mutex.js
```

**3. Producer-Consumer Architecture**

```bash
node os/producer_consumer_queue.js
```

**4. Two-Phase Commit Simulation**

```bash
node os/two_phase_commit_simulation.js
```

**5. Worker Thread Dispatch**

```bash
node os/worker_thread_dispatch.js
```

---

## 8. Operating Systems Concepts Demonstrated

| OS Concept | Civic Issue Application |
|---|---|
| Process Lifecycle | Complaint lifecycle management |
| Priority Scheduling | Prioritization of complaints |
| Starvation | Risk of low-priority complaints waiting indefinitely |
| Aging | Increasing priority based on waiting time |
| Critical Section | Shared complaint assignment operations |
| Mutual Exclusion | Preventing conflicting assignment operations |
| Concurrency Control | Managing simultaneous complaint updates |
| Producer-Consumer | Complaint intake and processing |
| Two-Phase Commit | Conceptual mapping of resolution verification |
| CPU Scheduling | Distribution of complaints among Field Officers |
| Shortest Queue First | Workload-based officer selection |
| Worker Affinity | Assignment based on officer suitability or context |

---

## 9. Conclusion

The Operating Systems module demonstrates how fundamental OS concepts can be related to the Civic Issue grievance management platform.

The complaint lifecycle provides an example of process state transitions, while priority scheduling and aging explain how urgent and long-pending complaints can be prioritized.

Mutual exclusion and database locking help explain the importance of synchronization during complaint assignment. The Producer-Consumer architecture models complaint intake and processing, while the Two-Phase Commit concept illustrates the relationship between resolution submission and verification.

Finally, CPU dispatcher and worker scheduling concepts demonstrate how complaints can be distributed among available Field Officers.

Together, these concepts provide an OS perspective on the management, scheduling, synchronization, and execution of complaint-related operations.
