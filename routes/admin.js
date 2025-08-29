import express from 'express';
import { dbRun, dbGet, dbAll } from '../config/database.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();

// GET /api/admin/categories - Get all categories
router.get('/categories', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const categories = await dbAll(`
    SELECT 
      c.*,
      COUNT(i.id) as issueCount
    FROM categories c
    LEFT JOIN issues i ON c.id = i.categoryId
    GROUP BY c.id, c.name, c.description, c.color, c.createdAt, c.updatedAt
    ORDER BY c.name ASC
  `);

  res.json({
    success: true,
    data: categories
  });
}));

// GET /api/admin/flagged-issues - Get flagged issues
router.get('/flagged-issues', authMiddleware, requireRole(['admin', 'moderator']), asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, status = 'pending' } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = ['f.type = ?'];
  let params = ['issue'];

  if (status) {
    whereConditions.push('f.status = ?');
    params.push(status);
  }

  const whereClause = 'WHERE ' + whereConditions.join(' AND ');

  // Get total count
  const countResult = await dbGet(`
    SELECT COUNT(*) as total 
    FROM flags f
    ${whereClause}
  `, params);

  // Get flagged issues
  const flaggedIssues = await dbAll(`
    SELECT 
      f.*,
      i.title as issueTitle,
      i.description as issueDescription,
      i.status as issueStatus,
      u.username as reporterName,
      au.username as authorName
    FROM flags f
    LEFT JOIN issues i ON f.targetId = i.id
    LEFT JOIN users u ON f.reporterId = u.id
    LEFT JOIN users au ON i.authorId = au.id
    ${whereClause}
    ORDER BY f.createdAt DESC
    LIMIT ? OFFSET ?
  `, [...params, parseInt(limit), offset]);

  res.json({
    success: true,
    data: flaggedIssues,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: countResult.total,
      pages: Math.ceil(countResult.total / limit)
    }
  });
}));

// GET /api/admin/flagged-comments - Get flagged comments
router.get('/flagged-comments', authMiddleware, requireRole(['admin', 'moderator']), asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, status = 'pending' } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = ['f.type = ?'];
  let params = ['comment'];

  if (status) {
    whereConditions.push('f.status = ?');
    params.push(status);
  }

  const whereClause = 'WHERE ' + whereConditions.join(' AND ');

  // Get total count
  const countResult = await dbGet(`
    SELECT COUNT(*) as total 
    FROM flags f
    ${whereClause}
  `, params);

  // Get flagged comments
  const flaggedComments = await dbAll(`
    SELECT 
      f.*,
      c.content as commentContent,
      c.createdAt as commentCreatedAt,
      i.title as issueTitle,
      u.username as reporterName,
      cu.username as commentAuthorName
    FROM flags f
    LEFT JOIN comments c ON f.targetId = c.id
    LEFT JOIN issues i ON c.issueId = i.id
    LEFT JOIN users u ON f.reporterId = u.id
    LEFT JOIN users cu ON c.authorId = cu.id
    ${whereClause}
    ORDER BY f.createdAt DESC
    LIMIT ? OFFSET ?
  `, [...params, parseInt(limit), offset]);

  res.json({
    success: true,
    data: flaggedComments,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: countResult.total,
      pages: Math.ceil(countResult.total / limit)
    }
  });
}));

// GET /api/admin/activity-logs - Get activity logs
router.get('/activity-logs', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 50,
    userId,
    action,
    resourceType,
    startDate,
    endDate
  } = req.query;

  const offset = (page - 1) * limit;
  let whereConditions = [];
  let params = [];

  if (userId) {
    whereConditions.push('al.userId = ?');
    params.push(userId);
  }

  if (action) {
    whereConditions.push('al.action = ?');
    params.push(action);
  }

  if (resourceType) {
    whereConditions.push('al.resourceType = ?');
    params.push(resourceType);
  }

  if (startDate) {
    whereConditions.push('al.createdAt >= ?');
    params.push(startDate);
  }

  if (endDate) {
    whereConditions.push('al.createdAt <= ?');
    params.push(endDate);
  }

  const whereClause = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

  // Get total count
  const countResult = await dbGet(`
    SELECT COUNT(*) as total 
    FROM activity_logs al
    ${whereClause}
  `, params);

  // Get activity logs
  const logs = await dbAll(`
    SELECT 
      al.*,
      u.username
    FROM activity_logs al
    LEFT JOIN users u ON al.userId = u.id
    ${whereClause}
    ORDER BY al.createdAt DESC
    LIMIT ? OFFSET ?
  `, [...params, parseInt(limit), offset]);

  res.json({
    success: true,
    data: logs,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: countResult.total,
      pages: Math.ceil(countResult.total / limit)
    }
  });
}));

