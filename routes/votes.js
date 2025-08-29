import express from 'express';
import { dbRun, dbGet, dbAll } from '../config/database.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();

// GET /api/votes/statistics - Get vote statistics (admin/moderator only)
router.get('/statistics', authMiddleware, requireRole(['admin', 'moderator']), asyncHandler(async (req, res) => {
  const { startDate, endDate, categoryId } = req.query;

  let whereConditions = [];
  let params = [];

  if (startDate) {
    whereConditions.push('v.createdAt >= ?');
    params.push(startDate);
  }

  if (endDate) {
    whereConditions.push('v.createdAt <= ?');
    params.push(endDate);
  }

  if (categoryId) {
    whereConditions.push('i.categoryId = ?');
    params.push(categoryId);
  }

  const whereClause = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

  // Get overall statistics
  const totalVotes = await dbGet(`
    SELECT COUNT(*) as count 
    FROM votes v
    LEFT JOIN issues i ON v.issueId = i.id
    ${whereClause}
  `, params);

  const upvotes = await dbGet(`
    SELECT COUNT(*) as count 
    FROM votes v
    LEFT JOIN issues i ON v.issueId = i.id
    WHERE v.voteType = 'upvote' ${whereConditions.length > 0 ? 'AND ' + whereConditions.join(' AND ') : ''}
  `, params);

  const downvotes = await dbGet(`
    SELECT COUNT(*) as count 
    FROM votes v
    LEFT JOIN issues i ON v.issueId = i.id
    WHERE v.voteType = 'downvote' ${whereConditions.length > 0 ? 'AND ' + whereConditions.join(' AND ') : ''}
  `, params);

  // Get votes by category
  const votesByCategory = await dbAll(`
    SELECT 
      c.name as categoryName,
      c.color as categoryColor,
      COUNT(v.id) as totalVotes,
      SUM(CASE WHEN v.voteType = 'upvote' THEN 1 ELSE 0 END) as upvotes,
      SUM(CASE WHEN v.voteType = 'downvote' THEN 1 ELSE 0 END) as downvotes
    FROM votes v
    LEFT JOIN issues i ON v.issueId = i.id
    LEFT JOIN categories c ON i.categoryId = c.id
    ${whereClause}
    GROUP BY c.id, c.name, c.color
    ORDER BY totalVotes DESC
  `, params);

  // Get votes by date (last 30 days)
  const votesByDate = await dbAll(`
    SELECT 
      DATE(v.createdAt) as date,
      COUNT(v.id) as totalVotes,
      SUM(CASE WHEN v.voteType = 'upvote' THEN 1 ELSE 0 END) as upvotes,
      SUM(CASE WHEN v.voteType = 'downvote' THEN 1 ELSE 0 END) as downvotes
    FROM votes v
    LEFT JOIN issues i ON v.issueId = i.id
    WHERE v.createdAt >= DATE('now', '-30 days')
    ${categoryId ? 'AND i.categoryId = ?' : ''}
    GROUP BY DATE(v.createdAt)
    ORDER BY date DESC
  `, categoryId ? [categoryId] : []);

  // Get most voted issues
  const mostVotedIssues = await dbAll(`
    SELECT 
      i.id,
      i.title,
      i.status,
      c.name as categoryName,
      COUNT(v.id) as totalVotes,
      SUM(CASE WHEN v.voteType = 'upvote' THEN 1 ELSE 0 END) as upvotes,
      SUM(CASE WHEN v.voteType = 'downvote' THEN 1 ELSE 0 END) as downvotes
    FROM votes v
    LEFT JOIN issues i ON v.issueId = i.id
    LEFT JOIN categories c ON i.categoryId = c.id
    ${whereClause}
    GROUP BY i.id, i.title, i.status, c.name
    ORDER BY totalVotes DESC
    LIMIT 10
  `, params);

  res.json({
    success: true,
    data: {
      overall: {
        totalVotes: totalVotes.count,
        upvotes: upvotes.count,
        downvotes: downvotes.count,
        upvotePercentage: totalVotes.count > 0 ? Math.round((upvotes.count / totalVotes.count) * 100) : 0
      },
      byCategory: votesByCategory,
      byDate: votesByDate,
      mostVotedIssues
    }
  });
}));

