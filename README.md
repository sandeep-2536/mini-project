# Civic Issue — Grievance Management & RBAC Platform

A complete, runnable implementation of the Civic Issue identity, grievance intake, supervisor triage & assignment, field officer resolution confirmation, and supervisor audit/approval platform using **React + Vite**, **Node.js + Express**, and **MySQL 8**.

This includes end-to-end registration, authentication, role-based dashboards, automated department classification, mathematical dynamic priority scoring ($B = 20(0.40S + 0.30I + 0.30U) + 2.5t$), supervisor officer assignment with greedy load-balancing, field-officer task execution with photographic proof submission, and supervisor Two-Phase verification (Approve to close, Reject to rollback for rework).

## 1. Roles

| Role | Intended access in this module |
|---|---|
| `CITIZEN` | Register, sign in, submit complaints (FR-02) and track own grievances |
| `MUNICIPAL_OFFICER` | Sign in, view department-assigned civic tasks and inspection queue |
| `FIELD_OFFICER` | Sign in, view field-officer dashboard and aggregate assignment count |
| `SUPERVISOR` | Sign in, view department-scoped complaints, assess priority formula $B$, and dispatch |
| `ADMIN` | Sign in, create/configure departments, assign supervisors, initialize base priority, and provision staff |

Public registration always creates a `CITIZEN`. Staff roles are provisioned by the seed script or by a controlled administrative process. The client never chooses its own role.

## 2. Architecture

```text
React (Vite)
   │  HTTPS in deployment; JSON API + CSRF header
   ▼
Express API
   ├── Authentication: bcrypt password verification + JWT
   ├── Authorization: authenticate + requireRole middleware
   ├── Validation: express-validator
   └── MySQL access: mysql2 connection pool
          │
          ▼
       MySQL 8
       ├── users
       ├── departments
       ├── locations
       ├── complaints
       ├── assignments
       └── resolution_verification
```

### JWT handling

- The API issues a short-lived JWT (15 minutes by default) in an **HttpOnly cookie**.
- The JWT is signed with `JWT_SECRET`; it is not stored in `localStorage`.
- A separate CSRF token is placed in a readable cookie and must be echoed in the `X-CSRF-Token` header for state-changing requests.
- Logout clears the browser cookies. Because access JWTs are stateless, a copied token remains valid until expiry; keep the access-token lifetime short and use HTTPS.
- This baseline deliberately avoids adding a seventh refresh-token table so the finalized six-table data model remains intact. Users sign in again when the access token expires.

## 3. Requirements

- Node.js 20+
- MySQL 8+
- npm

## 4. Setup

### A. Create the database

```bash
mysql -u root -p < database/schema.sql
```

### B. Configure the backend

```bash
cd backend
copy .env.example .env
```

Edit `.env` and set your MySQL credentials, a long random `JWT_SECRET`, and the frontend origin.

Install dependencies:

```bash
npm install
```

Seed departments, locations, and differentiated demo users:

```bash
npm run seed
```

Start the API:

```bash
npm run dev
```

API runs at `http://localhost:5000`.

### C. Start the React frontend

Open a second terminal:

