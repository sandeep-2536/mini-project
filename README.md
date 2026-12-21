
# Civic Issue — Grievance Management & RBAC Platform

A complete, runnable implementation of the Civic Issue identity, grievance intake, supervisor triage & assignment, field officer resolution confirmation, and supervisor audit/approval platform using **React + Vite**, **Node.js + Express**, and **MySQL 8**.

This includes end-to-end registration, authentication, role-based dashboards, automated department classification, mathematical dynamic priority scoring ($B = 20(0.40S + 0.30I + 0.30U) + 2.5t$), supervisor officer assignment with greedy load-balancing, field-officer task execution with photographic proof submission, and supervisor Two-Phase verification (Approve to close, Reject to rollback for rework).

## 1. Roles

| Role | Intended access in this module |
|---|---|
| `CITIZEN` | Register, sign in, submit complaints (FR-02) and track own grievances |
| `MUNICIPAL_OFFICER` | Above `SUPERVISOR`: supervise department supervisors, monitor cross-department complaints/SLAs, and create `SUPERVISOR` or `FIELD_OFFICER` accounts |
| `SUPERVISOR` | Receives complaints directly for their department, assesses priority formula $B$, assigns department field officers, and verifies resolutions |
| `FIELD_OFFICER` | Sign in, view assigned tasks, start work, and submit resolution details with proof |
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

The current `backend/scripts/seed.js` provisions the following demo accounts. All seeded accounts use the same initial password:

**`Civic@12345`**

| Role | Email | Name | Department / Assignment |
|---|---|---|---|
| Admin | `admin@civicissue.local` | System Administrator | Platform Administrator |
| Supervisor | `supervisor.north@civicissue.local` | North Zone Supervisor | Roads & Infrastructure |
| Municipal Officer | `muni.officer@civicissue.local`| Municipal Officer (Civic Works) | Roads & Infrastructure |
| Field Officer | `officer.hubli@civicissue.local` | Hubballi Field Officer | Roads & Infrastructure |
| Field Officer | `officer.dharwad@civicissue.local` | Dharwad Field Officer | Water Supply |
| Citizen | `citizen1@example.com` | Ananya Patil | Vidyanagar, Hubballi |
| Citizen | `citizen2@example.com` | Rahul Kulkarni | Saptapur, Dharwad |
| Citizen | `citizen3@example.com` | Meera Joshi | Keshwapur, Hubballi |

The seed script also creates the following departments and their default SLA values:

| Department | Default SLA |
|---|---:|
| Roads & Infrastructure | 72 hours |
| Water Supply | 24 hours |
| Sanitation | 24 hours |
| Street Lighting | 48 hours |
| Public Health | 12 hours |

The seed script links the North Zone Supervisor to Roads & Infrastructure and links the two seeded field officers to Roads & Infrastructure and Water Supply respectively, where those user department assignments are not already set. It does **not** currently seed five separate supervisors or a Municipal Officer account. An administrator can provision staff and configure department supervisors through the Admin dashboard.

**Change demo passwords and remove demo accounts before deployment.** These are local-development credentials only.

## 6. API reference

