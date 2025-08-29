import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Create database connection
const dbPath = join(__dirname, '..', 'database.sqlite');
export const db = new sqlite3.Database(dbPath);

// Initialize database with tables
export const initializeDatabase = () => {
  return new Promise((resolve, reject) => {
    console.log('🗄️ Initializing database...');
    
    // Enable foreign keys
    db.run('PRAGMA foreign_keys = ON');
    
    // Create users table
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        passwordHash TEXT NOT NULL,
        city TEXT,
        phone TEXT,
        role TEXT DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
        isVerified BOOLEAN DEFAULT 0,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `, (err) => {
      if (err) {
        console.error('❌ Error creating users table:', err);
        reject(err);
        return;
      }
      console.log('✅ Users table created/verified');
      
      // Add city and phone columns if they don't exist (for existing databases)
      db.run('ALTER TABLE users ADD COLUMN city TEXT', (err) => {
        if (err && !err.message.includes('duplicate column name')) {
          console.error('❌ Error adding city column:', err);
        } else {
          console.log('✅ City column added/verified');
        }
      });
      
      db.run('ALTER TABLE users ADD COLUMN phone TEXT', (err) => {
        if (err && !err.message.includes('duplicate column name')) {
          console.error('❌ Error adding phone column:', err);
        } else {
          console.log('✅ Phone column added/verified');
        }
      });
      
      // Create categories table
      db.run(`
        CREATE TABLE IF NOT EXISTS categories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT UNIQUE NOT NULL,
          description TEXT,
          color TEXT DEFAULT '#3B82F6',
          createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
          updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => {
        if (err) {
          console.error('❌ Error creating categories table:', err);
          reject(err);
          return;
        }
        console.log('✅ Categories table created/verified');
        
        // Create issues table
        db.run(`
          CREATE TABLE IF NOT EXISTS issues (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            categoryId INTEGER,
            status TEXT DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
            priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
            location TEXT,
            latitude REAL,
            longitude REAL,
            imageUrl TEXT,
            authorId INTEGER NOT NULL,
            createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
            updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (categoryId) REFERENCES categories (id) ON DELETE SET NULL,
            FOREIGN KEY (authorId) REFERENCES users (id) ON DELETE CASCADE
          )
        `, (err) => {
          if (err) {
            console.error('❌ Error creating issues table:', err);
            reject(err);
            return;
          }
          console.log('✅ Issues table created/verified');
          
          // Create comments table
          db.run(`
            CREATE TABLE IF NOT EXISTS comments (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              content TEXT NOT NULL,
              issueId INTEGER NOT NULL,
              authorId INTEGER NOT NULL,
              parentId INTEGER,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY (issueId) REFERENCES issues (id) ON DELETE CASCADE,
              FOREIGN KEY (authorId) REFERENCES users (id) ON DELETE CASCADE,
              FOREIGN KEY (parentId) REFERENCES comments (id) ON DELETE CASCADE
            )
          `, (err) => {
            if (err) {
              console.error('❌ Error creating comments table:', err);
              reject(err);
              return;
            }
            console.log('✅ Comments table created/verified');
            
            // Create votes table
            db.run(`
              CREATE TABLE IF NOT EXISTS votes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                issueId INTEGER NOT NULL,
                userId INTEGER NOT NULL,
                voteType TEXT NOT NULL CHECK (voteType IN ('upvote', 'downvote')),
                createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(issueId, userId),
                FOREIGN KEY (issueId) REFERENCES issues (id) ON DELETE CASCADE,
                FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE
              )
            `, (err) => {
              if (err) {
                console.error('❌ Error creating votes table:', err);
                reject(err);
                return;
              }
              console.log('✅ Votes table created/verified');
              
              // Create flags table
              db.run(`
                CREATE TABLE IF NOT EXISTS flags (
                  id INTEGER PRIMARY KEY AUTOINCREMENT,
                  type TEXT NOT NULL CHECK (type IN ('issue', 'comment')),
                  targetId INTEGER NOT NULL,
                  reporterId INTEGER NOT NULL,
                  reason TEXT NOT NULL,
                  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
                  resolvedBy INTEGER,
                  resolution TEXT,
                  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
                  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
                  FOREIGN KEY (reporterId) REFERENCES users (id) ON DELETE CASCADE,
                  FOREIGN KEY (resolvedBy) REFERENCES users (id) ON DELETE SET NULL
                )
              `, (err) => {
                if (err) {
                  console.error('❌ Error creating flags table:', err);
                  reject(err);
                  return;
                }
                console.log('✅ Flags table created/verified');
                
                // Create activity logs table
                db.run(`
                  CREATE TABLE IF NOT EXISTS activity_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    userId INTEGER,
                    action TEXT NOT NULL,
                    resourceType TEXT NOT NULL,
                    resourceId INTEGER,
                    details TEXT,
                    ipAddress TEXT,
                    userAgent TEXT,
                    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (userId) REFERENCES users (id) ON DELETE SET NULL
                  )
                `, (err) => {
                  if (err) {
                    console.error('❌ Error creating activity_logs table:', err);
                    reject(err);
                    return;
                  }
                  console.log('✅ Activity logs table created/verified');
                  
                  // Insert default categories if they don't exist
                  const defaultCategories = [
                    { name: 'Infrastructure', description: 'Roads, bridges, utilities, and public facilities', color: '#3B82F6' },
                    { name: 'Environment', description: 'Parks, green spaces, and environmental concerns', color: '#10B981' },
                    { name: 'Safety', description: 'Public safety, lighting, and security issues', color: '#EF4444' },
                    { name: 'Transportation', description: 'Public transit, traffic, and parking', color: '#F59E0B' },
                    { name: 'Community', description: 'Events, programs, and community services', color: '#8B5CF6' }
                  ];

                  let categoriesInserted = 0;
                  defaultCategories.forEach(category => {
                    db.run(`
                      INSERT OR IGNORE INTO categories (name, description, color) 
                      VALUES (?, ?, ?)
                    `, [category.name, category.description, category.color], (err) => {
                      if (err) {
                        console.error('❌ Error inserting category:', err);
                      }
                      categoriesInserted++;
                      if (categoriesInserted === defaultCategories.length) {
                        console.log('🎉 Database initialization complete!');
                        resolve();
                      }
                    });
                  });
                });
              });
            });
          });
        });
      });
    });
  });
};

// Helper function to run queries with promises
export const dbRun = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) {
        reject(err);
      } else {
        resolve({ id: this.lastID, changes: this.changes });
      }
    });
  });
};

// Helper function to get single row
export const dbGet = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
};

// Helper function to get multiple rows
export const dbAll = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows);
      }
    });
  });
};
