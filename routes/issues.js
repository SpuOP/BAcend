import express from 'express';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { dbRun, dbGet, dbAll } from '../config/database.js';
import { authMiddleware, optionalAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, join(__dirname, '..', 'uploads'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + '.' + file.originalname.split('.').pop());
  }
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// GET /api/issues/categories - Get all categories
router.get('/categories', asyncHandler(async (req, res) => {
  const categories = await dbAll(`
    SELECT 
      c.*,
      COUNT(i.id) as issueCount
    FROM categories c
    LEFT JOIN issues i ON c.id = i.categoryId
    GROUP BY c.id
    ORDER BY c.name ASC
  `);

  res.json({
    success: true,
    data: categories
  });
}));

// GET /api/issues - Get all issues with filtering and pagination
router.get('/', optionalAuth, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    category,
    status,
    priority,
    search,
    sortBy = 'createdAt',
    sortOrder = 'DESC'
  } = req.query;

  const offset = (page - 1) * limit;
  const validSortFields = ['createdAt', 'title', 'status', 'priority', 'votes'];
  const validSortOrders = ['ASC', 'DESC'];
  
  const sortField = validSortFields.includes(sortBy) ? sortBy : 'createdAt';
  const order = validSortOrders.includes(sortOrder.toUpperCase()) ? sortOrder.toUpperCase() : 'DESC';

  let whereConditions = [];
  let params = [];

  if (category) {
    whereConditions.push('i.categoryId = ?');
    params.push(category);
  }

  if (status) {
    whereConditions.push('i.status = ?');
    params.push(status);
  }

  if (priority) {
    whereConditions.push('i.priority = ?');
    params.push(priority);
  }

  if (search) {
    whereConditions.push('(i.title LIKE ? OR i.description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

  // Get total count
  const countQuery = `
    SELECT COUNT(*) as total 
    FROM issues i 
    LEFT JOIN categories c ON i.categoryId = c.id 
    ${whereClause}
  `;
  const countResult = await dbGet(countQuery, params);
  const total = countResult.total;

  // Get issues with author and category info
  const issuesQuery = `
    SELECT 
      i.*,
      u.username as authorName,
      c.name as categoryName,
      c.color as categoryColor,
      COALESCE(upvotes.count, 0) as upvotes,
      COALESCE(downvotes.count, 0) as downvotes,
      COALESCE(comments.count, 0) as commentCount
    FROM issues i
    LEFT JOIN users u ON i.authorId = u.id
    LEFT JOIN categories c ON i.categoryId = c.id
    LEFT JOIN (
      SELECT issueId, COUNT(*) as count 
      FROM votes 
      WHERE voteType = 'upvote' 
      GROUP BY issueId
    ) upvotes ON i.id = upvotes.issueId
    LEFT JOIN (
      SELECT issueId, COUNT(*) as count 
      FROM votes 
      WHERE voteType = 'downvote' 
      GROUP BY issueId
    ) downvotes ON i.id = downvotes.issueId
    LEFT JOIN (
      SELECT issueId, COUNT(*) as count 
      FROM comments 
      GROUP BY issueId
    ) comments ON i.id = comments.issueId
    ${whereClause}
    ORDER BY ${sortField} ${order}
    LIMIT ? OFFSET ?
  `;

  const issues = await dbAll(issuesQuery, [...params, parseInt(limit), offset]);

  // Add user's vote if authenticated
  if (req.user) {
    for (let issue of issues) {
      const userVote = await dbGet(
        'SELECT voteType FROM votes WHERE issueId = ? AND userId = ?',
        [issue.id, req.user.id]
      );
      issue.userVote = userVote ? userVote.voteType : null;
    }
  }

  res.json({
    success: true,
    data: issues,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit)
    }
  });
}));

