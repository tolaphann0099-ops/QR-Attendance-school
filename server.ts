import express from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { createServer as createViteServer } from 'vite';

const DB_FILE = path.resolve(process.cwd(), 'db.json');

// Initialize database
let db: any = {
  users: [
    { id: '1', name: 'Admin user', role: 'admin', username: 'admin', password: 'password' },
    { id: 't1', name: 'Sok Mean', role: 'teacher', username: 'teacher1', password: 'password', specialty: 'Mathematics', level: 'upper' },
    { id: 't2', name: 'Chan Rith', role: 'teacher', username: 'teacher2', password: 'password', specialty: 'Social Studies', level: 'lower' }
  ],
  attendance: [],
  notifications: [],
  qrSessions: [],
  leaves: [],
  schedules: [
    { id: 's1', teacherId: 't1', subject: 'Mathematics', className: 'Grade 10A', startTime: '08:00', endTime: '09:30', day: 'Monday' },
    { id: 's2', teacherId: 't1', subject: 'Physics', className: 'Grade 11B', startTime: '10:00', endTime: '11:30', day: 'Monday' },
    { id: 's3', teacherId: 't1', subject: 'Calculus', className: 'Grade 12A', startTime: '13:00', endTime: '14:30', day: 'Monday' },
    { id: 's4', teacherId: 't2', subject: 'History', className: 'Grade 9C', startTime: '13:00', endTime: '14:30', day: 'Monday' },
    { id: 's5', teacherId: 't2', subject: 'Geography', className: 'Grade 10B', startTime: '15:00', endTime: '16:00', day: 'Monday' }
  ],
  settings: {
    schoolLat: 12.269328,
    schoolLng: 105.655591,
    maxDistanceKm: 0.5,
    // School session times (morning = ព្រឹក, afternoon/evening = ល្ងាច)
    morningStart: '07:00',
    morningEnd: '11:30',
    afternoonStart: '13:00',
    afternoonEnd: '17:00',
    // Calendar display preferences
    showLunarDates: true,
    showSolarDates: true,
  }
};

if (fs.existsSync(DB_FILE)) {
  try {
    // Preserve static schedules on reload for demo purposes by merging them
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(data);
    db = { ...db, ...parsed };
    if (!db.schedules || db.schedules.length === 0) {
      db.schedules = [
        { id: 's1', teacherId: 't1', subject: 'Mathematics', className: 'Grade 10A', startTime: '08:00', endTime: '09:30', day: 'Monday' },
        { id: 's2', teacherId: 't1', subject: 'Physics', className: 'Grade 11B', startTime: '10:00', endTime: '11:30', day: 'Monday' },
        { id: 's3', teacherId: 't2', subject: 'History', className: 'Grade 9C', startTime: '13:00', endTime: '14:30', day: 'Monday' }
      ];
    }
    if (!db.settings) {
      db.settings = {
        schoolLat: 12.269328,
        schoolLng: 105.655591,
        maxDistanceKm: 0.5,
        morningStart: '07:00',
        morningEnd: '11:30',
        afternoonStart: '13:00',
        afternoonEnd: '17:00',
        showLunarDates: true,
        showSolarDates: true,
      };
    }
    if (!db.leaves) {
      db.leaves = [];
    }
  } catch (e) {
    console.error('Error reading DB', e);
  }
}

// Clean up stale/inactive QR sessions on startup
if (db.qrSessions && Array.isArray(db.qrSessions)) {
  const before = db.qrSessions.length;
  db.qrSessions = db.qrSessions.filter((q: any) => q.active);
  if (db.qrSessions.length !== before) {
    // will be saved on first mutation, but proactively save
    try { saveDb(); } catch {}
  }
}

