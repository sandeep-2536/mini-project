# Civic Issue — Database Management Systems (DBMS) Architecture

This directory documents the database design, normalization rationale, ACID transactional integrity, and indexing strategies powering the **Civic Issue Management Platform**.

---

## 1. Relational Schema & Normalization Analysis

The database schema strictly adheres to **Third Normal Form (3NF)** and **Boyce-Codd Normal Form (BCNF)** to eliminate update, insertion, and deletion anomalies.

```mermaid
erDiagram
    users ||--o{ complaints : "submits"
    users ||--o{ assignments : "assigned_to"
    users ||--o{ resolution_verification : "verifies"
    departments ||--o{ complaints : "handles"
    locations ||--o{ complaints : "located_at"
    complaints ||--o{ assignments : "assigned"
    complaints ||--o{ resolution_verification : "resolved_by"

    users {
        bigint user_id PK
        enum role_name
        varchar name
        varchar email UK
        varchar password_hash
    }
    departments {
        bigint department_id PK
        varchar department_name UK
        smallint sla_hours
    }
    locations {
        bigint location_id PK
        varchar address
        varchar city
        decimal latitude
        decimal longitude
    }
    complaints {
        bigint complaint_id PK
        bigint user_id FK
        bigint department_id FK
        bigint location_id FK
        varchar title
        varchar category
        decimal priority_score
        enum status
    }
    assignments {
        bigint assignment_id PK
        bigint complaint_id FK
        bigint user_id FK
    }
    resolution_verification {
        bigint resolution_id PK
        bigint complaint_id FK
        bigint verified_by FK
        enum verification_status
    }
```

### Normalization Justification
1. **1NF (First Normal Form):**
   - All attribute values are atomic.
   - Repeating groups are eliminated. Location data (`address`, `city`, `zip_code`, `coordinates`) is separated from user and complaint tables.
2. **2NF (Second Normal Form):**
   - Tables use single-column surrogate primary keys (`user_id`, `complaint_id`, `department_id`, etc.).
   - No partial functional dependencies exist.
3. **3NF (Third Normal Form):**
   - Transitive dependencies are removed.
   - For instance, department SLA does not reside inside the `complaints` table; it resides in `departments`, preventing update anomalies when SLA standards are modified.
4. **BCNF (Boyce-Codd Normal Form):**
   - For every functional dependency $X \to Y$, $X$ is a superkey.

---

## 2. ACID Transactions in Complaint Intake (FR-02)

File: [`transactions_acid.sql`](file:///d:/mini-proj/nagrikvoice-auth-rbac/dbms/transactions_acid.sql)

Complaint submission requires creating records in two independent tables: `locations` and `complaints`. To prevent orphaned location records or complaint records with invalid location pointers, an **ACID transaction** is executed:

- **Atomicity:** `START TRANSACTION` ensures both the location insert and complaint insert succeed together. If either fails, `ROLLBACK` reverts both operations.
- **Consistency:** Database foreign-key constraints (`fk_complaints_user`, `fk_complaints_location`, `fk_complaints_department`) enforce referential integrity before committing.
- **Isolation:** Executed with InnoDB default isolation (`REPEATABLE READ`), preventing dirty reads and non-repeatable reads.
- **Durability:** Once `COMMIT` executes, the write-ahead log (WAL) and InnoDB redo logs guarantee permanence even across system power failures.

---

## 3. Concurrency Control & Row Locking

When multiple supervisors triage and dispatch complaints, concurrent updates can lead to lost updates or double assignments:
- Civic Issue utilizes **Pessimistic Row Locking** via:
  ```sql
  SELECT complaint_id, status FROM complaints WHERE complaint_id = ? FOR UPDATE;
  ```
- This places an exclusive write lock on the target complaint row until the assignment transaction commits, preventing race conditions between concurrent supervisor sessions.

---

## 4. Indexing & Query Optimization

File: [`indexing_optimization.sql`](file:///d:/mini-proj/nagrikvoice-auth-rbac/dbms/indexing_optimization.sql)

| Index Name | Table | Columns | Strategy & Purpose |
|---|---|---|---|
| `PRIMARY` | `complaints` | `complaint_id` | Clustered B-Tree index for $\mathcal{O}(1)$ row retrieval. |
| `idx_complaints_user` | `complaints` | `(user_id)` | Allows citizens to fetch their complaints in $\mathcal{O}(\log N)$ without full-table scan. |
| `idx_complaints_department_status` | `complaints` | `(department_id, status)` | Composite index covering department supervisor filter queries. |
| `idx_complaints_priority_created` | `complaints` | `(priority_score DESC, created_at ASC)` | Index-sorted dispatch queue retrieval avoiding costly in-memory `filesort`. |
| `idx_locations_city_zip` | `locations` | `(city, zip_code)` | Speeds up geo-spatial queries and civic boundary filtering. |

---

## Testing SQL Scripts

To inspect execution plans:
```bash
mysql -u root -p nagrikvoice < dbms/indexing_optimization.sql
```


## Verification & Assignment Workflow (`dbms/verification_workflow_transactions.sql`)

### Stored Procedures for Two-Phase Verification Protocol:
1. `sp_assign_complaint_to_officer`:
   - Validates complaint status not `CLOSED`.
   - Records audit entry in `assignments`.
   - Atomically updates `complaints.status = 'ASSIGNED'`.
2. `sp_submit_officer_resolution`:
   - Validates assigned officer authorization.
   - Upserts `resolution_verification` with status `PENDING` and photographic proof.
   - Atomically transitions complaint status to `RESOLVED`.
3. `sp_verify_resolution_audit`:
   - Implements supervisor approval / rejection isolation.
   - **On Approve**: Sets `verification_status = 'VERIFIED'` and `complaints.status = 'CLOSED'`.
   - **On Reject**: Sets `verification_status = 'REJECTED'`, stores supervisor remarks, and rolls back `complaints.status = 'IN_PROGRESS'` to mandate field officer rework.