All endpoints are prefixed with `/api`.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | API/database health check |
| `POST` | `/auth/register` | Public | Create a citizen account |
| `POST` | `/auth/login` | Public | Verify credentials and issue JWT cookie |
| `POST` | `/auth/logout` | Authenticated + CSRF | Clear auth cookies |
| `GET` | `/auth/me` | Authenticated | Return current user's safe profile |
| `GET` | `/dashboard` | Authenticated | Role-specific summary and live metrics |
| `GET` | `/admin/users` | `ADMIN` | Read user directory |
| `GET` | `/admin/departments` | `ADMIN` | List departments and their supervisor/workload information |
| `POST` | `/admin/departments` | `ADMIN` + CSRF | Create a department, set SLA/base priority, optionally assign a supervisor |
| `PATCH` | `/admin/departments/:id` | `ADMIN` + CSRF | Configure a department and its supervisor |
| `GET` | `/admin/supervisors` | `ADMIN` | List supervisors available for department allocation |
| `POST` | `/admin/users` | `ADMIN` + CSRF | Provision staff accounts |
| `GET` | `/rbac/permissions` | Authenticated | Return the role/permission matrix |
| `GET` | `/complaints/departments` | Authenticated | List departments available for complaint intake |
| `POST` | `/complaints` | `CITIZEN` | Submit complaint with department classification/triage |
| `GET` | `/complaints/my` | `CITIZEN` | Retrieve citizen's submitted complaints |
| `GET` | `/complaints` | Supervisor, municipal officer, admin | List/filter complaints within the caller's permitted scope |
| `GET` | `/municipal/departments` | `MUNICIPAL_OFFICER`, `ADMIN` | List departments with supervisor, SLA, and field officer count |
| `GET` | `/municipal/supervisors` | `MUNICIPAL_OFFICER`, `ADMIN` | Supervise department supervisors with live complaint and SLA metrics |
| `GET` | `/municipal/staff` | `MUNICIPAL_OFFICER`, `ADMIN` | List all `SUPERVISOR` and `FIELD_OFFICER` accounts |
| `POST` | `/municipal/staff` | `MUNICIPAL_OFFICER`, `ADMIN` + CSRF | Create a `SUPERVISOR` or `FIELD_OFFICER` account |
| `GET` | `/complaints/officers/available` | `SUPERVISOR`, `ADMIN` | List eligible field officers and active workloads |
| `GET` | `/complaints/assigned/my` | `FIELD_OFFICER` | List tasks assigned to the signed-in field officer |
| `GET` | `/complaints/verifications/pending` | `SUPERVISOR`, `ADMIN` | List resolutions awaiting supervisor verification |
| `GET` | `/complaints/:id` | Citizen (own complaint), supervisor, admin | Read an authorized complaint and its details |
| `PATCH` | `/complaints/:id/priority` | `SUPERVISOR`, `ADMIN` | Assess complaint priority |
| `PATCH` | `/complaints/:id/status` | `SUPERVISOR`, `ADMIN` | Update complaint status where transition rules permit |
| `POST` | `/complaints/:id/assign` | `SUPERVISOR`, `ADMIN` | Assign/reassign an eligible field officer |
| `PATCH` | `/complaints/:id/start` | `FIELD_OFFICER` | Start work on an assigned complaint |
| `POST` | `/complaints/:id/resolve` | `FIELD_OFFICER` | Submit resolution details and evidence |
| `PATCH` | `/complaints/:id/verify` | `SUPERVISOR`, `ADMIN` | Approve or reject a submitted resolution |
| `POST` | `/complaints/upload` | Authenticated | Upload evidence (JPG, PNG, WEBP, PDF; maximum 5 MB) |
| `GET` | `/map` | Authenticated, role-scoped | Return geocoded complaint locations for the dashboard map |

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

Dashboard metrics are summaries. The role-specific sections below provide the corresponding operational workflows, including municipal supervisor allocation, supervisor-to-field-officer assignment, field execution, and resolution verification.

## 8. Database model

The schema retains the six finalized entities shown in the supplied ER diagram:

1. `users`
2. `departments`
3. `locations`
4. `complaints`
5. `assignments`
6. `resolution_verification`

The `users.role_name` column stores one of `CITIZEN`, `FIELD_OFFICER`, `MUNICIPAL_OFFICER`, `SUPERVISOR`, or `ADMIN`. Foreign keys and indexes are included. The resolution table uses `verified_by` as a nullable FK because a resolution may not yet have been verified.

## 9. Project structure