// GET /api/issues/:id - Get single issue
router.get('/:id', optionalAuth, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const issue = await dbGet(`
    SELECT 
      i.*,
      u.username as authorName,
      c.name as categoryName,
      c.color as categoryColor,
      COALESCE(upvotes.count, 0) as upvotes,
      COALESCE(downvotes.count, 0) as downvotes,
      COALESCE(comments.count, 0) as commentCount
    FROM issues i
    LEFT JOIN users u ON i.authorId = u.id
    LEFT JOIN categories c ON i.categoryId = c.id
    LEFT JOIN (
      SELECT issueId, COUNT(*) as count 
      FROM votes 
      WHERE voteType = 'upvote' 
      GROUP BY issueId
    ) upvotes ON i.id = upvotes.issueId
    LEFT JOIN (
      SELECT issueId, COUNT(*) as count 
      FROM votes 
      WHERE voteType = 'downvote' 
      GROUP BY issueId
    ) downvotes ON i.id = downvotes.issueId
    LEFT JOIN (
      SELECT issueId, COUNT(*) as count 
      FROM comments 
      GROUP BY issueId
    ) comments ON i.id = comments.issueId
    WHERE i.id = ?
  `, [id]);

  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  // Add user's vote if authenticated
  if (req.user) {
    const userVote = await dbGet(
      'SELECT voteType FROM votes WHERE issueId = ? AND userId = ?',
      [id, req.user.id]
    );
    issue.userVote = userVote ? userVote.voteType : null;
  }

  res.json({
    success: true,
    data: issue
  });
}));

