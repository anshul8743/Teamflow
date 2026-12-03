# TeamFlow: Project Management SaaS

A Trello/Asana-style project management app. Built with **HTML, CSS, vanilla JavaScript, Node.js, Express and MongoDB**.

## Phase 1 (this version): Accounts
- Register, log in, log out
- JWT access token (15 min) + rotating refresh token (7 days) in httpOnly cookies
- Forgot / reset password (hashed, 15-minute, single-use token; signs out all devices)
- Edit profile, change password, upload profile picture (JPG/PNG/WebP, max 2 MB)
- Rate limiting on auth routes, Zod validation, Helmet security headers, bcrypt (cost 12)

## Run locally
```bash
npm install
cp .env.example .env     # then set two long random JWT secrets
npm run dev              # http://localhost:3000
```
Requires Node 18+ and a running MongoDB (local or Atlas URI in `MONGO_URI`).
With no SMTP settings, password-reset emails are printed in the server console.

## API
| Method | Route | Auth | Purpose |
|---|---|---|---|
| POST | /api/auth/register | no | Create account |
| POST | /api/auth/login | no | Log in |
| POST | /api/auth/refresh | cookie | Rotate tokens |
| POST | /api/auth/logout | no | Log out |
| POST | /api/auth/forgot-password | no | Email reset link |
| POST | /api/auth/reset-password | no | Set new password |
| GET | /api/users/me | yes | Current user |
| PATCH | /api/users/me | yes | Update name/email |
| PATCH | /api/users/me/password | yes | Change password |
| POST | /api/users/me/avatar | yes | Upload picture |

## Roadmap
Workspaces and roles, invitations, projects, Kanban boards, tasks, comments, activity log.