```text
mini-project-main/
├── algorithms/
│   ├── classification.js
│   ├── officer_assignment.js
│   ├── priority_calculation.js
│   ├── priority_queue.js
│   ├── resolution_state_machine.js
│   ├── test_algorithms.js
│   └── README.md
├── os/
│   ├── concurrency_mutex.js
│   ├── priority_scheduling_simulation.js
│   ├── producer_consumer_queue.js
│   ├── two_phase_commit_simulation.js
│   ├── worker_thread_dispatch.js
│   └── README.md
├── dbms/
│   ├── schema_ddl.sql
│   ├── transactions_acid.sql
│   ├── indexing_optimization.sql
│   ├── verification_workflow_transactions.sql
│   └── README.md
├── backend/
│   ├── src/
│   │   ├── config/db.js
│   │   ├── middleware/
│   │   │   ├── auth.js
│   │   │   ├── csrf.js
│   │   │   └── validate.js
│   │   ├── routes/
│   │   │   ├── auth.routes.js
│   │   │   ├── complaint.routes.js
│   │   │   ├── dashboard.routes.js
│   │   │   ├── admin.routes.js
│   │   │   ├── rbac.routes.js
│   │   │   └── map.routes.js
│   │   ├── utils/
│   │   │   ├── algorithms.js
│   │   │   └── tokens.js
│   │   └── server.js
│   ├── scripts/
│   │   ├── seed.js
│   │   ├── migrate_complaints.js
│   │   ├── migrate_departments_supervisors.js
│   │   ├── migrate_municipal_supervisor_allocation.js
│   │   ├── migrate_resolution_remarks.js
│   │   ├── migrate_workflow_constraints.js
│   │   ├── test_workflow.js
│   │   ├── test_citizen_supervisor_e2e.js
│   │   ├── test_end_to_end_officer_workflow.js
│   │   └── update_branding_data.js
│   ├── uploads/
│   ├── .env.example
│   └── package.json
├── database/schema.sql
├── docs/IMPLEMENTATION.md
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AdminDepartmentManager.jsx
│   │   │   ├── CitizenComplaintSection.jsx
│   │   │   ├── FieldOfficerTaskSection.jsx
│   │   │   ├── GeographicComplaintMap.jsx
│   │   │   ├── GeographicComplaintMap.css
│   │   │   ├── MunicipalOfficerSection.jsx
│   │   │   ├── MunicipalOfficerSection.css
│   │   │   ├── SupervisorTriageSection.jsx
│   │   │   └── ProtectedRoute.jsx
│   │   ├── context/AuthContext.jsx
│   │   ├── lib/api.js
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx
│   │   │   ├── Login.jsx
│   │   │   └── Register.jsx
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── .env.example
│   └── package.json
└── README.md
```

## 10. Core Modules: DSA, OS, and DBMS Separation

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

## 11. Field Officer Assignment & Resolution Workflow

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

## 12. Municipal Officer Workflow

The Municipal Officer dashboard provides municipality-wide monitoring and complaint allocation to department supervisors.

- View complaints across departments, including complaints that have not yet been allocated to a supervisor.
- Filter the complaint list by status and department, and search complaint information.
- Review summary indicators such as total complaints, pending allocation, active complaints, resolutions awaiting verification, closed complaints, unallocated complaints, and overdue complaints.
- Review supervisor workload by department.
- Allocate a complaint to the supervisor configured for that complaint's department, with optional allocation remarks.
- The backend checks the department/supervisor relationship and performs the allocation through a protected endpoint. A complaint cannot be allocated to a supervisor who is not configured for its department.

The Municipal Officer is a separate role from the Field Officer and Supervisor. The role is included in the database enum, dashboard logic, protected UI, and complaint allocation endpoints. A Municipal Officer account is not currently created by the default seed script; it can be provisioned by an administrator.

## 13. Administrator Department & Staff Management

The Admin dashboard includes a department and staff management workspace.

- Create civic departments.
- Configure each department's base priority and Service Level Agreement (SLA) hours.
- Assign or change the designated supervisor for a department.
- View the configured supervisor, base priority, SLA, officer count, and complaint count for each department.
- Provision staff accounts through the administrative user-creation interface.
- The backend restricts these management endpoints to `ADMIN` and applies CSRF protection to state-changing operations.

The application expects a supervisor to be configured for a department before the Municipal Officer can allocate complaints from that department to its supervisor.

## 14. Geographic Complaint Heatmap

The dashboard includes a read-only geographic complaint map implemented with React Leaflet and Leaflet Heat.

- The map plots complaints only when valid latitude and longitude values are stored for their linked location.
- A heat layer visualizes complaint concentration, with intensity influenced by the complaint priority score.
- Individual complaint markers use priority-based colors and expose complaint information in map popups.
- A status filter allows the displayed complaints to be narrowed by lifecycle status.
- A refresh action reloads map data from `GET /api/map`.
- Map data is role-scoped by the backend: citizens see their own complaints; field officers see complaints assigned to them; supervisors see complaints in their department; Municipal Officers and Admins can view municipality-wide complaint locations.
- Complaints without stored GPS coordinates are not plotted. The map does not geocode addresses automatically.

## 15. Complaint Lifecycle and Verification Rules

The backend uses a state-transition validator to prevent invalid workflow actions. The main lifecycle is:

```text
SUBMITTED / UNDER_REVIEW
        │
        ▼
Allocated to department supervisor (Municipal Officer)
        │
        ▼
Assigned to Field Officer (Supervisor)
        │
        ▼
     ASSIGNED
        │ Field Officer starts work
        ▼
   IN_PROGRESS
        │ Field Officer submits resolution details/evidence
        ▼
     RESOLVED
        │ Supervisor reviews pending verification
        ├── APPROVE → CLOSED
        └── REJECT  → IN_PROGRESS (rework required)
```