```bash
cd frontend
copy .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

For macOS/Linux, use `cp .env.example .env` instead of `copy`.

## 5. Demo accounts

All seeded accounts use the same initial password:

**`Civic@12345`**

| Role | Email | Name | Department / Assignment |
|---|---|---|---|
| Admin | `admin@civicissue.local` | System Administrator | Platform Administrator |
| Supervisor | `supervisor.north@civicissue.local` | North Zone Supervisor (Roads) | Roads & Infrastructure (Base Priority: 60) |
| Supervisor | `supervisor.water@civicissue.local` | Water Supply Supervisor | Water Supply (Base Priority: 70) |
| Supervisor | `supervisor.sanitation@civicissue.local` | Sanitation Supervisor | Sanitation (Base Priority: 55) |
| Supervisor | `supervisor.lighting@civicissue.local` | Street Lighting Supervisor | Street Lighting (Base Priority: 45) |
| Supervisor | `supervisor.health@civicissue.local` | Public Health Supervisor | Public Health (Base Priority: 65) |
| Municipal Officer | `muni.officer@civicissue.local` | Municipal Officer (Civic Works) | Roads & Infrastructure |
| Field Officer | `officer.hubli@civicissue.local` | Hubballi Field Officer | Field Operations — Hubballi |
| Field Officer | `officer.dharwad@civicissue.local` | Dharwad Field Officer | Field Operations — Dharwad |
| Citizen | `citizen1@example.com` | Ananya Patil | Citizen (Vidyanagar, Hubballi) |
| Citizen | `citizen2@example.com` | Rahul Kulkarni | Citizen (Saptapur, Dharwad) |
| Citizen | `citizen3@example.com` | Meera Joshi | Citizen (Keshwapur, Hubballi) |

**Change demo passwords and remove demo accounts before deployment.** These are local-development credentials only.

## 6. API reference

All endpoints are prefixed with `/api`.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create a citizen account |
| `POST` | `/auth/login` | Public | Verify credentials and issue JWT cookie |
| `POST` | `/auth/logout` | Authenticated + CSRF | Clear auth cookies |
| `GET` | `/auth/me` | Authenticated | Return current user's safe profile |
| `GET` | `/dashboard` | Authenticated | Role-specific summary and live metrics |
| `GET` | `/admin/users` | `ADMIN` | Read user directory |
| `GET` | `/rbac/permissions` | Authenticated | Return the role/permission matrix |
| `POST` | `/complaints` | `CITIZEN` | Submit complaint with auto-triage (FR-02) |
| `GET` | `/complaints/my` | `CITIZEN` | Retrieve citizen's submitted complaints |
| `GET` | `/complaints` | Staff | List/filter complaints with dynamic aging |
| `PATCH` | `/complaints/:id/priority` | `SUPERVISOR`, `ADMIN` | Assess priority formula B = 20(0.4S+0.3I+0.3U) |
| `PATCH` | `/complaints/:id/status` | `SUPERVISOR`, `ADMIN` | Update complaint status and routing |
| `POST` | `/complaints/upload` | Authenticated | Upload photographic evidence (JPG, PNG, PDF <= 5MB) |

### Example: registration

```http
POST /api/auth/register
Content-Type: application/json

{
  "name": "Test Citizen",
  "email": "test@example.com",
  "phone": "9876543210",
  "address": "Vidyanagar, Hubballi",
  "password": "StrongPass@123"
}
```

### Example: login

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "admin@civicissue.local",
  "password": "Civic@12345"
}
```

The response includes a safe user object. The JWT itself is set in an HttpOnly cookie and is not exposed to JavaScript.

### Example: logout

Send the CSRF cookie value in `X-CSRF-Token`:

```http
POST /api/auth/logout
X-CSRF-Token: <value-of-csrf-token-cookie>
```

## 7. Authorization design

Authentication answers **who is signed in?** Authorization answers **what can that identity do?**

The backend is the authority. React route guards and hidden navigation are for user experience only; every protected API independently checks the JWT and role.

| Capability | Citizen | Field officer | Supervisor | Admin |
|---|:---:|:---:|:---:|:---:|
| Self-register | Yes | No | No | No |
| View own profile | Yes | Yes | Yes | Yes |
| View role dashboard | Yes | Yes | Yes | Yes |
| View assignment summary | No | Yes | Yes | Yes |
| View verification summary | No | No | Yes | Yes |
| Read user directory | No | No | No | Yes |

The dashboard counts are read-only summaries. They do not implement complaint assignment, status updates, verification, or other complete workflows.

## 8. Database model

The schema retains the six finalized entities shown in the supplied ER diagram:

1. `users`
2. `departments`
3. `locations`
4. `complaints`
5. `assignments`
6. `resolution_verification`

The `users.role_name` column stores one of `CITIZEN`, `FIELD_OFFICER`, `SUPERVISOR`, or `ADMIN`. Foreign keys and indexes are included. The resolution table uses `verified_by` as a nullable FK because a resolution may not yet have been verified.

## 9. Project structure

