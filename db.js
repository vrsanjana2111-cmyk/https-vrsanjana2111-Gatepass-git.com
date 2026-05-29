const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbFile = path.join(__dirname, 'gatepass.db');
const db = new sqlite3.Database(dbFile);

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      phone TEXT,
      branch TEXT,
      usn TEXT,
      semester TEXT,
      parentPhone TEXT,
      gender TEXT,
      hostelType TEXT,
      assignedSemester TEXT,
      assignedHostelType TEXT,
      photoPath TEXT,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS passes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      studentId INTEGER NOT NULL,
      type TEXT NOT NULL,
      reason TEXT NOT NULL,
      fromTime TEXT NOT NULL,
      toTime TEXT NOT NULL,
      durationHours REAL NOT NULL,
      status TEXT NOT NULL,
      otp TEXT,
      otpVerified INTEGER DEFAULT 0,
      facultyId INTEGER,
      wardenId INTEGER,
      rejectReason TEXT,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(studentId) REFERENCES users(id),
      FOREIGN KEY(facultyId) REFERENCES users(id),
      FOREIGN KEY(wardenId) REFERENCES users(id)
    )
  `);
});

module.exports = db;