- A Field Officer can start or resolve only a complaint assigned to that officer.
- A supervisor can assign field officers and verify resolutions only within the supervisor's department. Admin has the corresponding administrative access.
- Resolution submission records the officer's work details and evidence and sets verification to `PENDING`.
- Approval marks the verification `VERIFIED` and the complaint `CLOSED`.
- Rejection requires supervisor remarks (at least five characters), marks verification `REJECTED`, and returns the complaint to `IN_PROGRESS` so the Field Officer can perform rework and submit the resolution again.
- Assignment and verification operations use database transactions and row locks to protect state changes from conflicting concurrent requests.

## 16. Migration and Test Commands

Run backend commands from the `backend` directory.

```bash
# Apply workflow-related database constraints/updates
npm run migrate:workflow

# Apply municipal supervisor-allocation migration
npm run migrate:municipal-allocation

# Run the citizen-to-supervisor end-to-end test
npm run test:e2e

# Run the complete workflow integration script directly
node scripts/test_workflow.js

# Run the field-officer resolution workflow integration script
node scripts/test_end_to_end_officer_workflow.js
```

The repository also contains additional migration scripts for complaint fields, department/supervisor relationships, resolution remarks, and workflow constraints. Run the relevant migration only when your database is at the corresponding earlier schema version; take a database backup first and inspect the script before applying it.

Build the frontend from the `frontend` directory:

```bash
npm run build
```

The frontend build checks that Vite can compile the React application. The backend test scripts may require a running MySQL database and correctly configured `.env` values.

## 17. Production hardening checklist

Before a public deployment:

- Serve frontend and API over HTTPS.
- Set `COOKIE_SECURE=true`, configure exact `CLIENT_ORIGIN`, and use a strong secret from a secret manager.
- Replace demo users and passwords; do not seed demo accounts in production.
- Add rate limiting and monitoring for login/register endpoints.
- Configure email verification, password reset, account lockout policy, and operational audit logging.
- Consider refresh-token rotation and revocation if persistent login is required. That requires a deliberate token-storage/revocation design and may require an additional table.
- Add automated tests, database backups, migration tooling, and security review.
- Review data-retention and privacy requirements before storing real citizen information.

## 18. Troubleshooting

- `ECONNREFUSED` from MySQL: ensure MySQL is running and `.env` host/port are correct.
- `Unknown database`: run `database/schema.sql`.
- `Invalid or expired token`: sign in again; access tokens expire after 15 minutes by default.
- CORS/credentials errors: frontend origin must exactly match `CLIENT_ORIGIN`; keep `withCredentials: true`.
- `CSRF validation failed`: allow the browser to retain the CSRF cookie and send its value in `X-CSRF-Token`.

## 19. Quick Reference: Demo Accounts & Passwords

The current seed script creates the demo accounts listed in Section 5. Their common initial password is:

### 🔑 Common Password: **`Civic@12345`**

| Role | Email | Name | Department / Assignment | Password |
|---|---|---|---|---|
| **Admin** | `admin@civicissue.local` | System Administrator | Platform Administrator | `Civic@12345` |
| **Supervisor** | `supervisor.north@civicissue.local` | North Zone Supervisor | Roads & Infrastructure | `Civic@12345` |
| **Municipal Officer** | `muni.officer@civicissue.local` | Municipal Officer (Civic Works) | Roads & Infrastructure | `Civic@12345` |
| **Field Officer** | `officer.hubli@civicissue.local` | Hubballi Field Officer | Roads & Infrastructure | `Civic@12345` |
| **Field Officer** | `officer.dharwad@civicissue.local` | Dharwad Field Officer | Water Supply | `Civic@12345` |
| **Citizen** | `citizen1@example.com` | Ananya Patil | Vidyanagar, Hubballi | `Civic@12345` |
| **Citizen** | `citizen2@example.com` | Rahul Kulkarni | Saptapur, Dharwad | `Civic@12345` |
| **Citizen** | `citizen3@example.com` | Meera Joshi | Keshwapur, Hubballi | `Civic@12345` |

`MUNICIPAL_OFFICER` accounts and additional supervisor accounts must be provisioned/configured through the Admin workflow or another controlled administrative process. The seed script does not currently create them.