```text
nagrikvoice-auth-rbac/
├── algorithms/                    # Core algorithms (FR-03 & Priority formulas)
│   ├── classification.js          # Rule-based complaint-to-department classifier
│   ├── priority_calculation.js    # Priority formula B = 20(0.4S+0.3I+0.3U) & Aging
│   ├── priority_queue.js          # Max-heap priority queue for complaint scheduling
│   ├── test_algorithms.js         # Algorithmic test suite
│   └── README.md                  # Complexity and mathematical boundary proofs
├── os/                            # Operating System concept implementations
│   ├── priority_scheduling_simulation.js # Starvation avoidance with aging simulation
│   ├── concurrency_mutex.js       # Critical section mutex locking simulation
│   ├── producer_consumer_queue.js # Citizen-officer bounded buffer intake queue
│   └── README.md                  # OS concept mappings (Process states, locks, scheduling)
├── dbms/                          # Database Management System architectural models
│   ├── schema_ddl.sql             # 3NF/BCNF relational DDL with foreign keys
│   ├── transactions_acid.sql      # Multi-table ACID transaction intake & locking
│   ├── indexing_optimization.sql  # Composite B-Tree indexing and query plans
│   └── README.md                  # ER diagram, normalization, and ACID documentation
├── backend/
│   ├── src/
│   │   ├── config/db.js
│   │   ├── middleware/auth.js
│   │   ├── middleware/csrf.js
│   │   ├── middleware/validate.js
│   │   ├── routes/auth.routes.js
│   │   ├── routes/complaint.routes.js # FR-02 & Supervisor Triage API endpoints
│   │   ├── routes/dashboard.routes.js
│   │   ├── routes/admin.routes.js
│   │   ├── routes/rbac.routes.js
│   │   ├── utils/algorithms.js
│   │   ├── utils/tokens.js
│   │   └── server.js
│   ├── scripts/seed.js
│   ├── scripts/migrate_complaints.js
│   ├── scripts/test_workflow.js   # End-to-end integration test runner
│   ├── uploads/                   # Stored evidence files
│   ├── .env.example
│   └── package.json
├── database/schema.sql
├── docs/IMPLEMENTATION.md
└── frontend/
    ├── src/
    │   ├── components/
    │   │   ├── CitizenComplaintSection.jsx # FR-02 submission modal & complaint cards
    │   │   ├── SupervisorTriageSection.jsx # Live formula calculation & priority review
    │   │   └── ProtectedRoute.jsx
    │   ├── context/AuthContext.jsx
    │   ├── lib/api.js
    │   ├── pages/
    │   ├── App.jsx
    │   └── main.jsx
    ├── .env.example
    └── package.json
```

## 9. Core Modules: DSA, OS, and DBMS Separation

The system maintains dedicated directories cleanly separating algorithmic theory, operating systems primitives, and database management transaction logic:

### A. Algorithms & Data Structures (`algorithms/`)
- **Greedy Workload Balancing (`algorithms/officer_assignment.js`)**: Assigns high-priority complaints to least-loaded field officers using a Min-Heap priority queue $\mathcal{O}(M \log M + M \log K)$.
- **Lifecycle Finite State Machine (`algorithms/resolution_state_machine.js`)**: Formal Deterministic Finite Automaton (DFA) governing valid state transitions:
  $$\text{SUBMITTED} \to \text{UNDER\_REVIEW} \to \text{ASSIGNED} \to \text{IN\_PROGRESS} \to \text{RESOLVED} \xrightarrow{\text{Audit}} \begin{cases} \text{CLOSED} & \text{Approve} \\ \text{IN\_PROGRESS} & \text{Reject (Rework)} \end{cases}$$
- **Automated Rule-Based Classifier (`algorithms/classification_engine.js`)**: Word boundary token matching with confidence scoring.
- **Dynamic Priority & Max-Heap (`algorithms/priority_formula.js`, `algorithms/priority_queue.js`)**: $B = 20(0.40S + 0.30I + 0.30U)$ with aging adjustment $P(t) = B + 2.5t$.

### B. Operating Systems Simulation (`os/`)
- **Two-Phase Commit Protocol (`os/two_phase_commit_simulation.js`)**: Models distributed verification. Officer acts as Participant executing *Prepare* (resolution submission), and Supervisor acts as Coordinator deciding *Global Commit* (Approve & Close) or *Global Abort* (Reject & Rollback).
- **Multi-Core Dispatcher (`os/worker_thread_dispatch.js`)**: Simulates CPU worker thread scheduling using Shortest Queue First (SQF) dispatching ready tasks to field officer cores.

### C. Database Management Systems (`dbms/`)
- **Verification & Assignment Transactions (`dbms/verification_workflow_transactions.sql`)**: Stored procedures utilizing `START TRANSACTION`, row-level locking (`FOR UPDATE`), and ACID guarantees to prevent race conditions during officer assignment and supervisor audit.

---

## 10. Field Officer Assignment & Resolution Workflow

### 1. Supervisor Assignment
- The supervisor opens the **Supervisor Control Station**, views unassigned complaints scoped to their department, and clicks **Assign**.
- The assignment modal lists available Field Officers along with their **live active task count**, guiding optimal load balancing.
- Submitting updates `assignments` and transitions `complaints.status` to `ASSIGNED`.