// GET /api/admin/dashboard - Get dashboard statistics
router.get('/dashboard', authMiddleware, requireRole(['admin', 'moderator']), asyncHandler(async (req, res) => {
  // Get total counts
  const totalUsers = await dbGet('SELECT COUNT(*) as count FROM users');
  const totalIssues = await dbGet('SELECT COUNT(*) as count FROM issues');
  const totalComments = await dbGet('SELECT COUNT(*) as count FROM comments');
  const totalVotes = await dbGet('SELECT COUNT(*) as count FROM votes');

  // Get recent activity
  const recentIssues = await dbAll(`
    SELECT 
      i.*,
      u.username as authorName,
      c.name as categoryName
    FROM issues i
    LEFT JOIN users u ON i.authorId = u.id
    LEFT JOIN categories c ON i.categoryId = c.id
    ORDER BY i.createdAt DESC
    LIMIT 5
  `);

  const recentUsers = await dbAll(`
    SELECT id, username, email, role, createdAt
    FROM users
    ORDER BY createdAt DESC
    LIMIT 5
  `);

  // Get issues by status
  const issuesByStatus = await dbAll(`
    SELECT 
      status,
      COUNT(*) as count
    FROM issues
    GROUP BY status
    ORDER BY count DESC
  `);

  // Get issues by category
  const issuesByCategory = await dbAll(`
    SELECT 
      c.name as categoryName,
      c.color as categoryColor,
      COUNT(i.id) as count
    FROM categories c
    LEFT JOIN issues i ON c.id = i.categoryId
    GROUP BY c.id, c.name, c.color
    ORDER BY count DESC
  `);

  // Get pending flags
  const pendingFlags = await dbGet(`
    SELECT COUNT(*) as count 
    FROM flags 
    WHERE status = 'pending'
  `);

  res.json({
    success: true,
    data: {
      overview: {
        totalUsers: totalUsers.count,
        totalIssues: totalIssues.count,
        totalComments: totalComments.count,
        totalVotes: totalVotes.count,
        pendingFlags: pendingFlags.count
      },
      recentActivity: {
        issues: recentIssues,
        users: recentUsers
      },
      analytics: {
        issuesByStatus,
        issuesByCategory
      }
    }
  });
}));

// GET /api/admin/users - Get all users with pagination and filtering
router.get('/users', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    search,
    role,
    sortBy = 'createdAt',
    sortOrder = 'DESC'
  } = req.query;

  const offset = (page - 1) * limit;
  const validSortFields = ['createdAt', 'username', 'email', 'role'];
  const validSortOrders = ['ASC', 'DESC'];
  
  const sortField = validSortFields.includes(sortBy) ? sortBy : 'createdAt';
  const order = validSortOrders.includes(sortOrder.toUpperCase()) ? sortOrder.toUpperCase() : 'DESC';

  let whereConditions = [];
  let params = [];

  if (search) {
    whereConditions.push('(username LIKE ? OR email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  if (role) {
    whereConditions.push('role = ?');
    params.push(role);
  }

  const whereClause = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

  // Get total count
  const countResult = await dbGet(`SELECT COUNT(*) as total FROM users ${whereClause}`, params);
  const total = countResult.total;

  // Get users with activity counts
  const users = await dbAll(`
    SELECT 
      u.*,
      COALESCE(issues.count, 0) as issueCount,
      COALESCE(comments.count, 0) as commentCount,
      COALESCE(votes.count, 0) as voteCount
    FROM users u
    LEFT JOIN (
      SELECT authorId, COUNT(*) as count 
      FROM issues 
      GROUP BY authorId
    ) issues ON u.id = issues.authorId
    LEFT JOIN (
      SELECT authorId, COUNT(*) as count 
      FROM comments 
      GROUP BY authorId
    ) comments ON u.id = comments.authorId
    LEFT JOIN (
      SELECT userId, COUNT(*) as count 
      FROM votes 
      GROUP BY userId
    ) votes ON u.id = votes.userId
    ${whereClause}
    ORDER BY ${sortField} ${order}
    LIMIT ? OFFSET ?
  `, [...params, parseInt(limit), offset]);

  res.json({
    success: true,
    data: users,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit)
    }
  });
}));