// POST /api/issues - Create new issue
router.post('/', authMiddleware, upload.single('image'), asyncHandler(async (req, res) => {
  const {
    title,
    description,
    categoryId,
    priority = 'medium',
    location,
    latitude,
    longitude
  } = req.body;

  if (!title || !description) {
    return res.status(400).json({
      success: false,
      message: 'Title and description are required'
    });
  }

  let imageUrl = null;
  if (req.file) {
    imageUrl = `/uploads/${req.file.filename}`;
  }

  const result = await dbRun(`
    INSERT INTO issues (title, description, categoryId, priority, location, latitude, longitude, imageUrl, authorId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [title, description, categoryId || null, priority, location || null, latitude || null, longitude || null, imageUrl, req.user.id]);

  const newIssue = await dbGet(`
    SELECT 
      i.*,
      u.username as authorName,
      c.name as categoryName,
      c.color as categoryColor
    FROM issues i
    LEFT JOIN users u ON i.authorId = u.id
    LEFT JOIN categories c ON i.categoryId = c.id
    WHERE i.id = ?
  `, [result.id]);

  res.status(201).json({
    success: true,
    message: 'Issue created successfully',
    data: newIssue
  });
}));

// PUT /api/issues/:id - Update issue
router.put('/:id', authMiddleware, upload.single('image'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    title,
    description,
    categoryId,
    priority,
    location,
    latitude,
    longitude
  } = req.body;

  // Check if issue exists and user owns it or is admin
  const existingIssue = await dbGet(
    'SELECT authorId FROM issues WHERE id = ?',
    [id]
  );

  if (!existingIssue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  if (existingIssue.authorId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'You can only edit your own issues'
    });
  }

  let imageUrl = existingIssue.imageUrl;
  if (req.file) {
    imageUrl = `/uploads/${req.file.filename}`;
  }

  await dbRun(`
    UPDATE issues 
    SET title = ?, description = ?, categoryId = ?, priority = ?, 
        location = ?, latitude = ?, longitude = ?, imageUrl = ?, updatedAt = CURRENT_TIMESTAMP
    WHERE id = ?
  `, [title, description, categoryId || null, priority, location || null, latitude || null, longitude || null, imageUrl, id]);

  const updatedIssue = await dbGet(`
    SELECT 
      i.*,
      u.username as authorName,
      c.name as categoryName,
      c.color as categoryColor
    FROM issues i
    LEFT JOIN users u ON i.authorId = u.id
    LEFT JOIN categories c ON i.categoryId = c.id
    WHERE i.id = ?
  `, [id]);

  res.json({
    success: true,
    message: 'Issue updated successfully',
    data: updatedIssue
  });
}));

// DELETE /api/issues/:id - Delete issue
router.delete('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const issue = await dbGet(
    'SELECT authorId FROM issues WHERE id = ?',
    [id]
  );

  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  if (issue.authorId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'You can only delete your own issues'
    });
  }

  await dbRun('DELETE FROM issues WHERE id = ?', [id]);

  res.json({
    success: true,
    message: 'Issue deleted successfully'
  });
}));

// PATCH /api/issues/:id/status - Update issue status
router.patch('/:id/status', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!status || !['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'Valid status is required'
    });
  }

  const issue = await dbGet(
    'SELECT authorId FROM issues WHERE id = ?',
    [id]
  );

  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  if (issue.authorId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'You can only update your own issues'
    });
  }

  await dbRun(
    'UPDATE issues SET status = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?',
    [status, id]
  );

  res.json({
    success: true,
    message: 'Issue status updated successfully'
  });
}));

// GET /api/issues/:id/comments - Get comments for an issue
router.get('/:id/comments', optionalAuth, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  // Check if issue exists
  const issue = await dbGet('SELECT id FROM issues WHERE id = ?', [id]);
  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  // Get total count
  const countResult = await dbGet(
    'SELECT COUNT(*) as total FROM comments WHERE issueId = ?',
    [id]
  );

  // Get comments with author info
  const comments = await dbAll(`
    SELECT 
      c.*,
      u.username as authorName
    FROM comments c
    LEFT JOIN users u ON c.authorId = u.id
    WHERE c.issueId = ?
    ORDER BY c.createdAt ASC
    LIMIT ? OFFSET ?
  `, [id, parseInt(limit), offset]);

  res.json({
    success: true,
    data: comments,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: countResult.total,
      pages: Math.ceil(countResult.total / limit)
    }
  });
}));

// POST /api/issues/:id/comments - Add comment to issue
router.post('/:id/comments', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { content, parentId } = req.body;

  if (!content || content.trim().length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Comment content is required'
    });
  }

  // Check if issue exists
  const issue = await dbGet('SELECT id FROM issues WHERE id = ?', [id]);
  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  // Check if parent comment exists if provided
  if (parentId) {
    const parentComment = await dbGet(
      'SELECT id FROM comments WHERE id = ? AND issueId = ?',
      [parentId, id]
    );
    if (!parentComment) {
      return res.status(400).json({
        success: false,
        message: 'Parent comment not found'
      });
    }
  }

  const result = await dbRun(`
    INSERT INTO comments (content, issueId, authorId, parentId)
    VALUES (?, ?, ?, ?)
  `, [content.trim(), id, req.user.id, parentId || null]);

  const newComment = await dbGet(`
    SELECT 
      c.*,
      u.username as authorName
    FROM comments c
    LEFT JOIN users u ON c.authorId = u.id
    WHERE c.id = ?
  `, [result.id]);

  res.status(201).json({
    success: true,
    message: 'Comment added successfully',
    data: newComment
  });
}));

// POST /api/issues/:id/flag - Flag an issue
router.post('/:id/flag', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  if (!reason || reason.trim().length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Flag reason is required'
    });
  }

  // Check if issue exists
  const issue = await dbGet('SELECT id FROM issues WHERE id = ?', [id]);
  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  // Check if user already flagged this issue
  const existingFlag = await dbGet(
    'SELECT id FROM flags WHERE type = ? AND targetId = ? AND reporterId = ? AND status = ?',
    ['issue', id, req.user.id, 'pending']
  );

  if (existingFlag) {
    return res.status(409).json({
      success: false,
      message: 'You have already flagged this issue'
    });
  }

  await dbRun(`
    INSERT INTO flags (type, targetId, reporterId, reason)
    VALUES (?, ?, ?, ?)
  `, ['issue', id, req.user.id, reason.trim()]);

  res.json({
    success: true,
    message: 'Issue flagged successfully'
  });
}));

export default router;