### 2. Field Officer Execution & Resolution Confirmation Form
- Field Officers sign in to their dedicated **Field Officer Task Center**.
- Clicking **Start Work** moves the grievance to `IN_PROGRESS`.
- When work on-site is finished, clicking **Submit Resolution Details** opens the resolution confirmation modal.
- The officer provides:
  - Detailed summary of work done (e.g. materials used, tests performed).
  - Photographic proof upload (or image URL).
- Submitting updates `resolution_verification` with status `PENDING` and moves complaint status to `RESOLVED`.

### 3. Supervisor Audit: Approve or Reject
- In the **Resolution Audits** tab of the supervisor dashboard, pending resolutions appear with officer notes, timestamps, and full photographic proof.
- **Approve**: Supervisor clicks *Approve & Close Grievance*. State transitions to `CLOSED` and verification status becomes `VERIFIED`.
- **Reject (Rework)**: Supervisor clicks *Reject (Require Rework)* and specifies what went wrong (e.g., incomplete repair, poor compaction).
  - The verification status is marked `REJECTED`.
  - The complaint status is **atomically rolled back** to `IN_PROGRESS`.
  - The field officer's dashboard displays an urgent red rework banner with the supervisor's exact remarks, allowing the officer to rectify the issue and re-submit.

---

## 11. Production hardening checklist

Before a public deployment:

- Serve frontend and API over HTTPS.
- Set `COOKIE_SECURE=true`, configure exact `CLIENT_ORIGIN`, and use a strong secret from a secret manager.
- Replace demo users and passwords; do not seed demo accounts in production.
- Add rate limiting and monitoring for login/register endpoints.
- Configure email verification, password reset, account lockout policy, and operational audit logging.
- Consider refresh-token rotation and revocation if persistent login is required. That requires a deliberate token-storage/revocation design and may require an additional table.
- Add automated tests, database backups, migration tooling, and security review.
- Review data-retention and privacy requirements before storing real citizen information.

## 11. Troubleshooting

- `ECONNREFUSED` from MySQL: ensure MySQL is running and `.env` host/port are correct.
- `Unknown database`: run `database/schema.sql`.
- `Invalid or expired token`: sign in again; access tokens expire after 15 minutes by default.
- CORS/credentials errors: frontend origin must exactly match `CLIENT_ORIGIN`; keep `withCredentials: true`.
- `CSRF validation failed`: allow the browser to retain the CSRF cookie and send its value in `X-CSRF-Token`.

## 12. Quick Reference: Demo Accounts & Passwords

The password for **all** dummy/demo accounts is:

### 🔑 Common Password: **`Civic@12345`**
*(Note: `Nagrik@12345` is also supported for backward compatibility)*

| Role | Email | Name | Department / Assignment | Password |
|---|---|---|---|---|
| **Admin** | `admin@civicissue.local` | System Administrator | Platform Administrator | `Civic@12345` |
| **Supervisor** | `supervisor.north@civicissue.local` | North Zone Supervisor (Roads) | Roads & Infrastructure | `Civic@12345` |
| **Supervisor** | `supervisor.water@civicissue.local` | Water Supply Supervisor | Water Supply | `Civic@12345` |
| **Supervisor** | `supervisor.sanitation@civicissue.local` | Sanitation Supervisor | Sanitation | `Civic@12345` |
| **Supervisor** | `supervisor.lighting@civicissue.local` | Street Lighting Supervisor | Street Lighting | `Civic@12345` |
| **Supervisor** | `supervisor.health@civicissue.local` | Public Health Supervisor | Public Health | `Civic@12345` |
| **Municipal Officer** | `muni.officer@civicissue.local` | Municipal Officer (Civic Works) | Roads & Infrastructure | `Civic@12345` |
| **Field Officer** | `officer.hubli@civicissue.local` | Hubballi Field Officer | Field Operations — Hubballi | `Civic@12345` |
| **Field Officer** | `officer.dharwad@civicissue.local` | Dharwad Field Officer | Field Operations — Dharwad | `Civic@12345` |
| **Citizen** | `citizen1@example.com` | Ananya Patil | Citizen (Vidyanagar, Hubballi) | `Civic@12345` |
| **Citizen** | `citizen2@example.com` | Rahul Kulkarni | Citizen (Saptapur, Dharwad) | `Civic@12345` |
| **Citizen** | `citizen3@example.com` | Meera Joshi | Citizen (Keshwapur, Hubballi) | `Civic@12345` |


