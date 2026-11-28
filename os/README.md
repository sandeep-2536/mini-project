# Civic Issue — Operating Systems (OS) Concepts Mapping

This module documents how core **Operating Systems** principles directly govern the design and execution of the **Civic Issue Management Platform**.

---

## 1. Process Lifecycle vs. Complaint Lifecycle

In an Operating System, a process transitions through standardized states. Similarly, a civic complaint in Civic Issue maps to an OS process state diagram:

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED : Citizen creates complaint (NEW / INTAKE)
    SUBMITTED --> UNDER_REVIEW : Supervisor classifies & assesses priority (READY)
    UNDER_REVIEW --> ASSIGNED : Dispatched to Field Officer (SCHEDULED)
    ASSIGNED --> IN_PROGRESS : Officer begins field resolution (RUNNING)
    IN_PROGRESS --> RESOLVED : Work done & evidence submitted (WAITING_VERIFICATION)
    RESOLVED --> CLOSED : Supervisor verifies resolution (TERMINATED)
    UNDER_REVIEW --> REJECTED : Invalid / duplicate complaint (ABORTED)
```

| OS Process State | Civic Issue Complaint State | Description |
|---|---|---|
| **NEW** | `SUBMITTED` | Process created and admitted to the intake queue. |
| **READY** | `UNDER_REVIEW` | Placed in the priority queue waiting for supervisor review and dispatch. |
| **SCHEDULED** | `ASSIGNED` | Dispatched by CPU scheduler / supervisor to an available worker core (Field Officer). |
| **RUNNING** | `IN_PROGRESS` | Actively consuming resources / field officer executing physical repair. |
| **WAITING** | `RESOLVED` (Pending Verification) | Waiting for I/O completion / supervisor verification before termination. |
| **TERMINATED** | `CLOSED` | Process completed, metrics saved, resources deallocated. |

---

## 2. Priority Scheduling & Starvation Avoidance with Aging

File: [`priority_scheduling_simulation.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/os/priority_scheduling_simulation.js)

### The Problem: Indefinite Blocking (Starvation)
Under pure Priority Scheduling, whenever a high-priority complaint arrives (e.g. major water main burst, score 95), it preempts lower-priority tasks (e.g. minor footpath crack, score 25). If high-priority issues arrive continuously, the low-priority complaint experiences **starvation** and may never be resolved.

### The OS Solution: Dynamic Aging
Aging is an operating system technique of gradually increasing the priority of processes that wait in the system for a long time:

$$P(t) = B + \alpha \cdot t$$

- $B$: Supervisor-assessed base priority score ($20 \le B \le 100$).
- $\alpha$: Aging factor = $2.5$ points per elapsed hour.
- $t$: Elapsed waiting time in hours.

**Result:** A complaint with initial score $25$ waiting for 24 hours achieves an effective score of $25 + 2.5(24) = 85$, moving it ahead of newly arrived moderate complaints and guaranteeing dispatch within a bounded turnaround time.

---

## 3. Critical Section Problem & Mutual Exclusion (Mutex)

File: [`concurrency_mutex.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/os/concurrency_mutex.js)

### Race Condition in Civic Dispatch
When two supervisors or concurrent background dispatch threads attempt to assign the same complaint simultaneously:
- **Thread A** reads `complaint.assigned_to == null`.
- **Thread B** reads `complaint.assigned_to == null`.
- Both threads assign different officers, leaving the system in an inconsistent state (duplicate assignment or orphaned assignment record).

### Solution: Mutual Exclusion & Database Locking
1. **Application-Level Mutex:** Queues concurrent assignment requests on the same complaint resource.
2. **Database Level (`SELECT ... FOR UPDATE`):** Acquires an exclusive row-level write lock in InnoDB within a transaction to guarantee atomicity and strict serialization.

---

## 4. Producer-Consumer Architecture

File: [`producer_consumer_queue.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/os/producer_consumer_queue.js)

- **Producers (Citizens):** Submit complaint records asynchronously into the intake buffer.
- **Buffer (Complaint Queue):** MySQL database table indexed by priority score and arrival timestamp.
- **Consumers (Field Officers):** Dequeue highest-priority pending complaints for execution.
- **Synchronization:** Bounded buffers and rate limiters ensure the system cannot be overwhelmed by denial-of-service spam while ensuring field officers always have tasks.

---

## 5. Two-Phase Commit (2PC) & Verification Protocol

File: [`two_phase_commit_simulation.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/os/two_phase_commit_simulation.js)

In distributed operating systems and transactional storage, a two-phase protocol guarantees that changes are verified before permanence:
- **Phase 1 (Prepare / Execution Phase):** The assigned worker core (Field Officer) finishes execution, uploads photographic resolution evidence, and broadcasts a `VOTE_COMMIT_REQUEST` (sets state to `RESOLVED`).
- **Phase 2 (Consensus Decision):** The central coordinator (Supervisor) audits the evidence:
  - **Approve (`GLOBAL_COMMIT`):** Verification status set to `VERIFIED`, complaint state transitions to `CLOSED`.
  - **Reject (`GLOBAL_ABORT / ROLLBACK`):** Verification status set to `REJECTED`, complaint state rolls back to `IN_PROGRESS` with diagnostic remarks so the worker can rectify the issue.

---

## 6. Multi-Core CPU Dispatcher & Worker Affinity Scheduling

File: [`worker_thread_dispatch.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/os/worker_thread_dispatch.js)

- The Supervisor acts as the **Central CPU Dispatcher**, continuously dispatching ready processes from the department queue to worker cores (Field Officers).
- Utilizes **Shortest Queue First (SQF)** and affinity scheduling to balance load across available field officers.

---

## Running the OS Simulations

```bash
node os/priority_scheduling_simulation.js
node os/concurrency_mutex.js
node os/producer_consumer_queue.js
node os/two_phase_commit_simulation.js
node os/worker_thread_dispatch.js
```
