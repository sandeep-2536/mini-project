
# Civic Issue — Database Management Systems (DBMS) Architecture

This document describes the Database Management System (DBMS) concepts implemented in the **Civic Issue — Civic Issue Management and RBAC Platform (NagrikVoice)**.

The database layer is responsible for storing citizen information, departments, complaint records, geographical details, officer assignments, and complaint resolution verification records.

The DBMS implementation demonstrates the following concepts:

- Entity Relationship (ER) Modelling
- Database Normalization
- ACID Properties
- Transaction Management
- Concurrency Control
- Database Indexing and Query Optimization
- Stored Procedures
- Transaction-Based Complaint Assignment and Verification

---

## 1. Database Design and ER Modelling

The Civic Issue platform uses a relational database to maintain structured information about users, departments, complaints, locations, assignments, and resolution verification.

### 1.1 Main Database Entities

The database consists of the following major entities:

| Entity | Description |
|---|---|
| Users | Stores information about citizens, municipal officers, field officers, supervisors, and administrators. |
| Departments | Stores department information responsible for handling complaints. |
| Locations | Stores geographical information associated with complaints. |
| Complaints | Stores complaint details submitted by citizens. |
| Assignments | Maintains the relationship between complaints and assigned officers. |
| Resolution Verification | Stores information related to the verification of submitted complaint resolutions. |

### 1.2 Entity Relationship Diagram

The following diagram represents the logical relationships between the major database entities.

```mermaid
erDiagram
    USERS ||--o{ COMPLAINTS : submits
    DEPARTMENTS ||--o{ COMPLAINTS : handles
    LOCATIONS ||--o{ COMPLAINTS : identifies
    COMPLAINTS ||--o{ ASSIGNMENTS : has
    USERS ||--o{ ASSIGNMENTS : receives
    ASSIGNMENTS ||--o{ RESOLUTION_VERIFICATION : undergoes
    USERS ||--o{ RESOLUTION_VERIFICATION : verifies

    USERS {
        int user_id PK
        string name
        string email
        string role
    }

    DEPARTMENTS {
        int department_id PK
        string department_name
    }

    LOCATIONS {
        int location_id PK
        string city
        string zip_code
    }

    COMPLAINTS {
        int complaint_id PK
        int user_id FK
        int department_id FK
        int location_id FK
        string status
    }

    ASSIGNMENTS {
        int assignment_id PK
        int complaint_id FK
        int officer_id FK
    }

    RESOLUTION_VERIFICATION {
        int verification_id PK
        int assignment_id FK
        int verifier_id FK
        string verification_status
    }
```



### 1.3 Database Relationships

- A user can submit multiple complaints.
- A department can handle multiple complaints.
- A location can be associated with multiple complaints.
- A complaint can have assignment records.
- An officer can receive multiple complaint assignments.
- An assignment can undergo resolution verification.
- A verifier can verify multiple submitted resolutions.

---

## 2. Database Normalization

Database normalization is used to organize relational tables and reduce data redundancy and update anomalies.

The Civic Issue database design follows normalization principles, with the intended design structured up to **Third Normal Form (3NF) and Boyce-Codd Normal Form (BCNF)**.

### 2.1 First Normal Form (1NF)

A relation satisfies 1NF when:

- Each column contains atomic values.
- Each record is uniquely identifiable.
- There are no repeating groups or multi-valued attributes in a single field.

**Application in Civic Issue:**

User information, department information, and complaint information are maintained as structured records rather than storing multiple unrelated values in one column.

### 2.2 Second Normal Form (2NF)

A relation satisfies 2NF when:

- It already satisfies 1NF.
- Every non-key attribute is fully dependent on the entire candidate key.
- Partial dependencies are eliminated.

**Application in Civic Issue:**

Information about users, departments, and complaints is separated into their respective entities to avoid storing unrelated attributes together.

### 2.3 Third Normal Form (3NF)

A relation satisfies 3NF when:

- It already satisfies 2NF.
- There are no transitive dependencies of non-key attributes on a candidate key.

**Application in Civic Issue:**

Department and location information are maintained separately from complaint records and connected through relationships.

This reduces unnecessary duplication of department and geographical information.

### 2.4 Boyce-Codd Normal Form (BCNF)

A relation satisfies BCNF when every determinant is a candidate key.

**Application in Civic Issue:**

The database design aims to ensure that functional dependencies are maintained through appropriate keys and relationships.

---

## 3. ACID Properties and Transaction Management

ACID properties ensure reliable database transactions, particularly when multiple operations must succeed or fail together.

The Civic Issue platform applies transaction management to complaint-related database operations.

### 3.1 Atomicity

Atomicity ensures that a transaction is treated as a single unit.

For example, during complaint registration, related database operations should either complete successfully together or be rolled back if an operation fails.

### 3.2 Consistency

Consistency ensures that database constraints and relationships remain valid before and after a transaction.

For example:

- A complaint must reference valid related records.
- Foreign key relationships must remain valid.
- Invalid transaction operations must not leave inconsistent records.

### 3.3 Isolation

Isolation ensures that concurrent transactions do not interfere with one another in a way that produces inconsistent results.

For example, when multiple users or officers perform operations on complaint records, transaction isolation helps protect the correctness of the data.

### 3.4 Durability

Durability ensures that committed database changes remain stored even after a system failure or restart.

### 3.5 ACID Transaction Implementation

The SQL implementation for the complaint intake transaction is available in:

**File:** `transactions_acid.sql`

[View transactions_acid.sql](transactions_acid.sql)

This SQL file demonstrates transaction handling for the complaint intake process.

---

## 4. Concurrency Control

Concurrency control is used to manage simultaneous database operations and prevent conflicting updates.

In Civic Issue, concurrency control is particularly important when multiple officers or administrators interact with complaint records.