// Ensure there is always an active global QR code available for teachers to scan
// This prevents "user cannot scan" if admin forgets to generate one in the UI
const hasActiveGlobal = db.qrSessions && db.qrSessions.some((q: any) => !q.teacherId && q.active);
if (!hasActiveGlobal) {
  const code = `QR_GLOBAL_${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
  const session = {
    id: Math.random().toString(36).substr(2, 9),
    code,
    date: new Date().toISOString().split('T')[0],
    active: true
  };
  db.qrSessions = db.qrSessions || [];
  db.qrSessions.push(session);
  try { saveDb(); } catch {}
  console.log(`[Auto] Generated global attendance QR code: ${code}`);
} else {
  const activeGlobal = db.qrSessions.find((q: any) => !q.teacherId && q.active);
  if (activeGlobal) {
    console.log(`[Info] Active global attendance QR code: ${activeGlobal.code}`);
  }
}

function saveDb() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function getDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

function addNotification(type: 'success' | 'warning' | 'error' | 'info', title: string, message: string, channel: 'system' | 'email' | 'telegram' | 'sms' = 'system') {
  db.notifications = db.notifications || [];
  db.notifications.unshift({
    id: Math.random().toString(36).substr(2, 9),
    type,
    title,
    message,
    channel,
    createdAt: new Date().toISOString()
  });
  db.notifications = db.notifications.slice(0, 50);
}

function timeToMinutes(value: string) {
  if (!value) return null;
  // Normalize: remove extra spaces, uppercase, support "13:00", "1:30 PM", "13:00 PM", "08:00am" etc.
  const cleaned = value.trim().toUpperCase().replace(/\s+/g, ' ');
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?:\s?(AM|PM))?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3];
  // If hours look like 24h (>=13) ignore AM/PM flag
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function getDayName(date = new Date()) {
  return date.toLocaleDateString('en-US', { weekday: 'long' });
}

function getScheduleStatus(teacherId: string, type: 'clock_in' | 'clock_out', now = new Date()) {
  const todaySchedules = db.schedules
    .filter((s: any) => s.teacherId === teacherId && s.day === getDayName(now))
    .map((s: any) => ({ ...s, startMinutes: timeToMinutes(s.startTime), endMinutes: timeToMinutes(s.endTime) }))
    .filter((s: any) => s.startMinutes !== null && s.endMinutes !== null)
    .sort((a: any, b: any) => a.startMinutes - b.startMinutes);

  if (todaySchedules.length === 0) return 'on_time';

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const schedule = todaySchedules.find((s: any) => currentMinutes <= s.endMinutes + 60) || todaySchedules[todaySchedules.length - 1];

  if (type === 'clock_in') {
    return currentMinutes > schedule.startMinutes + 5 ? 'late' : 'on_time';
  }

  if (currentMinutes < schedule.endMinutes - 5) return 'early_leave';
  if (currentMinutes > schedule.endMinutes + 30) return 'overtime';
  return 'on_time';
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json());

  // API Routes
  app.post('/api/login', (req, res) => {
    const username = (req.body.username || '').toString().trim();
    const password = (req.body.password || '').toString().trim();

    // Case-insensitive username match (common for user convenience), password is exact
    const user = db.users.find((u: any) =>
      u.username.toLowerCase() === username.toLowerCase() && u.password === password
    );

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const { password: _, ...userWithoutPassword } = user;
    res.json({ user: userWithoutPassword });
  });

  app.get('/api/attendance', (req, res) => {
    const { teacherId } = req.query;
    let records = db.attendance || [];
    if (teacherId) {
      records = records.filter((a: any) => a.teacherId === teacherId);
    }
    res.json(records);
  });

  app.get('/api/notifications', (req, res) => {
    res.json(db.notifications || []);
  });

  app.get('/api/teachers', (req, res) => {
    res.json(db.users.filter((u: any) => u.role === 'teacher').map((u: any) => {
      const { password, ...rest } = u; return rest;
    }));
  });

  app.post('/api/teachers', (req, res) => {
    const { name, username, password, role, specialty } = req.body;
    if (!name || !username || !password) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    const exists = db.users.find((u: any) => u.username === username);
    if (exists) {
      return res.status(400).json({ error: 'Username already exists' });
    }
    const newTeacher = {
      id: `t${Date.now()}`,
      name,
      username,
      password,
      specialty: String(specialty || '').trim(),
      role: (role === 'admin' ? 'admin' : 'teacher')
    };
    db.users.push(newTeacher);
    saveDb();
    const { password: _, ...rest } = newTeacher;
    res.json(rest);
  });

  app.put('/api/teachers/:id', (req, res) => {
    const teacher = db.users.find((u: any) => u.id === req.params.id && u.role === 'teacher');
    if (!teacher) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    const { name, username, password, specialty } = req.body;
    if (!name || !username) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const conflict = db.users.find((u: any) => u.username === username && u.id !== teacher.id);
    if (conflict) {
      return res.status(400).json({ error: 'Username already exists' });
    }

    teacher.name = name;
    teacher.username = username;
    teacher.specialty = String(specialty || '').trim();
    if (password) {
      teacher.password = password;
    }

    saveDb();
    const { password: _, ...rest } = teacher;
    res.json(rest);
  });

  app.delete('/api/teachers/:id', (req, res) => {
    const teacher = db.users.find((u: any) => u.id === req.params.id && u.role === 'teacher');
    if (!teacher) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    db.users = db.users.filter((u: any) => u.id !== req.params.id);
    db.schedules = db.schedules.filter((s: any) => s.teacherId !== req.params.id);
    db.attendance = db.attendance.filter((a: any) => a.teacherId !== req.params.id);
    db.qrSessions = db.qrSessions.filter((q: any) => q.teacherId !== req.params.id);
    saveDb();
    res.json({ success: true });
  });

  app.get('/api/qr-sessions', (req, res) => {
    res.json(db.qrSessions.filter((q: any) => q.active));
  });

  app.post('/api/qr/generate-global', (req, res) => {
    // Invalidate existing active global codes
    db.qrSessions.forEach((q: any) => {
      if (!q.teacherId) q.active = false;
    });

    const code = `QR_GLOBAL_${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    const session = {
      id: Math.random().toString(36).substr(2, 9),
      code,
      date: new Date().toISOString().split('T')[0],
      active: true
    };
    
    db.qrSessions.push(session);
    saveDb();
    res.json(session);
  });

  app.post('/api/qr/generate', (req, res) => {
    const { teacherId } = req.body;
    
    // Invalidate existing active codes for this teacher
    db.qrSessions.forEach((q: any) => {
      if (q.teacherId === teacherId) q.active = false;
    });

    const code = `QR_${teacherId}_${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    const session = {
      id: Math.random().toString(36).substr(2, 9),
      code,
      date: new Date().toISOString().split('T')[0],
      active: true,
      teacherId
    };
    
    db.qrSessions.push(session);
    saveDb();
    res.json(session);
  });

  app.post('/api/qr/deactivate/:id', (req, res) => {
    const session = db.qrSessions.find((q: any) => q.id === req.params.id);
    if (session) {
      session.active = false;
      saveDb();
    }
    res.json({ success: true });
  });

  app.get('/api/schedules', (req, res) => {
    res.json(db.schedules);
  });

  app.get('/api/schedules/:teacherId', (req, res) => {
    const sched = db.schedules.filter((s: any) => s.teacherId === req.params.teacherId);
    res.json(sched);
  });

  app.post('/api/schedules', (req, res) => {
    const { teacherId, subject, className, startTime, endTime, day } = req.body;
    if (!teacherId || !subject || !className || !startTime || !endTime || !day) {
      return res.status(400).json({ error: 'Missing required schedule fields' });
    }
    const teacher = db.users.find((u: any) => u.id === teacherId && u.role === 'teacher');
    if (!teacher) return res.status(404).json({ error: 'Teacher not found' });

    const schedule = {
      id: `s${Date.now()}`,
      teacherId,
      subject,
      className,
      startTime,
      endTime,
      day
    };
    db.schedules.push(schedule);
    addNotification('info', 'Schedule added', `${teacher.name} was assigned ${subject} on ${day}.`);
    saveDb();
    res.json(schedule);
  });

  app.put('/api/schedules/:id', (req, res) => {
    const { day, startTime, endTime, subject, className } = req.body;
    const idx = db.schedules.findIndex((s: any) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Schedule not found' });

    const schedule = db.schedules[idx];
    const updated = {
      ...schedule,
      day: day || schedule.day,
      startTime: startTime || schedule.startTime,
      endTime: endTime || schedule.endTime,
      subject: subject || schedule.subject,
      className: className || schedule.className
    };

    // Basic conflict check for same teacher
    const hasConflict = db.schedules.some((s: any) =>
      s.id !== updated.id &&
      s.teacherId === updated.teacherId &&
      s.day === updated.day &&
      !(updated.endTime <= s.startTime || s.endTime <= updated.startTime)
    );
    if (hasConflict) {
      return res.status(400).json({ error: 'Teacher has conflicting schedule at this time' });
    }

    db.schedules[idx] = updated;
    saveDb();
    res.json(updated);
  });

  app.delete('/api/schedules/:id', (req, res) => {
    const before = db.schedules.length;
    db.schedules = db.schedules.filter((s: any) => s.id !== req.params.id);
    if (db.schedules.length === before) return res.status(404).json({ error: 'Schedule not found' });
    addNotification('info', 'Schedule removed', 'A teaching schedule was removed.');
    saveDb();
    res.json({ success: true });
  });

  app.post('/api/attendance/clock', (req, res) => {
    const { teacherId, qrCode, latitude, longitude, deviceInfo, type } = req.body;

    if (type !== 'clock_in' && type !== 'clock_out') {
      return res.status(400).json({ error: 'Invalid attendance type' });
    }
    
    const trimmedQrCode = qrCode ? qrCode.trim() : '';
    // Find active QR code session
    const session = db.qrSessions.find((q: any) => q.active && q.code === trimmedQrCode);
    
    if (!session) {
      return res.status(400).json({ error: 'Invalid or deactivated QR code' });
    }
    
    // Check if the QR code belongs to this teacher (if it's not a global code)
    if (session.teacherId && session.teacherId !== teacherId) {
       return res.status(403).json({ error: 'This QR code is assigned to a different teacher.' });
    }

    const user = db.users.find((u: any) => u.id === teacherId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const now = new Date();
    let status = getScheduleStatus(teacherId, type, now);
    
    // Check GPS logic
    if (typeof latitude === 'number' && typeof longitude === 'number' && db.settings) {
      const distance = getDistance(db.settings.schoolLat, db.settings.schoolLng, latitude, longitude);
      if (distance > db.settings.maxDistanceKm) {
         status = 'invalid_location';
      }
    }

    const record = {
      id: Math.random().toString(36).substr(2, 9),
      teacherId,
      teacherName: user.name,
      date: now.toISOString().split('T')[0],
      time: now.toTimeString().split(' ')[0],
      type,
      status,
      latitude,
      longitude,
      deviceInfo
    };

    db.attendance.push(record);
    addNotification(
      status === 'on_time' ? 'success' : status === 'invalid_location' ? 'error' : 'warning',
      `${user.name} ${type === 'clock_in' ? 'clocked in' : 'clocked out'}`,
      `Attendance recorded as ${status.replace('_', ' ')} at ${record.time}.`
    );
    saveDb();

    res.json({ success: true, record });
  });

  // ==================== Leave Requests (ស្នើសុំច្បាប់) ====================
  app.get('/api/leave-requests', (req, res) => {
    const { teacherId } = req.query;
    let requests = db.leaves || [];
    if (teacherId) {
      requests = requests.filter((l: any) => l.teacherId === teacherId);
    }
    // Sort newest first
    requests = [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json(requests);
  });

  app.post('/api/leave-requests', (req, res) => {
    const { teacherId, date, type, reason } = req.body;

    if (!teacherId || !date || !type || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const user = db.users.find((u: any) => u.id === teacherId);
    if (!user) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    const leaveRequest = {
      id: Math.random().toString(36).substr(2, 9),
      teacherId,
      teacherName: user.name,
      date,
      type,
      reason: reason.trim(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };

    db.leaves = db.leaves || [];
    db.leaves.push(leaveRequest);
    saveDb();

    // Optional notification
    addNotification(
      'info',
      `Leave request from ${user.name}`,
      `Requested ${type} leave on ${date}`
    );

    res.json({ success: true, request: leaveRequest });
  });

  // Admin: Update leave request status (approve / reject)
  app.put('/api/leave-requests/:id', (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!['approved', 'rejected'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status. Must be approved or rejected' });
      }

      const leaves = db.leaves || [];
      const idx = leaves.findIndex((l: any) => l.id === id);
      if (idx === -1) {
        return res.status(404).json({ error: 'Leave request not found' });
      }

      leaves[idx].status = status;
      saveDb();

      // Notify the teacher (optional)
      const lr = leaves[idx];
      addNotification(
        status === 'approved' ? 'success' : 'warning',
        `Leave request ${status}`,
        `${lr.teacherName}'s ${lr.type} leave on ${lr.date} has been ${status}.`
      );

      res.json(leaves[idx]);
    } catch (e) {
      console.error('Error updating leave request', e);
      res.status(500).json({ error: 'Internal server error updating leave request' });
    }
  });

  app.get('/api/settings', (req, res) => {
    res.json(db.settings || { 
      schoolName: 'Demo School',
      schoolAddress: '',
      schoolPhone: '',
      schoolEmail: '',
      schoolLat: 11.5564, 
      schoolLng: 104.9282, 
      maxDistanceKm: 0.5,
      morningStart: '07:00',
      morningEnd: '11:30',
      afternoonStart: '13:00',
      afternoonEnd: '17:00',
      showLunarDates: true,
      showSolarDates: true,
    });
  });

  app.put('/api/settings', (req, res) => {
    const { 
      schoolName, schoolAddress, schoolPhone, schoolEmail, 
      schoolLat, schoolLng, maxDistanceKm,
      // New fields for time periods (ព្រឹក / ល្ងាច) and calendars
      morningStart, morningEnd, afternoonStart, afternoonEnd,
      showLunarDates, showSolarDates
    } = req.body;
    
    // Validate numeric fields
    const lat = Number(schoolLat);
    const lng = Number(schoolLng);
    const dist = Number(maxDistanceKm);
    
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(dist)) {
      return res.status(400).json({ error: 'Invalid settings formats' });
    }
    
    db.settings = { 
      ...db.settings, 
      schoolName: schoolName || '',
      schoolAddress: schoolAddress || '',
      schoolPhone: schoolPhone || '',
      schoolEmail: schoolEmail || '',
      schoolLat: lat, 
      schoolLng: lng, 
      maxDistanceKm: dist,
      // Persist time sessions
      morningStart: morningStart || '07:00',
      morningEnd: morningEnd || '11:30',
      afternoonStart: afternoonStart || '13:00',
      afternoonEnd: afternoonEnd || '17:00',
      // Persist calendar toggles
      showLunarDates: showLunarDates !== false,
      showSolarDates: showSolarDates !== false,
    };
    saveDb();
    res.json(db.settings);
  });

  // Catch unmatched API requests and return JSON (prevents SPA HTML fallback for /api/*)
  app.use('/api', (req, res) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  // Vite integration
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: true,           // Allow connections from other devices on the LAN
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Listen on all interfaces (0.0.0.0) so teachers on the same local network can access the app
    // and use the in-browser QR scanner (camera).
    app.listen(PORT, '0.0.0.0', () => {
      const interfaces = os.networkInterfaces();
      const addresses: string[] = [];

      for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name] || []) {
          if (iface.internal || iface.family !== 'IPv4') continue;
          addresses.push(`http://${iface.address}:${PORT}`);
        }
      }

      console.log(`\nServer running!`);
      console.log(`  Local:    http://localhost:${PORT}`);
      if (addresses.length) {
        console.log(`  Network:  ${addresses.join('\n            ')}`);
      }
      console.log(`\nTo use the QR scanner from other devices (phones/laptops) on the same Wi-Fi:`);
      console.log(`  1. Open one of the "Network" URLs above from the client device.`);
      console.log(`  2. If the camera is blocked (common on LAN IPs), add the origin to Chrome/Edge flags:`);
      console.log(`     - Go to: chrome://flags`);
      console.log(`     - Search for: "Insecure origins treated as secure"`);
      console.log(`     - Add this exact origin (one per line) and relaunch the browser:`);
      addresses.forEach(addr => {
        const origin = addr.replace('http://', '').replace('https://', '');
        console.log(`       http://${origin}`);
      });
      console.log(`  3. Alternative (one-time): launch Chrome/Edge with the flag:`);
      addresses.forEach(addr => {
        const origin = addr.replace('http://', '').replace('https://', '');
        console.log(`       --unsafely-treat-insecure-origin-as-secure=http://${origin}`);
      });
      console.log(`\n`);
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on http://localhost:${PORT} (and LAN IPs)`);
    });
  }
}

startServer();
