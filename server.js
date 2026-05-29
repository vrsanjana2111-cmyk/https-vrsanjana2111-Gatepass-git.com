const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const bodyParser = require('body-parser');
const bcrypt = require('bcrypt');
const path = require('path');
const https = require('https');
const multer = require('multer');
const nodemailer = require('nodemailer');
const db = require('./db');

const app = express();
const upload = multer({ dest: path.join(__dirname, 'uploads') });
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'gatepass-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 }
}));
app.use(flash());

function sendEmail(to, subject, text) {
  if (process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: Number(process.env.EMAIL_PORT) || 587,
      secure: Number(process.env.EMAIL_PORT) === 465,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      }
    });

    return transporter.sendMail({
      from: process.env.EMAIL_USER,
      to,
      subject,
      text
    })
    .then((info) => {
      console.log('Email sent:', info.messageId || info.envelope || to);
      return info;
    })
    .catch((err) => {
      console.error('Email send failed:', err);
      return Promise.resolve();
    });
  }

  console.log('Mock email to:', to);
  console.log('Subject:', subject);
  console.log(text);
  return Promise.resolve();
}

function sendSms(phone, message) {
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM) {
    const payload = new URLSearchParams({
      To: phone,
      From: process.env.TWILIO_FROM,
      Body: message
    }).toString();

    const authHeader = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const options = {
      method: 'POST',
      hostname: 'api.twilio.com',
      path: `/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
      headers: {
        'Authorization': `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(payload)
      }
    };

    return new Promise((resolve) => {
      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            console.log('Twilio SMS sent:', phone);
            resolve(data ? JSON.parse(data) : {});
          } else {
            console.error('Twilio SMS failed:', res.statusCode, data);
            resolve();
          }
        });
      });
      req.on('error', (err) => {
        console.error('Twilio SMS send failed:', err);
        resolve();
      });
      req.write(payload);
      req.end();
    });
  }

  console.log(`SMS placeholder to ${phone}: ${message}`);
  return Promise.resolve();
}

app.post('/api/notify/email', async (req, res) => {
  const { to, subject, message } = req.body;
  if (!to || !subject || !message) {
    return res.status(400).json({ success: false, error: 'Missing to, subject, or message.' });
  }
  await sendEmail(to, subject, message);
  res.json({ success: true, channel: 'email' });
});

app.post('/api/notify/sms', async (req, res) => {
  const { phone, message } = req.body;
  if (!phone || !message) {
    return res.status(400).json({ success: false, error: 'Missing phone or message.' });
  }
  await sendSms(phone, message);
  res.json({ success: true, channel: 'sms' });
});

app.get('/api/notify/test', (req, res) => {
  res.json({ success: true, message: 'Notification API is available.' });
});

function ensureLoggedIn(req, res, next) {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  next();
}

function ensureRole(role) {
  return (req, res, next) => {
    if (!req.session.user || req.session.user.role !== role) {
      return res.redirect('/login');
    }
    next();
  };
}

app.use((req, res, next) => {
  res.locals.user = req.session.user;
  res.locals.messages = req.flash();
  next();
});