// POST /api/votes/:issueId - Cast a vote on an issue
router.post('/:issueId', authMiddleware, asyncHandler(async (req, res) => {
  const { issueId } = req.params;
  const { voteType } = req.body;

  if (!voteType || !['upvote', 'downvote'].includes(voteType)) {
    return res.status(400).json({
      success: false,
      message: 'Valid vote type (upvote or downvote) is required'
    });
  }

  // Check if issue exists
  const issue = await dbGet('SELECT id FROM issues WHERE id = ?', [issueId]);
  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  // Check if user already voted on this issue
  const existingVote = await dbGet(
    'SELECT id, voteType FROM votes WHERE issueId = ? AND userId = ?',
    [issueId, req.user.id]
  );

  if (existingVote) {
    if (existingVote.voteType === voteType) {
      // Remove vote if same type (toggle)
      await dbRun('DELETE FROM votes WHERE id = ?', [existingVote.id]);
      
      res.json({
        success: true,
        message: 'Vote removed successfully',
        action: 'removed'
      });
    } else {
      // Update vote if different type
      await dbRun(
        'UPDATE votes SET voteType = ? WHERE id = ?',
        [voteType, existingVote.id]
      );
      
      res.json({
        success: true,
        message: 'Vote updated successfully',
        action: 'updated'
      });
    }
  } else {
    // Create new vote
    await dbRun(
      'INSERT INTO votes (issueId, userId, voteType) VALUES (?, ?, ?)',
      [issueId, req.user.id, voteType]
    );
    
    res.status(201).json({
      success: true,
      message: 'Vote cast successfully',
      action: 'created'
    });
  }
}));

// GET /api/votes/:issueId/results - Get vote results for an issue
router.get('/:issueId/results', asyncHandler(async (req, res) => {
  const { issueId } = req.params;

  // Check if issue exists
  const issue = await dbGet('SELECT id FROM issues WHERE id = ?', [issueId]);
  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  // Get vote counts
  const upvotes = await dbGet(
    'SELECT COUNT(*) as count FROM votes WHERE issueId = ? AND voteType = ?',
    [issueId, 'upvote']
  );

  const downvotes = await dbGet(
    'SELECT COUNT(*) as count FROM votes WHERE issueId = ? AND voteType = ?',
    [issueId, 'downvote']
  );

  // Get user's vote if authenticated
  let userVote = null;
  if (req.user) {
    const vote = await dbGet(
      'SELECT voteType FROM votes WHERE issueId = ? AND userId = ?',
      [issueId, req.user.id]
    );
    userVote = vote ? vote.voteType : null;
  }

  res.json({
    success: true,
    data: {
      upvotes: upvotes.count,
      downvotes: downvotes.count,
      total: upvotes.count + downvotes.count,
      userVote
    }
  });
}));

// GET /api/votes/:issueId/voters - Get voters for an issue (admin/moderator only)
router.get('/:issueId/voters', authMiddleware, requireRole(['admin', 'moderator']), asyncHandler(async (req, res) => {
  const { issueId } = req.params;
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  // Check if issue exists
  const issue = await dbGet('SELECT id FROM issues WHERE id = ?', [issueId]);
  if (!issue) {
    return res.status(404).json({
      success: false,
      message: 'Issue not found'
    });
  }

  // Get total count
  const countResult = await dbGet(
    'SELECT COUNT(*) as total FROM votes WHERE issueId = ?',
    [issueId]
  );

  // Get voters with user info
  const voters = await dbAll(`
    SELECT 
      v.*,
      u.username,
      u.email
    FROM votes v
    LEFT JOIN users u ON v.userId = u.id
    WHERE v.issueId = ?
    ORDER BY v.createdAt DESC
    LIMIT ? OFFSET ?
  `, [issueId, parseInt(limit), offset]);

  res.json({
    success: true,
    data: voters,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: countResult.total,
      pages: Math.ceil(countResult.total / limit)
    }
  });
}));

export default router;