### 4.1 Row-Level Locking

The database uses the `SELECT ... FOR UPDATE` approach to lock selected records during a transaction.

Example:

```sql
START TRANSACTION;

SELECT *
FROM complaints
WHERE complaint_id = 1
FOR UPDATE;

-- Perform the required complaint update here.

COMMIT;
```

The selected row is locked for the duration of the transaction, helping prevent conflicting updates from other transactions.

### 4.2 Benefits

- Prevents conflicting updates to locked records.
- Helps maintain consistency during complaint assignment.
- Supports safe concurrent operations.
- Reduces the possibility of two transactions modifying the same record simultaneously.

The actual locking statements and transaction logic should be followed from the relevant SQL implementation.

---

## 5. Database Indexing and Query Optimization

Indexes improve database query performance by reducing the amount of data that must be scanned to locate matching records.

The Civic Issue platform uses indexes for frequently accessed complaint, department, user, and location information.

### 5.1 Indexing Strategy

| Index | Purpose |
|---|---|
| Primary Key Index | Uniquely identifies records in a table. |
| `idx_complaints_user` | Supports complaint retrieval based on the associated user. |
| `idx_complaints_department_status` | Supports filtering complaints by department and status. |
| `idx_complaints_priority_created` | Supports complaint retrieval based on priority and creation time. |
| `idx_locations_city_zip` | Supports location searches using city and ZIP code. |

### 5.2 Why Indexing Is Important

- Improves frequently executed SELECT queries.
- Helps retrieve complaints efficiently.
- Supports department-wise complaint filtering.
- Improves searches based on geographical information.
- Reduces unnecessary full-table scans when an appropriate index is used.

Indexes may introduce additional storage requirements and can increase the cost of INSERT, UPDATE, and DELETE operations. Therefore, they should be selected based on query requirements.

### 5.3 Indexing SQL Implementation

The indexing and query optimization implementation is available in:

**File:** `indexing_optimization.sql`

[View indexing_optimization.sql](indexing_optimization.sql)

### 5.4 Execute the Indexing Script

Run the following command from the project directory:

```bash
mysql -u root -p nagrikvoice < dbms/indexing_optimization.sql
```

Enter the MySQL password when prompted.

---

## 6. Transaction-Based Complaint Assignment and Verification

The Civic Issue platform includes a complaint assignment and resolution verification workflow.

Database transactions help maintain consistency when complaints are assigned to field officers and when submitted resolutions are reviewed.

The SQL implementation is available in:

**File:** `verification_workflow_transactions.sql`

[View verification_workflow_transactions.sql](verification_workflow_transactions.sql)

### 6.1 Stored Procedure: `sp_assign_complaint_to_officer`

This procedure handles the assignment of a complaint to a field officer.

Its purpose is to manage the database operations associated with complaint assignment while maintaining transaction consistency.

### 6.2 Stored Procedure: `sp_submit_officer_resolution`

This procedure handles the submission of a complaint resolution by an assigned field officer.

It supports recording the officer's resolution submission as part of the complaint workflow.

### 6.3 Stored Procedure: `sp_verify_resolution_audit`

This procedure handles the verification and auditing of submitted complaint resolutions.

It supports the review process, including approval and rejection outcomes.

### 6.4 Complaint Workflow

The general database workflow is:

```text
Citizen submits complaint
          |
          v
Complaint record stored
          |
          v
Complaint assigned to field officer
          |
          v
Field officer works on complaint
          |
          v
Officer submits resolution
          |
          v
Resolution verification
          |
          v
     +----+----+
     |         |
  Approved  Rejected
     |         |
     v         v
Complaint   Further action
completed   / review
```

### 6.5 Transaction Management Benefits

- Helps maintain consistency during assignment operations.
- Supports reliable resolution submission.
- Maintains verification-related records.
- Helps prevent incomplete database updates.
- Supports auditing of complaint resolution decisions.

---

## 7. Database Management System Features Demonstrated

The following DBMS concepts are demonstrated through the Civic Issue project:

| DBMS Concept | Implementation |
|---|---|
| Relational Database Design | Users, Departments, Locations, Complaints, Assignments, and Resolution Verification |
| ER Modelling | Entity relationships between major database tables |
| Normalization | 1NF, 2NF, 3NF, and BCNF design principles |
| ACID Properties | Transaction-based complaint intake |
| Atomicity | Transaction commit and rollback |
| Consistency | Database constraints and relationships |
| Isolation | Transaction isolation and row-level locking |
| Durability | Committed database records |
| Concurrency Control | `SELECT ... FOR UPDATE` |
| Indexing | Complaint, user, department, and location indexes |
| Query Optimization | Index-supported data retrieval |
| Stored Procedures | Complaint assignment and resolution verification |
| Transaction Management | Assignment, resolution submission, and verification workflows |

---

## 8. Project DBMS File Structure

The DBMS-related files are organized as follows:

```text
dbms/
│
├── README.md
│
├── transactions_acid.sql
│
├── indexing_optimization.sql
│
└── verification_workflow_transactions.sql
```

| File | Description |
|---|---|
| `README.md` | DBMS architecture and implementation documentation |
| `transactions_acid.sql` | ACID transaction implementation |
| `indexing_optimization.sql` | Database indexing and query optimization |
| `verification_workflow_transactions.sql` | Transaction-based complaint assignment, resolution submission, and verification |

---

## 9. Conclusion

The DBMS component of the Civic Issue platform provides a structured and reliable approach to managing complaint-related information.

Through relational database design, normalization, ACID transactions, concurrency control, indexing, and stored procedures, the database supports the major operations of the grievance management system.

These DBMS concepts help maintain data integrity, reduce redundancy, support concurrent operations, and improve the efficiency of complaint retrieval and processing.