// GET /api/admin/users/:id - Get single user
router.get('/users/:id', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { id } = req.params;

  const user = await dbGet(`
    SELECT 
      u.*,
      COALESCE(issues.count, 0) as issueCount,
      COALESCE(comments.count, 0) as commentCount,
      COALESCE(votes.count, 0) as voteCount
    FROM users u
    LEFT JOIN (
      SELECT authorId, COUNT(*) as count 
      FROM issues 
      GROUP BY authorId
    ) issues ON u.id = issues.authorId
    LEFT JOIN (
      SELECT authorId, COUNT(*) as count 
      FROM comments 
      GROUP BY authorId
    ) comments ON u.id = comments.authorId
    LEFT JOIN (
      SELECT userId, COUNT(*) as count 
      FROM votes 
      GROUP BY userId
    ) votes ON u.id = votes.userId
    WHERE u.id = ?
  `, [id]);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  // Get user's recent activity
  const recentIssues = await dbAll(`
    SELECT id, title, status, createdAt
    FROM issues
    WHERE authorId = ?
    ORDER BY createdAt DESC
    LIMIT 5
  `, [id]);

  const recentComments = await dbAll(`
    SELECT c.id, c.content, c.createdAt, i.title as issueTitle
    FROM comments c
    LEFT JOIN issues i ON c.issueId = i.id
    WHERE c.authorId = ?
    ORDER BY c.createdAt DESC
    LIMIT 5
  `, [id]);

  res.json({
    success: true,
    data: {
      user,
      recentActivity: {
        issues: recentIssues,
        comments: recentComments
      }
    }
  });
}));

// PUT /api/admin/users/:id - Update user
router.put('/users/:id', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { username, email, role, isVerified } = req.body;

  const user = await dbGet('SELECT id FROM users WHERE id = ?', [id]);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  // Check if username/email already exists
  if (username || email) {
    const existingUser = await dbGet(
      'SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?',
      [username, email, id]
    );
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'Username or email already exists'
      });
    }
  }

  const updateFields = [];
  const params = [];

  if (username) {
    updateFields.push('username = ?');
    params.push(username);
  }
  if (email) {
    updateFields.push('email = ?');
    params.push(email);
  }
  if (role) {
    updateFields.push('role = ?');
    params.push(role);
  }
  if (typeof isVerified === 'boolean') {
    updateFields.push('isVerified = ?');
    params.push(isVerified ? 1 : 0);
  }

  if (updateFields.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'No fields to update'
    });
  }

  updateFields.push('updatedAt = CURRENT_TIMESTAMP');
  params.push(id);

  await dbRun(`UPDATE users SET ${updateFields.join(', ')} WHERE id = ?`, params);

  const updatedUser = await dbGet('SELECT * FROM users WHERE id = ?', [id]);

  res.json({
    success: true,
    message: 'User updated successfully',
    data: updatedUser
  });
}));

// DELETE /api/admin/users/:id - Delete user
router.delete('/users/:id', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { id } = req.params;

  const user = await dbGet('SELECT id FROM users WHERE id = ?', [id]);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  await dbRun('DELETE FROM users WHERE id = ?', [id]);

  res.json({
    success: true,
    message: 'User deleted successfully'
  });
}));



// POST /api/admin/categories - Create category
router.post('/categories', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { name, description, color = '#3B82F6' } = req.body;

  if (!name) {
    return res.status(400).json({
      success: false,
      message: 'Category name is required'
    });
  }

  // Check if category already exists
  const existingCategory = await dbGet('SELECT id FROM categories WHERE name = ?', [name]);
  if (existingCategory) {
    return res.status(409).json({
      success: false,
      message: 'Category already exists'
    });
  }

  const result = await dbRun(
    'INSERT INTO categories (name, description, color) VALUES (?, ?, ?)',
    [name, description || null, color]
  );

  const newCategory = await dbGet('SELECT * FROM categories WHERE id = ?', [result.id]);

  res.status(201).json({
    success: true,
    message: 'Category created successfully',
    data: newCategory
  });
}));

