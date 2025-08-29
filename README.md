# CivicPulse Backend API

A complete Express.js backend for the CivicPulse community engagement platform, built with Node.js, SQLite, and JWT authentication.

## Features

- 🔐 **JWT Authentication** with HTTP-only cookies
- 👥 **User Management** with role-based access control
- 📝 **Issue Management** with CRUD operations
- 💬 **Comment System** with nested replies
- 🗳️ **Voting System** for issues
- 🚩 **Content Flagging** for moderation
- 📊 **Admin Dashboard** with analytics
- 📁 **File Upload** for issue images
- 🔍 **Advanced Filtering** and pagination
- 📈 **Activity Logging** for audit trails

## Tech Stack

- **Runtime**: Node.js with ES6 modules
- **Framework**: Express.js
- **Database**: SQLite3
- **Authentication**: JWT + bcrypt
- **File Upload**: Multer
- **CORS**: Cross-origin resource sharing
- **Development**: Nodemon for hot reloading

## Quick Start

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn

### Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start the development server:**
   ```bash
   npm run dev
   ```

3. **Start the production server:**
   ```bash
   npm start
   ```

The server will start on `http://localhost:5000` by default.

## API Endpoints

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register a new user |
| POST | `/api/auth/login` | Login user |
| POST | `/api/auth/logout` | Logout user |
| GET | `/api/auth/me` | Get current user profile |
| POST | `/api/auth/verify-email/:token` | Verify email address |
| POST | `/api/auth/forgot-password` | Request password reset |
| POST | `/api/auth/reset-password/:token` | Reset password |
| POST | `/api/auth/update-password` | Update password |

### Issues

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/issues` | Get all issues (with filtering) |
| GET | `/api/issues/:id` | Get single issue |
| POST | `/api/issues` | Create new issue |
| PUT | `/api/issues/:id` | Update issue |
| DELETE | `/api/issues/:id` | Delete issue |
| PATCH | `/api/issues/:id/status` | Update issue status |
| GET | `/api/issues/:id/comments` | Get issue comments |
| POST | `/api/issues/:id/comments` | Add comment to issue |
| POST | `/api/issues/:id/flag` | Flag an issue |
| GET | `/api/issues/categories` | Get all categories |

### Votes

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/votes/:issueId` | Cast a vote on an issue |
| GET | `/api/votes/:issueId/results` | Get vote results |
| GET | `/api/votes/:issueId/voters` | Get voters (admin/moderator) |
| GET | `/api/votes/statistics` | Get vote statistics (admin/moderator) |

### Admin

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/dashboard` | Get dashboard statistics |
| GET | `/api/admin/users` | Get all users |
| GET | `/api/admin/users/:id` | Get single user |
| PUT | `/api/admin/users/:id` | Update user |
| DELETE | `/api/admin/users/:id` | Delete user |
| GET | `/api/admin/categories` | Get all categories |
| POST | `/api/admin/categories` | Create category |
| PUT | `/api/admin/categories/:id` | Update category |
| DELETE | `/api/admin/categories/:id` | Delete category |
| GET | `/api/admin/flagged-issues` | Get flagged issues |
| POST | `/api/admin/flagged-issues/:id/resolve` | Resolve flagged issue |
| GET | `/api/admin/flagged-comments` | Get flagged comments |
| POST | `/api/admin/flagged-comments/:id/resolve` | Resolve flagged comment |
| GET | `/api/admin/activity-logs` | Get activity logs |

## Database Schema

### Users
- `id` (Primary Key)
- `username` (Unique)
- `email` (Unique)
- `passwordHash`
- `role` (user, moderator, admin)
- `isVerified` (Boolean)
- `createdAt`, `updatedAt`

### Categories
- `id` (Primary Key)
- `name` (Unique)
- `description`
- `color`
- `createdAt`, `updatedAt`

### Issues
- `id` (Primary Key)
- `title`
- `description`
- `categoryId` (Foreign Key)
- `status` (open, in_progress, resolved, closed)
- `priority` (low, medium, high, urgent)
- `location`, `latitude`, `longitude`
- `imageUrl`
- `authorId` (Foreign Key)
- `createdAt`, `updatedAt`

### Comments
- `id` (Primary Key)
- `content`
- `issueId` (Foreign Key)
- `authorId` (Foreign Key)
- `parentId` (Foreign Key for replies)
- `createdAt`, `updatedAt`

### Votes
- `id` (Primary Key)
- `issueId` (Foreign Key)
- `userId` (Foreign Key)
- `voteType` (upvote, downvote)
- `createdAt`

### Flags
- `id` (Primary Key)
- `type` (issue, comment)
- `targetId`
- `reporterId` (Foreign Key)
- `reason`
- `status` (pending, resolved, dismissed)
- `resolvedBy` (Foreign Key)
- `resolution`
- `createdAt`, `updatedAt`

### Activity Logs
- `id` (Primary Key)
- `userId` (Foreign Key)
- `action`
- `resourceType`
- `resourceId`
- `details`
- `ipAddress`
- `userAgent`
- `createdAt`

## Authentication

The API uses JWT tokens stored in HTTP-only cookies for security. The authentication flow:

1. **Register/Login**: Returns JWT token in HTTP-only cookie
2. **Protected Routes**: Require valid JWT token in cookie
3. **Logout**: Clears the JWT cookie

### Role-Based Access Control

- **User**: Can create issues, comment, vote, flag content
- **Moderator**: Can manage flagged content, view analytics
- **Admin**: Full access to all features including user management

## File Upload

The API supports image uploads for issues using Multer:

- **Max file size**: 5MB
- **Allowed types**: Images only (JPEG, PNG, GIF, etc.)
- **Storage**: Local file system in `/uploads` directory
- **Access**: Files served statically at `/uploads/filename`

## Environment Variables

Create a `.env` file in the root directory:

```env
NODE_ENV=development
PORT=5000
JWT_SECRET=your-super-secret-jwt-key-change-in-production
```

## Development

### Project Structure

```
backend/
├── config/
│   └── database.js          # Database configuration and helpers
├── middleware/
│   ├── auth.js              # Authentication middleware
│   └── errorHandler.js      # Error handling middleware
├── routes/
│   ├── auth.js              # Authentication routes
│   ├── issues.js            # Issue management routes
│   ├── votes.js             # Voting routes
│   └── admin.js             # Admin routes
├── uploads/                 # File upload directory
├── database.sqlite          # SQLite database file
├── server.js                # Main server file
├── package.json
└── README.md
```

### Available Scripts

- `npm start`: Start production server
- `npm run dev`: Start development server with nodemon
- `npm test`: Run tests (not implemented yet)

## API Response Format

All API responses follow a consistent format:

### Success Response
```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": { ... },
  "pagination": { ... } // Optional
}
```

### Error Response
```json
{
  "success": false,
  "message": "Error description"
}
```

## CORS Configuration

The API is configured to accept requests from:
- Development: `http://localhost:3000`, `http://localhost:5173`
- Production: Configure in `server.js`

## Security Features

- **HTTP-only cookies** for JWT storage
- **Password hashing** with bcrypt (12 rounds)
- **Input validation** on all endpoints
- **SQL injection protection** with parameterized queries
- **CORS protection** with specific origins
- **File upload restrictions** (size and type)
- **Role-based access control**

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

This project is licensed under the ISC License.