app.get('/', (req, res) => {
  if (req.session.user) {
    if (req.session.user.role === 'student') return res.redirect('/student/dashboard');
    if (req.session.user.role === 'faculty') return res.redirect('/faculty/dashboard');
    if (req.session.user.role === 'warden') return res.redirect('/warden/dashboard');
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/register', (req, res) => {
  res.render('register');
});

app.post('/register', upload.single('photo'), async (req, res) => {
  try {
    const normalizeField = (value) => {
      if (Array.isArray(value)) return value[0];
      if (value && typeof value === 'object') return value.toString();
      return value;
    };

    const {
      role,
      name,
      email,
      password,
      phone,
      branch,
      usn,
      semester,
      parentPhone,
      gender,
      hostelType,
      assignedSemester,
      assignedHostelType
    } = req.body;

    const semesterValue = normalizeField(semester);
    const assignedSemesterValue = normalizeField(assignedSemester);
    const assignedHostelTypeValue = normalizeField(assignedHostelType);
    const branchValue = normalizeField(branch);
    const usnValue = normalizeField(usn);
    const parentPhoneValue = normalizeField(parentPhone);
    const genderValue = normalizeField(gender);
    const hostelTypeValue = normalizeField(hostelType);

    if (!role || !name || !email || !password || !phone) {
      req.flash('error', 'Please complete required fields.');
      return res.redirect('/register');
    }

    const hashed = await bcrypt.hash(password, 10);
    const photoPath = req.file ? req.file.filename : null;

    db.run(
      `INSERT INTO users (role, name, email, password, phone, branch, usn, semester, parentPhone, gender, hostelType, assignedSemester, assignedHostelType, photoPath)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [role, name, email, hashed, phone, branchValue || null, usnValue || null, semesterValue || null, parentPhoneValue || null, genderValue || null, hostelTypeValue || null, assignedSemesterValue || null, assignedHostelTypeValue || null, photoPath],
      function (err) {
        if (err) {
          console.error(err);
          if (err.code === 'SQLITE_CONSTRAINT' && err.message.includes('users.email')) {
            req.flash('error', 'That email is already registered. Please use a different email or log in.');
          } else {
            req.flash('error', 'Unable to register. Please try again.');
          }
          return res.redirect('/register');
        }
        req.flash('success', 'Registration successful. Please log in.');
        res.redirect('/login');
      }
    );
  } catch (error) {
    console.error(error);
    req.flash('error', 'Registration failed.');
    res.redirect('/register');
  }
});

app.get('/login', (req, res) => {
  res.render('login');
});

app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
    if (err || !user) {
      req.flash('error', 'Invalid email or password.');
      return res.redirect('/login');
    }
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      req.flash('error', 'Invalid email or password.');
      return res.redirect('/login');
    }
    req.session.user = user;
    if (user.role === 'student') return res.redirect('/student/dashboard');
    if (user.role === 'faculty') return res.redirect('/faculty/dashboard');
    if (user.role === 'warden') return res.redirect('/warden/dashboard');
    res.redirect('/');
  });
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

app.get('/student/dashboard', ensureRole('student'), (req, res) => {
  res.render('student-dashboard');
});

app.get('/student/apply', ensureRole('student'), (req, res) => {
  res.render('apply');
});

app.post('/student/apply', ensureRole('student'), (req, res) => {
  const { reason, fromTime, toTime } = req.body;
  if (!reason || !fromTime || !toTime) {
    req.flash('error', 'Please fill all request fields.');
    return res.redirect('/student/apply');
  }
  const from = new Date(fromTime);
  const to = new Date(toTime);
  if (isNaN(from) || isNaN(to) || to <= from) {
    req.flash('error', 'Invalid times.');
    return res.redirect('/student/apply');
  }
  const durationHours = Math.round(((to - from) / (1000 * 60 * 60)) * 100) / 100;
  const type = durationHours > 10 ? 'Gatepass' : 'Outpass';
  const status = type === 'Gatepass' ? 'Pending Faculty' : 'Pending Warden';

  db.run(
    `INSERT INTO passes (studentId, type, reason, fromTime, toTime, durationHours, status, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
    [req.session.user.id, type, reason, fromTime, toTime, durationHours, status],
    function (err) {
      if (err) {
        console.error(err);
        req.flash('error', 'Could not create request.');
        return res.redirect('/student/apply');
      }
      const passId = this.lastID;
      sendEmail(req.session.user.email, `${type} Request Submitted`, `Your ${type} has been submitted and is now awaiting approval.`)
        .catch((emailErr) => console.error(emailErr));
      notifyApprovers(passId, type, req.session.user)
        .then(() => {
          req.flash('success', `${type} request submitted successfully and notifications were sent.`);
          res.redirect('/student/history');
        })
        .catch((notifyErr) => {
          console.error(notifyErr);
          req.flash('error', 'Request saved, but notifier failed.');
          res.redirect('/student/history');
        });
    }
  );
});

function notifyApprovers(passId, type, student) {
  return new Promise((resolve, reject) => {
    const tasks = [];

    if (type === 'Gatepass') {
      tasks.push(new Promise((resolveFac) => {
        db.get(`SELECT * FROM users WHERE role = 'faculty' AND assignedSemester = ?`, [student.semester], (err, faculty) => {
          if (err) {
            console.error('Faculty lookup error:', err);
            return resolveFac();
          }
          const notifyFaculty = (facultyUser) => {
            if (!facultyUser) return resolveFac();
            db.run('UPDATE passes SET facultyId = ? WHERE id = ?', [facultyUser.id, passId], () => {
              sendEmail(facultyUser.email, `New Gatepass Request`, `A student from semester ${student.semester} has submitted a Gatepass request. Review it at /faculty/dashboard.`)
                .then(() => resolveFac())
                .catch(() => resolveFac());
            });
          };

          if (faculty) {
            return notifyFaculty(faculty);
          }

          db.get(`SELECT * FROM users WHERE role = 'faculty' LIMIT 1`, [], (fallbackErr, fallbackFaculty) => {
            if (fallbackErr) {
              console.error('Fallback faculty lookup error:', fallbackErr);
            }
            notifyFaculty(fallbackFaculty);
          });
        });
      }));
    }

    tasks.push(new Promise((resolveWard) => {
      const notifyWarden = (warden) => {
        if (!warden) return resolveWard();
        db.run('UPDATE passes SET wardenId = ? WHERE id = ?', [warden.id, passId], () => {
          sendEmail(warden.email, `New ${type} Request`, `A student from ${student.hostelType} hostel has submitted a ${type}. Review it at /warden/dashboard.`)
            .then(() => resolveWard())
            .catch(() => resolveWard());
        });
      };

      db.get(`SELECT * FROM users WHERE role = 'warden' AND assignedHostelType = ? AND assignedSemester = ?`, [student.hostelType, student.semester], (err, warden) => {
        if (err) {
          console.error('Warden lookup error:', err);
          return resolveWard();
        }
        if (warden) {
          return notifyWarden(warden);
        }

        db.get(`SELECT * FROM users WHERE role = 'warden' AND assignedHostelType = ? LIMIT 1`, [student.hostelType], (fallbackErr, fallbackWarden) => {
          if (fallbackErr) {
            console.error('Fallback warden lookup error:', fallbackErr);
            return resolveWard();
          }
          notifyWarden(fallbackWarden);
        });
      });
    }));

    Promise.all(tasks).then(() => resolve()).catch((err) => {
      console.error('notifyApprovers error:', err);
      resolve();
    });
  });
}

app.get('/student/history', ensureRole('student'), (req, res) => {
  db.all('SELECT * FROM passes WHERE studentId = ? ORDER BY createdAt DESC', [req.session.user.id], (err, rows) => {
    if (err) {
      console.error(err);
      rows = [];
    }
    res.render('history', { passes: rows });
  });
});

app.get('/faculty/dashboard', ensureRole('faculty'), (req, res) => {
  db.all('SELECT p.*, u.name as studentName FROM passes p JOIN users u ON p.studentId = u.id WHERE p.status = "Pending Faculty" AND p.facultyId = ?', [req.session.user.id], (err, rows) => {
    if (err) {
      console.error(err);
      rows = [];
    }
    res.render('faculty-dashboard', { passes: rows });
  });
});

app.post('/faculty/action/:id', ensureRole('faculty'), (req, res) => {
  const { action, rejectReason } = req.body;
  const passId = req.params.id;
  db.get('SELECT * FROM passes WHERE id = ? AND facultyId = ?', [passId, req.session.user.id], (err, pass) => {
    if (err || !pass) {
      req.flash('error', 'Request not found.');
      return res.redirect('/faculty/dashboard');
    }
    if (action === 'approve') {
      if (pass.type !== 'Gatepass') {
        req.flash('error', 'Only Gatepass requests require faculty approval.');
        return res.redirect('/faculty/dashboard');
      }
      const nextStatus = pass.status === 'Pending Faculty' ? 'Pending Warden' : pass.status;
      db.run('UPDATE passes SET status = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?', [nextStatus, passId], (updateErr) => {
        if (updateErr) {
          console.error(updateErr);
          req.flash('error', 'Unable to approve request.');
          return res.redirect('/faculty/dashboard');
        }
        req.flash('success', 'Gatepass request approved.');
        res.redirect('/faculty/dashboard');
      });
    } else {
      db.run('UPDATE passes SET status = ?, rejectReason = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?', ['Rejected', rejectReason || 'Rejected by faculty', passId], (updateErr) => {
        if (updateErr) {
          console.error(updateErr);
          req.flash('error', 'Unable to reject request.');
          return res.redirect('/faculty/dashboard');
        }
        db.get('SELECT * FROM users WHERE id = ?', [pass.studentId], (userErr, student) => {
          if (!userErr && student) {
            sendEmail(student.email, 'Gatepass Request Rejected', `Your request was rejected by faculty. Reason: ${rejectReason || 'Not provided'}`);
          }
        });
        req.flash('success', 'Request rejected.');
        res.redirect('/faculty/dashboard');
      });
    }
  });
});

app.get('/warden/dashboard', ensureRole('warden'), (req, res) => {
  const hostelType = req.session.user.assignedHostelType;
  db.all(
    `SELECT p.*, u.name as studentName FROM passes p JOIN users u ON p.studentId = u.id
     WHERE p.status = "Pending Warden" AND p.wardenId = ?`,
    [req.session.user.id],
    (err, rows) => {
      if (err) {
        console.error(err);
        rows = [];
      }
      res.render('warden-dashboard', { passes: rows, hostelType });
    }
  );
});

app.post('/warden/action/:id', ensureRole('warden'), (req, res) => {
  const { action, rejectReason } = req.body;
  const passId = req.params.id;
  db.get('SELECT p.*, u.name as studentName, u.parentPhone, u.email as studentEmail FROM passes p JOIN users u ON p.studentId = u.id WHERE p.id = ? AND p.wardenId = ?', [passId, req.session.user.id], (err, pass) => {
    if (err || !pass) {
      req.flash('error', 'Request not found.');
      return res.redirect('/warden/dashboard');
    }
    if (action === 'approve') {
      if (pass.status !== 'Pending Warden') {
        req.flash('error', 'This request is not ready for warden approval.');
        return res.redirect('/warden/dashboard');
      }
      const nextStatus = 'Approved';
      let updateValues = [nextStatus, passId];
      db.run('UPDATE passes SET status = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?', updateValues, (updateErr) => {
        if (updateErr) {
          console.error(updateErr);
          req.flash('error', 'Unable to approve request.');
          return res.redirect('/warden/dashboard');
        }
        const message = `Your ${pass.type} request has been approved by Warden. Reason: ${pass.reason}. Duration: ${pass.durationHours} hrs.`;
        sendEmail(pass.studentEmail, `${pass.type} Approved`, message);
        if (pass.parentPhone) {
          sendSms(pass.parentPhone, `Your student ${pass.studentName} has an approved ${pass.type}: ${pass.reason} for ${pass.durationHours} hours.`);
        }
        req.flash('success', `${pass.type} approved.`);
        res.redirect('/warden/dashboard');
      });
    } else {
      db.run('UPDATE passes SET status = ?, rejectReason = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?', ['Rejected', rejectReason || 'Rejected by warden', passId], (updateErr) => {
        if (updateErr) {
          console.error(updateErr);
          req.flash('error', 'Unable to reject request.');
          return res.redirect('/warden/dashboard');
        }
        sendEmail(pass.studentEmail, `${pass.type} Request Rejected`, `Your request was rejected by the warden. Reason: ${rejectReason || 'Not provided'}`);
        if (pass.parentPhone) {
          sendSms(pass.parentPhone, `Your student ${pass.studentName} had their ${pass.type} request rejected by the warden.`);
        }
        req.flash('success', 'Request rejected.');
        res.redirect('/warden/dashboard');
      });
    }
  });
});

app.get('/slip/:id', ensureLoggedIn, (req, res) => {
  db.get(
    `SELECT p.*, s.name as studentName, s.email as studentEmail, f.name as facultyName, w.name as wardenName
     FROM passes p
     LEFT JOIN users s ON p.studentId = s.id
     LEFT JOIN users f ON p.facultyId = f.id
     LEFT JOIN users w ON p.wardenId = w.id
     WHERE p.id = ?`,
    [req.params.id],
    (err, pass) => {
      if (err || !pass) {
        req.flash('error', 'Slip not found.');
        return res.redirect('/');
      }
      if (req.session.user.role === 'student' && pass.studentId !== req.session.user.id) {
        return res.redirect('/');
      }
      res.render('slip', { pass });
    }
  );
});

function normalizeLegacyPasses() {
  db.all(
    `SELECT p.id, p.type, u.semester, u.hostelType FROM passes p
     JOIN users u ON p.studentId = u.id
     WHERE p.status = 'Pending OTP'`,
    [],
    (err, rows) => {
      if (err) {
        console.error('Legacy pass normalization failed:', err);
        return;
      }
      rows.forEach((pass) => {
        const normalizedStatus = pass.type === 'Gatepass' ? 'Pending Faculty' : 'Pending Warden';
        db.run('UPDATE passes SET status = ? WHERE id = ?', [normalizedStatus, pass.id], (updateErr) => {
          if (updateErr) {
            console.error('Could not update legacy pass status:', updateErr);
            return;
          }
          notifyApprovers(pass.id, pass.type, { semester: pass.semester, hostelType: pass.hostelType })
            .catch((notifyErr) => console.error('Legacy notify failed:', notifyErr));
        });
      });
    }
  );
}

normalizeLegacyPasses();

app.listen(PORT, () => {
  console.log(`Gatepass portal running on http://localhost:${PORT}`);
});