// PUT /api/admin/categories/:id - Update category
router.put('/categories/:id', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, description, color } = req.body;

  const category = await dbGet('SELECT id FROM categories WHERE id = ?', [id]);
  if (!category) {
    return res.status(404).json({
      success: false,
      message: 'Category not found'
    });
  }

  // Check if name already exists
  if (name) {
    const existingCategory = await dbGet(
      'SELECT id FROM categories WHERE name = ? AND id != ?',
      [name, id]
    );
    if (existingCategory) {
      return res.status(409).json({
        success: false,
        message: 'Category name already exists'
      });
    }
  }

  const updateFields = [];
  const params = [];

  if (name) {
    updateFields.push('name = ?');
    params.push(name);
  }
  if (description !== undefined) {
    updateFields.push('description = ?');
    params.push(description);
  }
  if (color) {
    updateFields.push('color = ?');
    params.push(color);
  }

  if (updateFields.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'No fields to update'
    });
  }

  updateFields.push('updatedAt = CURRENT_TIMESTAMP');
  params.push(id);

  await dbRun(`UPDATE categories SET ${updateFields.join(', ')} WHERE id = ?`, params);

  const updatedCategory = await dbGet('SELECT * FROM categories WHERE id = ?', [id]);

  res.json({
    success: true,
    message: 'Category updated successfully',
    data: updatedCategory
  });
}));

// DELETE /api/admin/categories/:id - Delete category
router.delete('/categories/:id', authMiddleware, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { id } = req.params;

  const category = await dbGet('SELECT id FROM categories WHERE id = ?', [id]);
  if (!category) {
    return res.status(404).json({
      success: false,
      message: 'Category not found'
    });
  }

  // Check if category has issues
  const issueCount = await dbGet(
    'SELECT COUNT(*) as count FROM issues WHERE categoryId = ?',
    [id]
  );

  if (issueCount.count > 0) {
    return res.status(400).json({
      success: false,
      message: 'Cannot delete category with existing issues'
    });
  }

  await dbRun('DELETE FROM categories WHERE id = ?', [id]);

  res.json({
    success: true,
    message: 'Category deleted successfully'
  });
}));



// POST /api/admin/flagged-issues/:id/resolve - Resolve flagged issue
router.post('/flagged-issues/:id/resolve', authMiddleware, requireRole(['admin', 'moderator']), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, resolution } = req.body;

  if (!status || !['resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'Valid status is required'
    });
  }

  const flag = await dbGet('SELECT * FROM flags WHERE id = ? AND type = ?', [id, 'issue']);
  if (!flag) {
    return res.status(404).json({
      success: false,
      message: 'Flagged issue not found'
    });
  }

  await dbRun(`
    UPDATE flags 
    SET status = ?, resolution = ?, resolvedBy = ?, updatedAt = CURRENT_TIMESTAMP
    WHERE id = ?
  `, [status, resolution || null, req.user.id, id]);

  res.json({
    success: true,
    message: 'Flagged issue resolved successfully'
  });
}));



// POST /api/admin/flagged-comments/:id/resolve - Resolve flagged comment
router.post('/flagged-comments/:id/resolve', authMiddleware, requireRole(['admin', 'moderator']), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, resolution } = req.body;

  if (!status || !['resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'Valid status is required'
    });
  }

  const flag = await dbGet('SELECT * FROM flags WHERE id = ? AND type = ?', [id, 'comment']);
  if (!flag) {
    return res.status(404).json({
      success: false,
      message: 'Flagged comment not found'
    });
  }

  await dbRun(`
    UPDATE flags 
    SET status = ?, resolution = ?, resolvedBy = ?, updatedAt = CURRENT_TIMESTAMP
    WHERE id = ?
  `, [status, resolution || null, req.user.id, id]);

  res.json({
    success: true,
    message: 'Flagged comment resolved successfully'
  });
}));

export default router;
