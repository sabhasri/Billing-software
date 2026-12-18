# Authentication & Authorization Flow Architecture

This document describes the end-to-end authentication and session management architecture for **BillMaster Enterprise POS** (Step 19 - Authentication & Login System).

---

## Authentication Flowchart

```mermaid
flowchart TD
    User([User]) --> LoginPage[Login Page]
    LoginPage --> APILogin[POST /api/auth/login]
    APILogin --> VerifyInput[Verify Email + Password]
    VerifyInput --> BcryptCheck[bcrypt Password Check]
    BcryptCheck --> CreateSession[Create Secure Session]
    CreateSession --> HttpCookie[HTTP-Only Cookie]
    HttpCookie --> Middleware[Middleware]
    Middleware --> ProtectedRoutes[Protected Routes]
    ProtectedRoutes --> CurrentUserService[Current User Service]
```

---

## Architecture Sequence

1. **User**: The client accesses the application interface.
2. **Login Page**: Renders the login UI form requesting user credentials (`email` and `password`).
3. **POST /api/auth/login**: Dispatches authentication credentials securely to the authentication endpoint via HTTPS.
4. **Verify Email + Password**: Server parses request body using Zod schema to validate presence and format of `email` and `password`.
5. **bcrypt Password Check**: Queries user record from PostgreSQL database and compares incoming plain-text password against stored hashed password using `bcrypt.compare()`.
6. **Create Secure Session**: Upon successful validation, issues a cryptographically signed session token containing user ID, role, and store ID.
7. **HTTP-Only Cookie**: Attaches the session token to the response header as an `HttpOnly`, `SameSite=Lax`, `Secure` cookie to protect against XSS attack vectors.
8. **Middleware**: Next.js edge middleware intercepts incoming requests to validate the session cookie on protected page routes and API endpoints.
9. **Protected Routes**: Grants access to authorized pages (`/`, `/pos`, `/products`, `/inventory`, `/settings`, `/reports`, etc.) based on session validity and user permissions.
10. **Current User Service**: `getCurrentUser()` reads and decodes the active session cookie to return logged-in user profile, role permissions matrix, and store details.
