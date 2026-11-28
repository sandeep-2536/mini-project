# Civic Issue Authentication & RBAC — Implementation Notes

## 1. Objective and scope

The objective is to establish the database-backed identity and access-control layer for Civic Issue. The implementation includes:

- Citizen self-registration
- Authentication using email and password
- JWT-based access token issuance
- Logout and current-user lookup
- Four role identities: Citizen, Field Officer, Supervisor, Administrator
- Backend-enforced role authorization
- Role-aware dashboards
- Administrator-only user directory
- Seed data for local testing

This deliverable is intentionally not the full product workflow. It does not implement complaint creation, complaint triage, department routing, officer assignment, resolution submission, or supervisor verification actions.

## 2. Authentication and authorization distinction

**Authentication** verifies identity. The login endpoint finds the account by email and compares the supplied password with the bcrypt hash stored in MySQL.

**Authorization** checks whether an authenticated identity has permission to access a resource. The `authenticate` middleware verifies the JWT and reloads the user's current role from the database. The `requireRole` middleware then checks the role required by a route.

The role is reloaded from MySQL rather than trusted only from the JWT. This means a role change in the database takes effect on the next API request even if the token has not expired.

## 3. Login sequence

1. User enters email and password in the React login page.
2. React sends `POST /api/auth/login`.
3. Express validates the request.
4. MySQL retrieves the account by normalized email.
5. bcrypt compares the submitted password against `password_hash`.
6. Express signs a short-lived JWT containing the user ID, role and email.
7. JWT is sent as an HttpOnly cookie; a separate CSRF cookie is issued.
8. React requests `GET /api/auth/me` and renders the appropriate dashboard.

## 4. Registration sequence

1. User submits name, email, optional phone/address, and password.
2. Backend validates the values and checks email uniqueness.
3. Backend hashes the password with bcrypt (12 salt rounds).
4. Backend inserts the user with role `CITIZEN`.
5. Backend issues an authenticated JWT cookie.

The role is hard-coded server-side during public registration. This prevents a client from registering itself as an administrator or staff member.

## 5. JWT and cookie security

- Access-token lifetime defaults to 15 minutes.
- JWT is signed with a deployment secret and validated for issuer and audience.
- HttpOnly prevents JavaScript from reading the access-token cookie.
- SameSite=Lax reduces cross-site cookie sending.
- State-changing requests require a CSRF token in a custom header.
- CORS allows only the configured frontend origin and credentials.
- Helmet sets common security headers.
- Login and registration are rate-limited.
- Passwords are never returned by APIs.

In production, use HTTPS and set `COOKIE_SECURE=true`. The JWT secret must be a strong random secret held outside source control.

This version uses short-lived stateless access tokens and does not persist refresh tokens. Clearing the browser cookie logs the browser out, but a previously copied JWT cannot be revoked before expiry. A future refresh-token/revocation feature should be designed separately rather than silently changing the six-table ER model.

## 6. RBAC implementation

The backend uses route middleware:

```js
router.get("/users", authenticate, requireRole("ADMIN"), handler);
```

- `authenticate`: verifies token and loads the current account.
- `requireRole("ADMIN")`: rejects authenticated users without the required role with HTTP 403.

Expected HTTP responses:

| Status | Meaning |
|---|---|
| 200 | Request authorized and completed |
| 201 | Account created |
| 400 | Validation failure |
| 401 | Missing, invalid or expired token |
| 403 | Authenticated user lacks required role / CSRF check failed |
| 409 | Duplicate email |
| 429 | Login/register rate limit exceeded |

Frontend route protection is only a presentation layer. The API must remain protected even if a user manually calls endpoints using curl, Postman, or browser developer tools.

## 7. Database mapping

The schema uses the six agreed entities. `users.role_name` stores the role. `complaints` references the reporting user, department and location. `assignments` references a complaint and the assigned user. `resolution_verification` references the complaint and optional verifying user.

The schema adds `created_at` and `updated_at` metadata to users, plus indexes and constraints. These are implementation-supporting columns; the six-entity structure is retained.

## 8. Test plan

Run the API and frontend, then verify:

1. Register a new citizen. Confirm the new row has `role_name = 'CITIZEN'`.
2. Attempt registration with the same email. Expect HTTP 409.
3. Login with valid credentials. Expect success and auth cookies.
4. Login with an incorrect password. Expect HTTP 401.
5. Refresh the page. The app calls `/auth/me`; a valid cookie restores the signed-in view.
6. Visit the admin user directory as a citizen. Expect HTTP 403.
7. Login as the seeded admin. The user directory should load.
8. Logout. The auth cookie is cleared; `/auth/me` should return HTTP 401.
9. Wait for token expiry (or temporarily lower `JWT_EXPIRES_IN`) and verify the API rejects the old token.

## 9. Report evidence to capture

Capture screenshots of:

- MySQL Workbench showing the six tables and foreign-key relationships
- Seeded users with their role names (never show password hashes in a public report)
- Successful citizen registration
- Successful login and role-specific dashboard
- Admin user directory
- Forbidden access attempt by a non-admin
- Logout and unauthenticated response

## 10. Limitations and next phase

This is a focused authentication/RBAC module, not a production-ready end-to-end civic platform. Next implementation phases can introduce permission granularity, refresh-token rotation/revocation, email verification, password recovery, complaint CRUD, assignment workflows, audit events, and supervisor verification. Those additions should be separately specified and tested.
