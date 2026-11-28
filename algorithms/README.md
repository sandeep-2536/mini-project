# Civic Issue — Algorithms Module (E2 & E4)

This directory contains the core algorithmic implementations for the Civic Issue resolution and governance platform:

1. **FR-03: Rule-Based Complaint Classification (E2)**
2. **Priority Score Calculation ($B = 20(0.40S + 0.30I + 0.30U)$)**
3. **Aging Adjustment ($P(t) = B + 2.5t$)**
4. **Max-Heap Priority Queue for Complaint Scheduling**
5. **Greedy Load-Balanced Field Officer Assignment**
6. **Deterministic Finite Automaton (DFA) Lifecycle State Machine**

---

## 1. Complaint Classification Algorithm (FR-03)

File: [`classification.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/algorithms/classification.js)

### Overview
To ensure predictable, high-precision assignment without the cold-start and training overhead of heavy ML models in early sprints, a multi-tier rule-based classification algorithm is implemented.

### Methodology
1. **Tokenization and Normalization:** The complaint title, user-selected category, and description are concatenated and normalized (casefolded and tokenized).
2. **Category Weighting (+15 pts):** Strong signal from citizen category selection matching predefined department taxons.
3. **Title Keyword Matching (+6 pts):** Keywords appearing in the complaint title receive higher weight than body text.
4. **Description Keyword Matching (+2 pts):** General keyword presence in the description text.
5. **Score Aggregation:** The department with the highest match score is selected, and a normalized confidence percentage is computed.

```text
Input: Complaint { title, category, description }
                  │
                  ▼
        Text Normalization & Tokenization
                  │
        ┌─────────┴─────────┐
        ▼                   ▼
 Category Bonus (+15)   Title (+6) & Desc (+2)
        │                   │
        └─────────┬─────────┘
                  ▼
         Score Comparison Matrix
                  │
                  ▼
       Assigned Department + Confidence
```

### Time & Space Complexity
- **Time Complexity:** $\mathcal{O}(D \times K)$, where $D$ is the number of departments (5) and $K$ is the average number of keywords per department (~15). Since both $D$ and $K$ are small constants, classification executes in $\mathcal{O}(1)$ time ($< 1\text{ ms}$).
- **Space Complexity:** $\mathcal{O}(1)$ auxiliary memory.

---

## 2. Priority Calculation Algorithm

File: [`priority_calculation.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/algorithms/priority_calculation.js)

### Base Priority Formula

$$B = 20 \times (0.40S + 0.30I + 0.30U)$$

Where parameters are assigned by a Supervisor on an integer scale of $1$ to $5$:
- **Severity ($S \in [1, 5]$):** How serious the issue is (40% weight).
- **Impact ($I \in [1, 5]$):** How many citizens/assets are affected (30% weight).
- **Urgency ($U \in [1, 5]$):** How quickly it requires attention (30% weight).

### Mathematical Bounds Proof
- **Minimum Score ($S=1, I=1, U=1$):**
  $$B_{\min} = 20 \times (0.40(1) + 0.30(1) + 0.30(1)) = 20 \times (1.00) = 20.00$$

- **Maximum Score ($S=5, I=5, U=5$):**
  $$B_{\max} = 20 \times (0.40(5) + 0.30(5) + 0.30(5)) = 20 \times (2.0 + 1.5 + 1.5) = 20 \times 5.00 = 100.00$$

- **Example (Major road collapse):**
  $$S=5, I=4, U=5 \implies B = 20 \times (0.40(5) + 0.30(4) + 0.30(5)) = 20 \times (2.0 + 1.2 + 1.5) = 20 \times 4.7 = 94.00$$

---

## 3. Aging Adjustment (Starvation Avoidance)

$$P(t) = B + 2.5t$$

Where:
- $B$ is the supervisor-assessed base priority score.
- $t$ is the elapsed age in hours ($t \ge 0$).
- $2.5$ is the linear aging factor per hour.

### Purpose
In any priority-based civic dispatch system, high-priority emergency complaints could perpetually starve low-priority complaints (e.g. minor footpath damage). Linear aging increases the effective score over time, guaranteeing eventual dispatch without breaking immediate emergency handling.

---

## 4. Priority Queue (Max-Heap)

File: [`priority_queue.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/algorithms/priority_queue.js)

- **Enqueue:** $\mathcal{O}(\log n)$ via `_bubbleUp`.
- **Dequeue (Extract Max):** $\mathcal{O}(\log n)$ via `_sinkDown`.
- **Peek:** $\mathcal{O}(1)$.

### Running the Algorithm Test Suite

```bash
node algorithms/test_algorithms.js
```

---

## 5. Greedy Field Officer Workload Balancing

File: [`officer_assignment.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/algorithms/officer_assignment.js)

### Problem Definition
Given $M$ prioritized complaints and $K$ available municipal/field officers in a department, assign complaints such that critical grievances are handled first while minimizing the maximum workload $\min \max_i(W_i)$ (makespan) across all officers.

### Min-Heap Algorithm
1. Sort pending grievances by effective priority score $P(t)$ descending ($\mathcal{O}(M \log M)$).
2. Insert all available officers into a **Min-Heap** keyed by their active workload $W_i$ ($\mathcal{O}(K)$).
3. For each complaint, extract the officer with minimum workload ($\mathcal{O}(\log K)$), assign the complaint, increment $W_i \leftarrow W_i + 1$, and re-insert into the heap.
4. Total Time Complexity: $\mathcal{O}(M \log M + M \log K)$, which achieves provable 2-approximation for load balancing.

---

## 6. Grievance Lifecycle DFA State Machine

File: [`resolution_state_machine.js`](file:///d:/mini-proj/nagrikvoice-auth-rbac/algorithms/resolution_state_machine.js)

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED : Citizen Report
    SUBMITTED --> UNDER_REVIEW : Supervisor Triage
    UNDER_REVIEW --> ASSIGNED : Supervisor assigns Field Officer
    ASSIGNED --> IN_PROGRESS : Field Officer starts work
    IN_PROGRESS --> RESOLVED : Officer submits resolution details & evidence
    RESOLVED --> CLOSED : Supervisor Approves
    RESOLVED --> IN_PROGRESS : Supervisor Rejects (Rollback for rework)
    UNDER_REVIEW --> REJECTED : Supervisor Rejects Duplicate/Spam
```

- **Rollback Guarantee:** When a supervisor rejects an inadequate resolution, the state rolls back to `IN_PROGRESS` with supervisor remarks, ensuring the grievance cannot remain stuck in limbo or falsely closed.
