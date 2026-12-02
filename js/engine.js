/**
 * ENGINE.JS — Il "cuore" dell'applicazione (Cloud Version)
 * Gestisce i dati via Firebase Firestore e Authentication.
 * Sincronizzazione in tempo reale per multi-utenza.
 */
const Engine = (() => {
  // ── FIREBASE INITIALIZATION ────────────────────────────────────────────────
  if (!firebase.apps.length) {
    firebase.initializeApp(window.firebaseConfig);
  }
  const db = firebase.firestore();
  const auth = firebase.auth();

  // ── STATO INIZIALE & SCHEMI ──────────────────────────────────────────────────
  const INITIAL_DB = {
    school_years: [{ id: 2, name: '2026/27', is_active: 1, start_date: '2026-09-01', end_date: '2027-08-31' }],
    users: [],
    teachers: [],
    classes: [],
    schedule: [],
    absences: [],
    trips: [],
    substitutions: [],
    notifications: [],
    logs: [],
    long_term_assignments: [],
    school_events: [],
    spaces: [],
    space_bookings: [],
    board_config: []
  };

  const BACHECA_EMAIL = 'bacheca.pola@padregemelli.net';

  const DEFAULT_SPACES = [
    { id: 'sp_aula_magna', name: 'Aula Magna', category: 'Aula', sort_order: 1, active: true },
    { id: 'sp_aula_indaco', name: 'Aula Indaco', category: 'Aula', sort_order: 2, active: true },
    { id: 'sp_aula_arancione', name: 'Aula Arancione', category: 'Aula', sort_order: 3, active: true },
    { id: 'sp_aula_verde', name: 'Aula Verde', category: 'Aula', sort_order: 4, active: true },
    { id: 'sp_aula_multimediale', name: 'Aula Multimediale', category: 'Aula', sort_order: 5, active: true },
    { id: 'sp_lim_piano_terra', name: 'LIM Piano Terra', category: 'LIM', sort_order: 6, active: true },
    { id: 'sp_lim_primo_piano', name: 'LIM Primo Piano', category: 'LIM', sort_order: 7, active: true },
    { id: 'sp_lab_scienze', name: 'Laboratorio Scienze', category: 'Laboratorio', sort_order: 8, active: true },
    { id: 'sp_lab_informatica', name: 'Laboratorio Informatica', category: 'Laboratorio', sort_order: 9, active: true },
    { id: 'sp_aula_lettura', name: 'Aula Lettura', category: 'Aula', sort_order: 10, active: true },
    { id: 'sp_aula_piano_terra_1', name: 'Aula Piano Terra 1', category: 'Aula', sort_order: 11, active: true },
    { id: 'sp_aula_piano_terra_2', name: 'Aula Piano Terra 2', category: 'Aula', sort_order: 12, active: true },
    { id: 'sp_spazio_ascolto', name: 'Spazio Ascolto', category: 'Spazio', sort_order: 13, active: true },
    { id: 'sp_aula_musica', name: 'Aula Musica', category: 'Aula', sort_order: 14, active: true },
    { id: 'sp_carrello_pc_1', name: 'Carrello PC 1', category: 'Carrello', sort_order: 15, active: true },
    { id: 'sp_carrello_pc_2', name: 'Carrello PC 2', category: 'Carrello', sort_order: 16, active: true },
    { id: 'sp_carrello_tablet', name: 'Carrello Tablet', category: 'Carrello', sort_order: 17, active: true },
    { id: 'sp_spazio_agora', name: 'Spazio AGORÀ', category: 'Spazio', sort_order: 18, active: true }
  ];

  const ROLE_LEVELS = { admin_master: 100, admin: 50, director: 30, secretary: 20, teacher: 10, bacheca: 5 };

  let _db = { ...INITIAL_DB };
  let _sandboxDb = null;
  let _initialized = false;
  let _onDataUpdate = null;

  // ── SANDBOX ISOLATION (Sessione Locale Protetta) ─────────────────────────
  function isSandboxActive() {
    return localStorage.getItem('sg_sandbox_active') === 'true';
  }

  function _loadSandbox() {
    if (_sandboxDb) return _sandboxDb;
    const raw = localStorage.getItem('sg_sandbox_db');
    if (raw) {
      try { _sandboxDb = JSON.parse(raw); return _sandboxDb; } catch(e) {}
    }
    return null;
  }

  function _getActiveDb() {
    if (isSandboxActive()) {
      const s = _loadSandbox();
      if (s) return s;
    }
    return _db;
  }

  function _saveSandbox(sDb) {
    _sandboxDb = sDb;
    localStorage.setItem('sg_sandbox_db', JSON.stringify(sDb));
    if (_onDataUpdate) _onDataUpdate(sDb);
  }

  function startSandbox(yearId) {
    const targetYearId = Number(yearId || (_db.school_years.find(y => y.is_active)?.id || 1));
    const targetD = new Date();
    if (targetD.getDay() === 0) targetD.setDate(targetD.getDate() + 1);
    else if (targetD.getDay() === 6) targetD.setDate(targetD.getDate() + 2);
    const testDate = targetD.toISOString().slice(0, 10);

    const NAMES = [
      'MARIO ROSSI', 'ANNA BIANCHI', 'LUIGI VERDI', 'ELENA NERI', 'GIUSEPPE RUSSO',
      'LAURA FRANCHI', 'MARCO COSTA', 'GIOVANNA GALLI', 'PAOLO RIZZI', 'SILVIA MORI',
      'ROBERTO FERRARI', 'FRANCESCA GRECO', 'STEFANO BRUNI', 'MONICA LOMBARDI', 'ALESSANDRO SERRA'
    ];
    const SUBJECTS = ['MATEMATICA', 'LETTERE', 'INGLESE', 'ARTE', 'ED. FISICA', 'STORIA', 'SCIENZE', 'TECNOLOGIA', 'MUSICA', 'RELIGIONE'];
    const SECTIONS = ['A', 'B', 'C', 'D', 'E'];
    const DAYS = ['LUNEDI', 'MARTEDI', 'MERCOLEDI', 'GIOVEDI', 'VENERDI'];

    const classes = [];
    const classIds = [];
    SECTIONS.forEach(sec => {
      [1, 2, 3].forEach(grade => {
        const name = `${grade}${sec}`;
        const id = 1000 + classIds.length;
        classes.push({ id, name, school_year_id: targetYearId });
        classIds.push(id);
      });
    });

    const teachers = NAMES.map((name, i) => ({
      id: 500 + i, name,
      subject: SUBJECTS[i % SUBJECTS.length],
      assigned_classes: 'Tutte',
      email: `${name.toLowerCase().replace(/\s+/g, '.')}@scuola.it`,
      school_year_id: targetYearId,
      hours_subs: 10, hours_trips: 0, is_available: 1
    }));

    const schedule = [];
    teachers.forEach((t, i) => {
      DAYS.forEach(day => {
        if (i < 2) {
          for (let h = 8; h <= 13; h++) {
            schedule.push({
              id: 2000 + schedule.length, teacher_id: t.id, day,
              hour: h, class_id: classIds[h % classIds.length], slot_type: 'normal', raw_value: 'OK', school_year_id: targetYearId
            });
          }
        } else {
          const h = 8 + ((i + DAYS.indexOf(day)) % 6);
          schedule.push({
            id: 2000 + schedule.length, teacher_id: t.id, day,
            hour: h, class_id: classIds[i % classIds.length], slot_type: 'normal', raw_value: 'OK', school_year_id: targetYearId
          });
          if (i % 3 === 0) {
            schedule.push({
              id: 2010 + schedule.length, teacher_id: t.id, day,
              hour: (h + 1) > 13 ? 8 : (h + 1), class_id: null, slot_type: 'disponibile', raw_value: 'DIS', school_year_id: targetYearId
            });
          }
        }
      });
    });

    const absences = [teachers[0], teachers[1]].map((t, idx) => ({
      id: 3000 + idx,
      teacher_id: t.id,
      teacher_name: t.name,
      date: testDate,
      type: 'assenza_giornaliera',
      status: 'approved',
      school_year_id: targetYearId
    }));

    const sandbox = {
      ...INITIAL_DB,
      school_years: [..._db.school_years],
      users: [..._db.users],
      classes,
      teachers,
      schedule,
      absences,
      substitutions: [],
      trips: [],
      notifications: [],
      logs: [],
      long_term_assignments: [],
      school_events: [],
      spaces: DEFAULT_SPACES.map(s => ({ ...s })),
      space_bookings: [],
      board_config: [...(_db.board_config || [])]
    };

    localStorage.setItem('sg_sandbox_active', 'true');
    _saveSandbox(sandbox);
    return { ok: true, testDate };
  }

  function stopSandbox() {
    localStorage.removeItem('sg_sandbox_active');
    localStorage.removeItem('sg_sandbox_db');
    _sandboxDb = null;
    if (_onDataUpdate) _onDataUpdate(_db);
    return { ok: true };
  }

  // ── REAL-TIME SYNC ─────────────────────────────────────────────────────────
  async function _initSync(callback) {
    if (_initialized) return;
    _onDataUpdate = callback;

    const collections = [
      'school_years', 'users', 'teachers', 'classes', 'schedule', 
      'absences', 'trips', 'substitutions', 'notifications', 'logs', 'long_term_assignments',
      'school_events', 'spaces', 'space_bookings', 'board_config'
    ];

    try {
      const snapshot = await db.collection('system').doc('metadata').get();
      if (!snapshot.exists) {
          console.log("Database cloud vuoto. Avvio migrazione iniziale...");
          await _performMigration();
      }

      // Sincronizzazione in tempo reale di tutte le collezioni
      const initPromises = collections.map(col => {
        return new Promise(resolve => {
          let isFirst = true;
          db.collection(col).onSnapshot(snap => {
            _db[col] = snap.docs.map(doc => {
              const data = doc.data();
              const id = isNaN(doc.id) ? doc.id : Number(doc.id);
              return { ...data, id };
            });
            if (isFirst) {
              isFirst = false;
              resolve();
            } else if (_initialized && _onDataUpdate) {
              _onDataUpdate(_db);
            }
          }, err => {
            console.error(`Errore Sync [${col}]:`, err);
            if (isFirst) {
              isFirst = false;
              resolve();
            }
          });
        });
      });

      await Promise.all(initPromises);

      // Auto-allineamento anno scolastico attivo da 2025/26 a 2026/27 se presente
      const y25 = (_db.school_years || []).find(y => y.name === '2025/26' || y.id == 2);
      if (y25 && y25.name === '2025/26') {
        y25.name = '2026/27';
        y25.start_date = '2026-09-01';
        y25.end_date = '2027-08-31';
        try {
          await db.collection('school_years').doc(String(y25.id)).update({
            name: '2026/27',
            start_date: '2026-09-01',
            end_date: '2027-08-31'
          });
        } catch(e) {
          console.warn('Allineamento anno cloud completato in locale');
        }
      }

      _initialized = true;
      if (_onDataUpdate) _onDataUpdate(_db);
    } catch (err) {
      console.error("Errore Inizializzazione Firebase:", err);
    }
  }

  async function _performMigration() {
    const localRaw = localStorage.getItem('sg_supplenze_db');
    if (!localRaw) return;

    let localData;
    try { localData = JSON.parse(localRaw); } catch(e) { return; }

    console.log("Migrazione dati locali verso Cloud...");
    const batch = db.batch();
    
    for (const key of Object.keys(localData)) {
      if (Array.isArray(localData[key])) {
        localData[key].forEach(item => {
          const docId = String(item.id || Date.now() + Math.random());
          const { id, ...data } = item;
          const docRef = db.collection(key).doc(docId);
          batch.set(docRef, data);
        });
      }
    }
    
    batch.set(db.collection('system').doc('metadata'), { 
      migrated: true, 
      timestamp: firebase.firestore.FieldValue.serverTimestamp() 
    });
    
    await batch.commit();
    console.log("Migrazione completata con successo.");
  }

  // ── HELPER DATA ─────────────────────────────────────────────────────────────
  const DAYS = ['LUNEDI', 'MARTEDI', 'MERCOLEDI', 'GIOVEDI', 'VENERDI'];
  const SCHOOL_HOURS = {
    LUNEDI:    [8, 9, 10, 11, 12, 13, 14, 15],
    MARTEDI:   [8, 9, 10, 11],
    MERCOLEDI: [8, 9, 10, 11, 12, 13, 14, 15],
    GIOVEDI:   [8, 9, 10, 11, 12, 13, 14, 15],
    VENERDI:   [8, 9, 10, 11, 12, 13, 14, 15],
    SABATO:    [8, 9, 10, 11, 12]
  };

  function getDayOfWeek(dateStr) {
    const d = new Date(dateStr + 'T12:00:00');
    return ['DOMENICA', 'LUNEDI', 'MARTEDI', 'MERCOLEDI', 'GIOVEDI', 'VENERDI', 'SABATO'][d.getDay()] || null;
  }

  // ── API ENGINE ──────────────────────────────────────────────────────────────

  const api = {
    init: (callback) => _initSync(callback),
    onAuth: (callback) => auth.onAuthStateChanged(callback),
    
    getDb: () => _getActiveDb(),
    isSandboxActive,
    startSandbox,
    stopSandbox,

    logActivity: async (userId, action, details) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.logs = sDb.logs || [];
        sDb.logs.unshift({
          timestamp: new Date().toISOString(),
          username: userId || 'system',
          action,
          detail: details || ''
        });
        _saveSandbox(sDb);
        return;
      }
      await db.collection('logs').add({
        timestamp: new Date().toISOString(),
        username: userId || 'system',
        action,
        detail: details || ''
      });
    },
    getLogs: () => [...(_getActiveDb().logs || [])].map(l => ({
      ...l,
      username: l.username || l.user_id || 'system',
      detail: l.detail || l.details || ''
    })).sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp)),

    // ── ANNI SCOLASTICI ──
    getYears: () => _getActiveDb().school_years,
    addYear: async (y) => {
      const id = Date.now();
      const newYear = { ...y, id, is_active: 0 };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.school_years.push(newYear);
        _saveSandbox(sDb);
        return newYear;
      }
      await db.collection('school_years').doc(String(id)).set(newYear);
      return newYear;
    },
    activateYear: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.school_years.forEach(y => y.is_active = (y.id == id ? 1 : 0));
        _saveSandbox(sDb);
        return;
      }
      const batch = db.batch();
      _db.school_years.forEach(y => {
        batch.update(db.collection('school_years').doc(String(y.id)), { is_active: (y.id == id ? 1 : 0) });
      });
      await batch.commit();
    },
    deleteYear: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.school_years = sDb.school_years.filter(y => y.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('school_years').doc(String(id)).delete();
    },

    // ── AUTH (Misto locale/email per compatibilità) ──
    getUser: () => auth.currentUser,
    onAuth: (cb) => auth.onAuthStateChanged(cb),
    login: async (username, password) => {
        const currentDb = _getActiveDb();
        let user = currentDb.users.find(u => u.username && u.username.toLowerCase() === username.toLowerCase() && u.password_hash === password);
        if (!user && username.toLowerCase() === 'admin' && (password === 'admin' || password === 'admin123')) {
          user = { id: 1, username: 'admin', role: 'admin_master', name: 'Amministratore' };
        }
        if (!user) throw new Error('Credenziali non valide.');
        const teacher = user.teacher_id ? currentDb.teachers.find(t => t.id === user.teacher_id) : null;
        return { token: 'cloud-' + user.id, user: { ...user, teacher } };
    },

    loginWithGoogle: async () => {
      const provider = new firebase.auth.GoogleAuthProvider();
      const result = await auth.signInWithPopup(provider);
      const email = result.user.email;

      if (!email.toLowerCase().endsWith('@padregemelli.net')) {
        await auth.signOut();
        throw new Error(`Accesso negato. Usa l'account @padregemelli.net.`);
      }

      const currentDb = _getActiveDb();

      // Account dedicato Bacheca (sola lettura, mai censito tra i docenti)
      if (email.toLowerCase().trim() === BACHECA_EMAIL) {
        const existingBacheca = currentDb.users.find(u => (u.email || '').toLowerCase().trim() === BACHECA_EMAIL);
        if (existingBacheca) {
          return { token: existingBacheca.id || 'bacheca', user: { ...existingBacheca, role: 'bacheca', teacher: null } };
        }
        const bachecaUser = {
          username: 'bacheca.pola',
          name: 'Bacheca Scuola',
          role: 'bacheca',
          teacher_id: null,
          email: BACHECA_EMAIL,
          created_at: new Date().toISOString()
        };
        try {
          const docRef = await db.collection('users').add(bachecaUser);
          return { token: docRef.id, user: { ...bachecaUser, id: docRef.id, teacher: null } };
        } catch (e) {
          return { token: 'bacheca', user: { ...bachecaUser, id: 'bacheca', teacher: null } };
        }
      }

      const teacher = currentDb.teachers.find(t => t.email && t.email.toLowerCase() === email.toLowerCase());
      const adminUser = currentDb.users.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
      
      const user = adminUser || currentDb.users.find(u => u.teacher_id === (teacher ? teacher.id : null));
      if (!user) {
        if (teacher) {
           const initialRole = (teacher.role === 'admin' || teacher.is_admin) ? 'admin' : 'teacher';
           const newUser = {
             username: email.split('@')[0],
             role: initialRole, teacher_id: teacher.id,
             email, created_at: new Date().toISOString()
           };
           const docRef = await db.collection('users').add(newUser);
           return { token: docRef.id, user: { ...newUser, id: docRef.id, teacher } };
        }
        await auth.signOut();
        throw new Error(`Utente ${email} non presente nel database scolastico.`);
      }

      // Se il docente è stato promosso a gestore o reimpostato, sincronizza il ruolo
      if (teacher && user.role !== 'admin_master' && teacher.role && user.role !== teacher.role) {
        user.role = teacher.role;
        db.collection('users').doc(String(user.id)).update({ role: teacher.role }).catch(() => {});
      }

      return { token: user.id || user.username, user: { ...user, teacher } };
    },

    logout: () => auth.signOut(),

    getUsers: () => _getActiveDb().users,
    addUser: async (u) => {
       const user = { ...u, created_at: new Date().toISOString() };
       if (isSandboxActive()) {
         const sDb = _getActiveDb();
         const id = Date.now();
         const newU = { ...user, id };
         sDb.users.push(newU);
         _saveSandbox(sDb);
         return newU;
       }
       const docRef = await db.collection('users').add(user);
       return { ...user, id: docRef.id };
    },
    updateUser: async (id, u) => {
       if (isSandboxActive()) {
         const sDb = _getActiveDb();
         const idx = sDb.users.findIndex(x => x.id == id);
         if (idx !== -1) { sDb.users[idx] = { ...sDb.users[idx], ...u }; _saveSandbox(sDb); }
         return;
       }
       await db.collection('users').doc(String(id)).update(u);
    },
    deleteUser: async (id) => {
       if (isSandboxActive()) {
         const sDb = _getActiveDb();
         sDb.users = sDb.users.filter(x => x.id != id);
         _saveSandbox(sDb);
         return;
       }
       await db.collection('users').doc(String(id)).delete();
    },

    // ── DOCENTI ──
    getTeachers: (yearId) => {
      const currentDb = _getActiveDb();
      const yid = Number(yearId || currentDb.school_years.find(y => y.is_active)?.id);
      return currentDb.teachers.filter(t => Number(t.school_year_id) === yid).sort((a,b)=>a.name.localeCompare(b.name));
    },
    addTeacher: async (t) => {
      const id = Date.now();
      const newT = { ...t, hours_subs: parseInt(t.hours_subs)||0, hours_trips: parseInt(t.hours_trips)||0, is_available: 1, id };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.teachers.push(newT);
        _saveSandbox(sDb);
        return newT;
      }
      await db.collection('teachers').doc(String(id)).set(newT);
      return newT;
    },
    updateTeacher: async (id, t) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const idx = sDb.teachers.findIndex(x => x.id == id);
        if (idx !== -1) { sDb.teachers[idx] = { ...sDb.teachers[idx], ...t }; _saveSandbox(sDb); }
        return;
      }
      await db.collection('teachers').doc(String(id)).update(t);
    },
    deleteTeacher: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.teachers = sDb.teachers.filter(x => x.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('teachers').doc(String(id)).delete();
    },
    adjustHours: async (id, delta, type='subs') => {
      const currentDb = _getActiveDb();
      const t = currentDb.teachers.find(x => x.id == id);
      if (t) {
        const field = type === 'trips' ? 'hours_trips' : 'hours_subs';
        const newVal = Math.max(0, (t[field] || 0) + delta);
        if (isSandboxActive()) {
          t[field] = newVal;
          _saveSandbox(currentDb);
          return;
        }
        await db.collection('teachers').doc(String(id)).update({ [field]: newVal });
      }
    },

    // ── CLASSI ──
    getClasses: (yearId) => {
      const currentDb = _getActiveDb();
      const yid = Number(yearId || currentDb.school_years.find(y => y.is_active)?.id);
      return currentDb.classes.filter(c => Number(c.school_year_id) === yid).sort((a,b)=>a.name.localeCompare(b.name));
    },
    addClass: async (c) => {
      const id = Date.now();
      const cls = { ...c, id, name: c.name.toUpperCase().trim() };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.classes.push(cls);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('classes').doc(String(id)).set(cls);
    },
    addBulkClasses: async (names, yearId) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        names.forEach(n => {
          const id = Date.now() + Math.random();
          sDb.classes.push({ name: n.toUpperCase().trim(), school_year_id: yearId, id });
        });
        _saveSandbox(sDb);
        return;
      }
      const batch = db.batch();
      names.forEach(n => {
        const id = String(Date.now() + Math.random());
        batch.set(db.collection('classes').doc(id), { name: n.toUpperCase().trim(), school_year_id: yearId, id });
      });
      await batch.commit();
    },
    deleteClass: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.classes = sDb.classes.filter(x => x.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('classes').doc(String(id)).delete();
    },

    // ── ORARIO ──
    determineScheduleType: (date, yearId) => {
      const yid = String(yearId);
      const currentDb = _getActiveDb();
      let periods = currentDb.schedule_periods?.[yid];
      if (!periods) {
        try {
          const loc = localStorage.getItem(`sg_sched_periods_${yid}`);
          if (loc) periods = JSON.parse(loc);
        } catch(e) {}
      }
      if (periods?.provvisorio?.start_date && periods?.provvisorio?.end_date && date) {
        if (date >= periods.provvisorio.start_date && date <= periods.provvisorio.end_date) {
          return 'provvisorio';
        }
      }
      return 'definitivo';
    },

    getSchedule: (yearId, teacherId, day, scheduleType, date) => {
      const currentDb = _getActiveDb();
      const yid = Number(yearId);
      const tid = teacherId ? Number(teacherId) : null;
      let targetType = scheduleType;
      if (!targetType && date) {
        targetType = Engine.determineScheduleType(date, yearId);
      }
      return currentDb.schedule.filter(s => 
        Number(s.school_year_id) === yid && 
        (!tid || Number(s.teacher_id) === tid) &&
        (!day || s.day === day.toUpperCase()) &&
        (!targetType || s.schedule_type === targetType || (!s.schedule_type && targetType === 'definitivo'))
      ).sort((a,b) => a.hour - b.hour);
    },
    updateSlot: async (slot) => {
      const { teacher_id, day, hour, raw_value, school_year_id, schedule_type = 'definitivo' } = slot;
      const currentDb = _getActiveDb();
      const classes = currentDb.classes.filter(c => c.school_year_id == school_year_id);
      let slot_type = 'empty', class_id = null;
      if (raw_value) {
        const v = raw_value.trim().toUpperCase();
        if (v === 'DIS') slot_type = 'disponibile';
        else if (v === 'ECC') slot_type = 'eccedente';
        else if (v === 'R') slot_type = 'ricevimento';
        else if (v === '*' || v === '') slot_type = 'asterisco';
        else {
          const cls = classes.find(c => c.name.toUpperCase() === v.replace(/[*]/g,''));
          if (cls) { slot_type = 'normal'; class_id = cls.id; }
          else slot_type = 'empty';
        }
      }

      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const existing = sDb.schedule.find(s => s.teacher_id == teacher_id && s.day == day && s.hour == hour && s.school_year_id == school_year_id && (s.schedule_type || 'definitivo') === schedule_type);
        if (existing) {
          Object.assign(existing, { class_id, slot_type, raw_value, schedule_type });
        } else {
          sDb.schedule.push({ id: Date.now() + Math.random(), teacher_id, day, hour, class_id, slot_type, raw_value, school_year_id, schedule_type });
        }
        _saveSandbox(sDb);
        return;
      }

      const docId = `${teacher_id}_${day}_${hour}_${school_year_id}_${schedule_type}`;
      await db.collection('schedule').doc(docId).set({
        teacher_id, day, hour, class_id, slot_type, raw_value, school_year_id, schedule_type
      });
    },

    getSchedulePeriodsSync: (yearId) => {
      const yid = String(yearId);
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        return sDb.schedule_periods?.[yid] || { provvisorio: { start_date: '', end_date: '' }, definitivo: { start_date: '', end_date: '' } };
      }
      if (_db.schedule_periods?.[yid]) return _db.schedule_periods[yid];
      const loc = localStorage.getItem(`sg_sched_periods_${yid}`);
      if (loc) {
        try {
          const parsed = JSON.parse(loc);
          if (!_db.schedule_periods) _db.schedule_periods = {};
          _db.schedule_periods[yid] = parsed;
          return parsed;
        } catch(e) {}
      }
      return { provvisorio: { start_date: '', end_date: '' }, definitivo: { start_date: '', end_date: '' } };
    },

    getSchedulePeriods: async (yearId) => {
      const yid = String(yearId);
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        return sDb.schedule_periods?.[yid] || {
          provvisorio: { start_date: '', end_date: '' },
          definitivo: { start_date: '', end_date: '' }
        };
      }
      // 1. Fallback immediato sincrono da memoria / cache locale (0 ms)
      if (_db.schedule_periods?.[yid]) return _db.schedule_periods[yid];
      const loc = localStorage.getItem(`sg_sched_periods_${yid}`);
      if (loc) {
        try {
          const parsed = JSON.parse(loc);
          if (!_db.schedule_periods) _db.schedule_periods = {};
          _db.schedule_periods[yid] = parsed;
          return parsed;
        } catch(e) {}
      }

      // 2. Lettura Firestore con timeout di salvaguardia (max 1.5s per evitare qualsiasi freeze)
      try {
        const fetchPromise = db.collection('system').doc(`schedule_periods_${yid}`).get();
        const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500));
        const snap = await Promise.race([fetchPromise, timeoutPromise]);
        if (snap && snap.exists) {
          const data = snap.data();
          if (!_db.schedule_periods) _db.schedule_periods = {};
          _db.schedule_periods[yid] = data;
          localStorage.setItem(`sg_sched_periods_${yid}`, JSON.stringify(data));
          return data;
        }
      } catch(e) {
        // Fallback silenzioso
      }

      return {
        provvisorio: { start_date: '', end_date: '' },
        definitivo: { start_date: '', end_date: '' }
      };
    },

    saveSchedulePeriod: async ({ school_year_id, type, start_date, end_date }) => {
      const yid = String(school_year_id);
      let curr = await Engine.getSchedulePeriods(yid);
      if (!curr) curr = { provvisorio: { start_date: '', end_date: '' }, definitivo: { start_date: '', end_date: '' } };
      curr[type] = { start_date: start_date || '', end_date: end_date || '' };
      
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        if (!sDb.schedule_periods) sDb.schedule_periods = {};
        sDb.schedule_periods[yid] = curr;
        _saveSandbox(sDb);
        return curr;
      }
      if (!_db.schedule_periods) _db.schedule_periods = {};
      _db.schedule_periods[yid] = curr;
      localStorage.setItem(`sg_sched_periods_${yid}`, JSON.stringify(curr));
      try {
        await db.collection('system').doc(`schedule_periods_${yid}`).set(curr);
      } catch(e) {
        console.error('Errore salvataggio periodi cloud:', e);
      }
      return curr;
    },

    clearSchedule: async (yearId, type = 'all') => {
      const yid = Number(yearId);
      const currentDb = _getActiveDb();
      
      const matchesType = (slot) => {
        if (!type || type === 'all') return true;
        const raw = (slot.raw_value || '').toUpperCase().trim();
        const st = slot.slot_type;
        const schedType = slot.schedule_type || 'definitivo';

        if (type === 'provvisorio') {
          return schedType === 'provvisorio';
        }
        if (type === 'definitivo') {
          return schedType === 'definitivo';
        }
        if (type === 'ricevimento' || type === 'R') {
          return st === 'ricevimento' || raw === 'R';
        }
        if (type === 'disponibile' || type === 'DIS') {
          return st === 'disponibile' || raw === 'DIS';
        }
        if (type === 'eccedente' || type === 'ECC') {
          return st === 'eccedente' || raw === 'ECC';
        }
        return false;
      };

      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.schedule = sDb.schedule.filter(s => {
          if (Number(s.school_year_id) !== yid && String(s.school_year_id) !== String(yearId)) return true;
          return !matchesType(s);
        });
        if (type === 'provvisorio' && sDb.schedule_periods?.[String(yearId)]) {
          sDb.schedule_periods[String(yearId)].provvisorio = { start_date: '', end_date: '' };
        } else if (type === 'definitivo' && sDb.schedule_periods?.[String(yearId)]) {
          sDb.schedule_periods[String(yearId)].definitivo = { start_date: '', end_date: '' };
        }
        _saveSandbox(sDb);
        return { ok: true };
      }

      const snap = await db.collection('schedule').get();
      const batch = db.batch();
      let count = 0;
      
      snap.docs.forEach(doc => {
        const data = doc.data();
        if (data.school_year_id == yearId || data.school_year_id == yid) {
          if (matchesType(data)) {
            batch.delete(doc.ref);
            count++;
          }
        }
      });

      if (count > 0) {
        await batch.commit();
      }

      if (type === 'provvisorio' || type === 'definitivo') {
        await Engine.saveSchedulePeriod({ school_year_id: yearId, type, start_date: '', end_date: '' });
      }

      currentDb.schedule = currentDb.schedule.filter(s => {
        if (Number(s.school_year_id) !== yid && String(s.school_year_id) !== String(yearId)) return true;
        return !matchesType(s);
      });

      return { ok: true, deleted: count };
    },

    // ── ASSENZE ──
    getAbsences: (date, yearId) => {
      const currentDb = _getActiveDb();
      const yid = Number(yearId);
      return currentDb.absences.filter(a => 
        (!date || a.date === date) && 
        (!yid || Number(a.school_year_id) === yid)
      ).map(a => ({
        ...a, 
        teacher_name: currentDb.teachers.find(t=>t.id == a.teacher_id)?.name || '?',
        status: a.status || 'approved'
      })).sort((a,b) => a.teacher_name.localeCompare(b.teacher_name));
    },
    addAbsence: async (a, creatorId) => {
      const teachersToProcess = Array.isArray(a.teacher_id) ? a.teacher_id : [a.teacher_id];
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        teachersToProcess.forEach(tid => {
          const absId = Date.now() + Math.random();
          const status = a.status || 'approved';
          sDb.absences.push({ ...a, id: absId, teacher_id: tid, status, created_at: new Date().toISOString() });
        });
        _saveSandbox(sDb);
        return;
      }

      const batch = db.batch();
      for (const tid of teachersToProcess) {
        const absId = String(Date.now() + Math.random());
        const status = a.status || 'approved';
        const docRef = db.collection('absences').doc(absId);
        batch.set(docRef, { ...a, teacher_id: tid, status, created_at: new Date().toISOString() });

        const notifId = String(Date.now() + Math.random());
        batch.set(db.collection('notifications').doc(notifId), {
          teacher_id: tid,
          date: a.date,
          type: a.type || 'assenza_giornaliera',
          status: status,
          processed_by: creatorId || 'system',
          created_at: new Date().toISOString()
        });
      }
      await batch.commit();
    },
    updateAbsenceStatus: async (id, status) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const a = sDb.absences.find(x => x.id == id);
        if (a) { a.status = status; _saveSandbox(sDb); }
        return;
      }
      await db.collection('absences').doc(String(id)).update({ status });
    },
    updateAbsence: async (id, updates) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const a = sDb.absences.find(x => x.id == id);
        if (a) { Object.assign(a, updates, { is_regularized: true, updated_at: new Date().toISOString() }); _saveSandbox(sDb); }
        return;
      }
      await db.collection('absences').doc(String(id)).update({
        ...updates,
        is_regularized: true,
        updated_at: new Date().toISOString()
      });
    },
    updateAbsenceBatch: async (ids, updates) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        ids.forEach(id => {
          const a = sDb.absences.find(x => x.id == id);
          if (a) Object.assign(a, updates, { is_regularized: true, updated_at: new Date().toISOString() });
        });
        _saveSandbox(sDb);
        return;
      }
      const batch = db.batch();
      ids.forEach(id => {
        batch.update(db.collection('absences').doc(String(id)), {
          ...updates,
          is_regularized: true,
          updated_at: new Date().toISOString()
        });
      });
      await batch.commit();
    },
    deleteAbsence: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.absences = sDb.absences.filter(x => x.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('absences').doc(String(id)).delete();
    },

    // ── SOSTITUZIONI ──
    assignSubstitution: async (sub) => {
      const id = String(Date.now() + Math.random());
      const newSub = { ...sub, id, created_at: new Date().toISOString() };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.substitutions = (sDb.substitutions || []).filter(s => !(s.date === sub.date && s.hour == sub.hour && s.absent_teacher_id == sub.absent_teacher_id && s.sub_role === sub.sub_role));
        sDb.substitutions.push(newSub);
        _saveSandbox(sDb);
        return newSub;
      }
      await db.collection('substitutions').doc(id).set(newSub);
      return newSub;
    },
    rejectSubstitution: async (id, rejectReason) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const sub = (sDb.substitutions || []).find(s => s.id == id);
        if (sub) {
          sub.status = 'rejected';
          sub.accepted = false;
          sub.reject_reason = rejectReason || 'Rifiutata dal docente';
          sub.rejected_at = new Date().toISOString();
          _saveSandbox(sDb);
        }
        return;
      }
      await db.collection('substitutions').doc(String(id)).update({
        status: 'rejected',
        accepted: false,
        reject_reason: rejectReason || 'Rifiutata dal docente',
        rejected_at: new Date().toISOString()
      });
    },
    acceptSubstitution: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const sub = (sDb.substitutions || []).find(s => s.id == id);
        if (sub) {
          sub.status = 'approved';
          sub.accepted = true;
          sub.accepted_at = new Date().toISOString();
          _saveSandbox(sDb);
        }
        return;
      }
      await db.collection('substitutions').doc(String(id)).update({
        status: 'approved',
        accepted: true,
        accepted_at: new Date().toISOString()
      });
    },
    deleteSubstitution: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.substitutions = (sDb.substitutions || []).filter(s => s.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('substitutions').doc(String(id)).delete();
    },

    // Business Logic Helper
    getDailySubstitutions: (date, yearId) => {
      const dayOfWeek = getDayOfWeek(date);
      if (!dayOfWeek || !SCHOOL_HOURS[dayOfWeek]) return { slots: [], trips: [], absences: [] };

      const currentDb = _getActiveDb();
      const hours = SCHOOL_HOURS[dayOfWeek];
      const absToday = Engine.getAbsences(date, yearId).filter(a => a.status === 'approved');
      const allSubsRows = currentDb.substitutions.filter(s => s.date === date && s.school_year_id == yearId);
      const activeSchedType = Engine.determineScheduleType(date, yearId);

      const slots = [];
      absToday.forEach(abs => {
        hours.forEach(h => {
          if (abs.hours && Array.isArray(abs.hours) && abs.hours.length > 0) {
            const matches = abs.hours.some(x => Number(x) === Number(h) || Number(x) === Number(h) - 7);
            if (!matches) return;
          }
          const slot = currentDb.schedule.find(s => 
            s.teacher_id == abs.teacher_id && 
            s.day == dayOfWeek && 
            s.hour == h && 
            s.slot_type === 'normal' &&
            ((s.schedule_type || 'definitivo') === activeSchedType)
          );
          if (slot) {
            const sub = allSubsRows.find(s => s.hour == h && s.absent_teacher_id == abs.teacher_id);
            slots.push({
              hour: h,
              class_id: slot.class_id,
              className: currentDb.classes.find(c => c.id == slot.class_id)?.name || '?',
              absent_teacher_id: abs.teacher_id,
              absentTeacherName: abs.teacher_name,
              schedule_type: activeSchedType,
              substitute_teacher_id: sub ? sub.substitute_teacher_id : null,
              substituteTeacherName: sub ? (currentDb.teachers.find(t=>t.id == sub.substitute_teacher_id)?.name || '?') : '',
              sub_role: sub ? sub.sub_role : ''
            });
          }
        });
      });

      return { slots, absences: absToday, schedule_type: activeSchedType };
    },

    // ── ASSEGNAZIONI LUNGO TERMINE ──
    getLongTermAssignments: () => _getActiveDb().long_term_assignments || [],
    addLongTermAssignment: async (item) => {
      const id = String(Date.now() + Math.random());
      const newItem = { ...item, id, created_at: new Date().toISOString() };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.long_term_assignments = sDb.long_term_assignments || [];
        sDb.long_term_assignments.push(newItem);
        _saveSandbox(sDb);
        return newItem;
      }
      await db.collection('long_term_assignments').doc(id).set(newItem);
      const curDb = _getActiveDb();
      curDb.long_term_assignments = curDb.long_term_assignments || [];
      curDb.long_term_assignments.push(newItem);
      return newItem;
    },
    deleteLongTermAssignment: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.long_term_assignments = (sDb.long_term_assignments || []).filter(x => x.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('long_term_assignments').doc(String(id)).delete();
      const curDb = _getActiveDb();
      curDb.long_term_assignments = (curDb.long_term_assignments || []).filter(x => x.id != id);
    },

    // ── EVENTI SCOLASTICI ──
    getEvents: (yearId) => {
      const currentDb = _getActiveDb();
      const yid = Number(yearId);
      return currentDb.school_events.filter(e => !yid || Number(e.school_year_id) === yid)
        .sort((a,b) => new Date(a.date) - new Date(b.date));
    },
    addEvent: async (event) => {
      const id = String(Date.now() + Math.random());
      const newEvent = { ...event, id, created_at: new Date().toISOString() };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.school_events.push(newEvent);
        _saveSandbox(sDb);
        return newEvent;
      }
      await db.collection('school_events').doc(id).set(newEvent);
      return newEvent;
    },
    deleteEvent: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.school_events = sDb.school_events.filter(x => x.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('school_events').doc(String(id)).delete();
    },
    updateEvent: async (id, event) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const idx = sDb.school_events.findIndex(x => x.id == id);
        if (idx !== -1) { sDb.school_events[idx] = { ...sDb.school_events[idx], ...event }; _saveSandbox(sDb); }
        return;
      }
      await db.collection('school_events').doc(String(id)).update(event);
    },

    // ── USCITE DIDATTICHE ──
    getTrips: (date, yearId) => {
      const currentDb = _getActiveDb();
      const yid = Number(yearId);
      return currentDb.trips.filter(t => (!date || t.date === date) && (!yid || Number(t.school_year_id) === yid));
    },
    addTrip: async (trip) => {
      const id = String(Date.now() + Math.random());
      const newTrip = { ...trip, id, created_at: new Date().toISOString() };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.trips.push(newTrip);
        _saveSandbox(sDb);
        return newTrip;
      }
      await db.collection('trips').doc(id).set(newTrip);
      return newTrip;
    },
    deleteTrip: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.trips = sDb.trips.filter(x => x.id != id);
        _saveSandbox(sDb);
        return;
      }
      await db.collection('trips').doc(String(id)).delete();
    },

    // ── NOTIFICHE ──
    getNotifications: (teacherId) => {
      const currentDb = _getActiveDb();
      const tid = teacherId ? Number(teacherId) : null;
      return (currentDb.notifications || []).filter(n => !tid || Number(n.teacher_id) === tid)
        .sort((a,b) => (b.created_at || '').localeCompare(a.created_at || ''));
    },
    markNotificationRead: async (id) => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const n = (sDb.notifications || []).find(x => x.id == id);
        if (n) { n.read = true; _saveSandbox(sDb); }
        return;
      }
      await db.collection('notifications').doc(String(id)).update({ read: true });
    },
    sendEmail: async (to, subject, body) => {
      if (isSandboxActive() || !window.GAS_EMAIL_WEBHOOK_URL) return;
      try {
        await fetch(window.GAS_EMAIL_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify([{ teacher_email: to, teacher_name: to, date: '', hour: '', class_name: '', absent_teacher: '', sub_role: subject }])
        });
      } catch (e) {
        console.warn('[Engine.sendEmail]', e);
      }
    },
    sendBulkNotifications: async (data) => {
      const items = data.items || [];
      if (!items.length) return 0;

      const isSandbox = isSandboxActive();
      const sDb = _getActiveDb();
      const nowIso = new Date().toISOString();

      // 1. Prepara payload per Google Apps Script Webhook
      const emailPayload = items.map(it => ({
        teacher_email: it.teacher_email,
        teacher_name: it.teacher_name,
        date: it.date,
        hour: it.hour,
        class_name: it.class_name,
        absent_teacher: it.absent_teacher,
        operator: data.operator || 'Segreteria / Admin',
        sub_role: it.sub_role || 'Sostituzione',
        type: it.type || 'assignment'
      }));

      // 2. Invio email reale via Google Apps Script (solo se non in simulazione)
      if (!isSandbox && window.GAS_EMAIL_WEBHOOK_URL) {
        try {
          await fetch(window.GAS_EMAIL_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(emailPayload)
          });
        } catch (err) {
          console.warn('[Engine] Errore invio webhook Google Apps Script:', err);
        }
      }

      // 3. Creazione notifiche in-app e marcatura 'notified: true'
      if (isSandbox) {
        items.forEach(it => {
          if (it.sub_id) {
            const sub = (sDb.substitutions || []).find(s => s.id == it.sub_id);
            if (sub) {
              sub.notified = (it.type !== 'cancellation');
              sub.notified_at = nowIso;
            }
          }
          if (it.teacher_id) {
            const notifTitle = it.type === 'cancellation' ? 'Sostituzione Annullata' : 'Nuova Sostituzione Assegnata';
            const notifMsg = it.type === 'cancellation'
              ? `La sostituzione del ${it.date} alla ${it.hour}ª ora in classe ${it.class_name} è stata annullata.`
              : `Ti è stata assegnata una sostituzione alla ${it.hour}ª ora in classe ${it.class_name} per il giorno ${it.date}.`;
            sDb.notifications = sDb.notifications || [];
            sDb.notifications.push({
              id: String(Date.now() + Math.random()),
              teacher_id: Number(it.teacher_id),
              title: notifTitle,
              message: notifMsg,
              date: it.date,
              read: false,
              created_at: nowIso
            });
          }
        });
        _saveSandbox(sDb);
        return items.length;
      }

      // Firestore reale: batch commit atomico
      const batch = db.batch();
      for (const it of items) {
        if (it.sub_id) {
          const subRef = db.collection('substitutions').doc(String(it.sub_id));
          batch.update(subRef, {
            notified: (it.type !== 'cancellation'),
            notified_at: nowIso
          });
        }
        if (it.teacher_id) {
          const notifId = String(Date.now() + Math.random());
          const notifRef = db.collection('notifications').doc(notifId);
          const notifTitle = it.type === 'cancellation' ? 'Sostituzione Annullata' : 'Nuova Sostituzione Assegnata';
          const notifMsg = it.type === 'cancellation'
            ? `La sostituzione del ${it.date} alla ${it.hour}ª ora in classe ${it.class_name} è stata annullata.`
            : `Ti è stata assegnata una sostituzione alla ${it.hour}ª ora in classe ${it.class_name} per il giorno ${it.date}.`;
          batch.set(notifRef, {
            teacher_id: Number(it.teacher_id),
            title: notifTitle,
            message: notifMsg,
            date: it.date,
            read: false,
            created_at: nowIso
          });
        }
      }
      await batch.commit();

      return items.length;
    },

    // ── CAMBIO PASSWORD ──
    changePassword: async (currentPw, newPw) => {
      const currentUser = APP.getState().user;
      if (!currentUser) throw new Error('Non autenticato');
      const currentDb = _getActiveDb();
      const userDoc = currentDb.users.find(u => u.id === currentUser.id || u.username === currentUser.username);
      if (!userDoc) throw new Error('Utente non trovato');
      if (userDoc.password_hash && userDoc.password_hash !== currentPw && userDoc.password !== currentPw) {
        throw new Error('Password attuale non corretta');
      }
      if (isSandboxActive()) {
        userDoc.password_hash = newPw;
        userDoc.password = newPw;
        _saveSandbox(currentDb);
        return { ok: true };
      }
      await db.collection('users').doc(String(userDoc.id)).update({
        password_hash: newPw,
        password: newPw
      });
      return { ok: true };
    },

    // ── SPAZI SCOLASTICI & PRENOTAZIONI ──
    getDefaultSpaces: () => DEFAULT_SPACES.map(s => ({ ...s })),
    getBachecaEmail: () => BACHECA_EMAIL,

    getSpaces: (includeInactive = false) => {
      const currentDb = _getActiveDb();
      const raw = (currentDb.spaces && currentDb.spaces.length > 0)
        ? currentDb.spaces
        : DEFAULT_SPACES;
      return raw
        .filter(s => includeInactive || s.active !== false)
        .map(s => ({ ...s }))
        .sort((a, b) => (Number(a.sort_order || 999) - Number(b.sort_order || 999)) || String(a.name || '').localeCompare(String(b.name || '')));
    },

    ensureDefaultSpaces: async () => {
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        if (!sDb.spaces || sDb.spaces.length === 0) {
          sDb.spaces = DEFAULT_SPACES.map(s => ({ ...s }));
          _saveSandbox(sDb);
        }
        return sDb.spaces;
      }
      if (_db.spaces && _db.spaces.length > 0) return _db.spaces;
      const nowIso = new Date().toISOString();
      const batch = db.batch();
      DEFAULT_SPACES.forEach(s => {
        const ref = db.collection('spaces').doc(String(s.id));
        batch.set(ref, {
          name: s.name,
          category: s.category || 'Spazio',
          sort_order: Number(s.sort_order || 99),
          active: true,
          created_at: nowIso,
          updated_at: nowIso
        });
      });
      await batch.commit();
      return DEFAULT_SPACES.map(s => ({ ...s }));
    },

    addSpace: async (spaceData) => {
      const name = String(spaceData?.name || '').trim();
      if (!name) throw new Error('Il nome dello spazio è obbligatorio.');
      await api.ensureDefaultSpaces();
      const existing = api.getSpaces(true);
      const maxOrder = existing.reduce((m, s) => Math.max(m, Number(s.sort_order || 0)), 0);
      const nowIso = new Date().toISOString();
      const id = 'sp_' + Date.now();
      const newSpace = {
        id,
        name,
        category: String(spaceData?.category || 'Spazio').trim() || 'Spazio',
        sort_order: spaceData?.sort_order != null ? Number(spaceData.sort_order) : (maxOrder + 1),
        active: spaceData?.active !== false,
        created_at: nowIso,
        updated_at: nowIso
      };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.spaces = sDb.spaces || [];
        sDb.spaces.push(newSpace);
        _saveSandbox(sDb);
        return newSpace;
      }
      const { id: docId, ...payload } = newSpace;
      await db.collection('spaces').doc(docId).set(payload);
      return newSpace;
    },

    updateSpace: async (id, updates) => {
      if (!id) throw new Error('ID spazio mancante.');
      await api.ensureDefaultSpaces();
      const clean = { updated_at: new Date().toISOString() };
      if (updates?.name !== undefined) {
        const n = String(updates.name).trim();
        if (!n) throw new Error('Il nome dello spazio non può essere vuoto.');
        clean.name = n;
      }
      if (updates?.category !== undefined) clean.category = String(updates.category || 'Spazio').trim() || 'Spazio';
      if (updates?.sort_order !== undefined) clean.sort_order = Number(updates.sort_order) || 99;
      if (updates?.active !== undefined) clean.active = Boolean(updates.active);

      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const idx = (sDb.spaces || []).findIndex(s => String(s.id) === String(id));
        if (idx !== -1) {
          sDb.spaces[idx] = { ...sDb.spaces[idx], ...clean };
          _saveSandbox(sDb);
        }
        return { ok: true };
      }
      await db.collection('spaces').doc(String(id)).set(clean, { merge: true });
      return { ok: true };
    },

    deleteSpace: async (id) => {
      if (!id) throw new Error('ID spazio mancante.');
      await api.ensureDefaultSpaces();
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.spaces = (sDb.spaces || []).filter(s => String(s.id) !== String(id));
        _saveSandbox(sDb);
        return { ok: true };
      }
      await db.collection('spaces').doc(String(id)).delete();
      return { ok: true };
    },

    getSpaceBookings: (filters = {}) => {
      const currentDb = _getActiveDb();
      const list = currentDb.space_bookings || [];
      return list
        .filter(b => {
          if (filters.yearId && Number(b.school_year_id) !== Number(filters.yearId)) return false;
          if (filters.spaceId && String(b.space_id) !== String(filters.spaceId)) return false;
          if (filters.date && b.date !== filters.date) return false;
          if (filters.startDate && b.date < filters.startDate) return false;
          if (filters.endDate && b.date > filters.endDate) return false;
          if (filters.eventId && String(b.event_id || '') !== String(filters.eventId)) return false;
          return true;
        })
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (Number(a.hour || 0) - Number(b.hour || 0)));
    },

    addSpaceBookings: async (payload) => {
      const spaceId = String(payload?.space_id || '').trim();
      const dateStr = String(payload?.date || '').trim();
      const rawHours = Array.isArray(payload?.hours) ? payload.hours : (payload?.hour != null ? [payload.hour] : []);
      const hours = [...new Set(rawHours.map(h => Number(h)).filter(h => Number.isInteger(h) && h >= 8 && h <= 15))].sort((a, b) => a - b);

      if (!spaceId) throw new Error('Seleziona uno spazio.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw new Error('Data non valida.');
      if (!hours.length) throw new Error('Seleziona almeno una fascia oraria (8-16).');

      const bypassTwoWeeks = Boolean(payload?.bypass_two_week_limit);
      if (!bypassTwoWeeks) {
        const now = new Date();
        const toYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const todayStr = toYmd(now);
        const maxDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14);
        const maxStr = toYmd(maxDate);
        const dayNum = new Date(dateStr + 'T12:00:00').getDay();

        if (dayNum === 0 || dayNum === 6) {
          throw new Error('Le prenotazioni ordinarie sono consentite solo dal Lunedì al Venerdì.');
        }
        if (dateStr < todayStr) {
          throw new Error('Non è possibile prenotare uno spazio in una data passata.');
        }
        if (dateStr > maxStr) {
          throw new Error('Non è possibile prenotare uno spazio oltre 2 settimane (14 giorni) da oggi.');
        }
      }

      const spaces = api.getSpaces(true);
      const spaceObj = spaces.find(s => String(s.id) === spaceId);
      const spaceName = String(payload?.space_name || spaceObj?.name || spaceId).trim();
      const safeSpace = spaceId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const nowIso = new Date().toISOString();

      const buildRecord = (h) => ({
        id: `bk_${safeSpace}_${dateStr}_${h}`,
        space_id: spaceId,
        space_name: spaceName,
        date: dateStr,
        hour: h,
        school_year_id: payload?.school_year_id != null ? Number(payload.school_year_id) : null,
        class_id: payload?.class_id != null && payload.class_id !== '' ? Number(payload.class_id) : null,
        class_name: String(payload?.class_name || '').trim(),
        notes: String(payload?.notes || '').trim(),
        teacher_id: payload?.teacher_id != null && payload.teacher_id !== '' ? Number(payload.teacher_id) : null,
        teacher_name: String(payload?.teacher_name || 'Docente').trim(),
        created_by: String(payload?.created_by || '').trim(),
        event_id: payload?.event_id ? String(payload.event_id) : null,
        event_title: payload?.event_title ? String(payload.event_title).trim() : null,
        created_at: nowIso,
        updated_at: nowIso
      });

      const records = hours.map(buildRecord);

      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.space_bookings = sDb.space_bookings || [];
        for (const rec of records) {
          const conflict = sDb.space_bookings.find(b => String(b.space_id) === spaceId && b.date === dateStr && Number(b.hour) === rec.hour);
          if (conflict) {
            throw new Error(`Fascia ${rec.hour}-${rec.hour + 1} già occupata (${conflict.event_title || conflict.teacher_name || 'prenotata'}).`);
          }
        }
        records.forEach(r => sDb.space_bookings.push(r));
        _saveSandbox(sDb);
        return records;
      }

      // Transazione Firestore atomica anti-doppia prenotazione
      await db.runTransaction(async (tx) => {
        const refs = records.map(r => db.collection('space_bookings').doc(r.id));
        const snaps = await Promise.all(refs.map(ref => tx.get(ref)));
        for (let i = 0; i < snaps.length; i++) {
          if (snaps[i].exists) {
            const existing = snaps[i].data() || {};
            const h = records[i].hour;
            const owner = existing.event_title ? `Evento: ${existing.event_title}` : (existing.teacher_name || 'un collega');
            throw new Error(`Fascia ${h}-${h + 1} già occupata (${owner}).`);
          }
        }
        for (let i = 0; i < records.length; i++) {
          const { id: docId, ...docPayload } = records[i];
          tx.set(refs[i], docPayload);
        }
      });

      return records;
    },

    deleteSpaceBooking: async (id) => {
      if (!id) throw new Error('ID prenotazione mancante.');
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.space_bookings = (sDb.space_bookings || []).filter(b => String(b.id) !== String(id));
        _saveSandbox(sDb);
        return { ok: true };
      }
      await db.collection('space_bookings').doc(String(id)).delete();
      return { ok: true };
    },

    deleteSpaceBookingsByEvent: async (eventId) => {
      if (!eventId) return { ok: true, deleted: 0 };
      const eid = String(eventId);
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        const before = (sDb.space_bookings || []).length;
        sDb.space_bookings = (sDb.space_bookings || []).filter(b => String(b.event_id || '') !== eid);
        _saveSandbox(sDb);
        return { ok: true, deleted: before - sDb.space_bookings.length };
      }
      const snap = await db.collection('space_bookings').where('event_id', '==', eid).get();
      if (snap.empty) return { ok: true, deleted: 0 };
      const batch = db.batch();
      snap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
      return { ok: true, deleted: snap.size };
    },

    syncEventSpaceBookings: async (eventObj) => {
      if (!eventObj || !eventObj.id) throw new Error('Evento non valido.');
      const eid = String(eventObj.id);
      const spaceId = eventObj.space_id ? String(eventObj.space_id).trim() : '';
      const dateStr = String(eventObj.date || '').trim();
      const rawHours = Array.isArray(eventObj.hours) ? eventObj.hours : [];
      const hours = [...new Set(rawHours.map(h => Number(h)).filter(h => Number.isInteger(h) && h >= 8 && h <= 15))].sort((a, b) => a - b);

      // Se non c'è spazio o fasce orarie, rimuove eventuali vecchie prenotazioni collegate
      if (!spaceId || !hours.length) {
        return await api.deleteSpaceBookingsByEvent(eid);
      }

      const spaces = api.getSpaces(true);
      const spaceObj = spaces.find(s => String(s.id) === spaceId);
      const spaceName = String(eventObj.space_name || spaceObj?.name || spaceId).trim();
      const safeSpace = spaceId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const nowIso = new Date().toISOString();

      const desiredRecords = hours.map(h => ({
        id: `bk_${safeSpace}_${dateStr}_${h}`,
        space_id: spaceId,
        space_name: spaceName,
        date: dateStr,
        hour: h,
        school_year_id: eventObj.school_year_id != null ? Number(eventObj.school_year_id) : null,
        class_id: null,
        class_name: String(eventObj.class_names || '').trim(),
        notes: String(eventObj.description || '').trim(),
        teacher_id: null,
        teacher_name: String(eventObj.created_by_name || 'Evento Scolastico').trim(),
        created_by: String(eventObj.created_by || '').trim(),
        event_id: eid,
        event_title: String(eventObj.title || 'Evento Scolastico').trim(),
        created_at: nowIso,
        updated_at: nowIso
      }));

      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.space_bookings = sDb.space_bookings || [];
        for (const rec of desiredRecords) {
          const conflict = sDb.space_bookings.find(b =>
            String(b.space_id) === spaceId &&
            b.date === dateStr &&
            Number(b.hour) === rec.hour &&
            String(b.event_id || '') !== eid
          );
          if (conflict) {
            throw new Error(`Impossibile collegare lo spazio: fascia ${rec.hour}-${rec.hour + 1} già occupata (${conflict.event_title || conflict.teacher_name || 'prenotata'}).`);
          }
        }
        sDb.space_bookings = sDb.space_bookings.filter(b => String(b.event_id || '') !== eid);
        desiredRecords.forEach(r => sDb.space_bookings.push(r));
        _saveSandbox(sDb);
        return desiredRecords;
      }

      // Legge prima le vecchie prenotazioni di questo evento, poi aggiorna in transazione atomica
      const oldSnap = await db.collection('space_bookings').where('event_id', '==', eid).get();
      const oldDocIds = oldSnap.docs.map(d => d.id);
      const desiredIdSet = new Set(desiredRecords.map(r => r.id));

      await db.runTransaction(async (tx) => {
        const desiredRefs = desiredRecords.map(r => db.collection('space_bookings').doc(r.id));
        const desiredSnaps = await Promise.all(desiredRefs.map(ref => tx.get(ref)));

        for (let i = 0; i < desiredSnaps.length; i++) {
          if (desiredSnaps[i].exists) {
            const existing = desiredSnaps[i].data() || {};
            if (String(existing.event_id || '') !== eid) {
              const h = desiredRecords[i].hour;
              const owner = existing.event_title ? `Evento: ${existing.event_title}` : (existing.teacher_name || 'un collega');
              throw new Error(`Impossibile collegare lo spazio: fascia ${h}-${h + 1} già occupata (${owner}).`);
            }
          }
        }

        // Elimina gli slot vecchi dell'evento che non sono più selezionati
        oldDocIds.forEach(oldId => {
          if (!desiredIdSet.has(oldId)) {
            tx.delete(db.collection('space_bookings').doc(oldId));
          }
        });

        // Scrive tutti gli slot desiderati
        for (let i = 0; i < desiredRecords.length; i++) {
          const { id: docId, ...docPayload } = desiredRecords[i];
          tx.set(desiredRefs[i], docPayload);
        }
      });

      return desiredRecords;
    },

    // ── CONFIGURAZIONE BACHECA PROIEZIONE ──
    getBoardConfig: () => {
      const currentDb = _getActiveDb();
      const mainDoc = (currentDb.board_config || []).find(c => String(c.id) === 'main');
      const DEFAULT_CANVA_URL = 'https://www.canva.com/design/DAG3X0SH7y0/hOPMM1oM3j-YWv9OQpoSNA/watch?embed&autoplay=1&loop=1';
      return {
        id: 'main',
        token: mainDoc?.token || '',
        show_events: mainDoc?.show_events !== false,
        title: mainDoc?.title || 'Registro Operativo Sostituzioni',
        mode: ['registry', 'canva', 'videos', 'both'].includes(mainDoc?.mode) ? mainDoc.mode : 'both',
        canva_url: mainDoc?.canva_url || DEFAULT_CANVA_URL,
        registry_seconds: Number(mainDoc?.registry_seconds) >= 5 ? Number(mainDoc.registry_seconds) : 10,
        canva_seconds: Number(mainDoc?.canva_seconds) >= 10 ? Number(mainDoc.canva_seconds) : 45,
        rotation_seconds: Number(mainDoc?.rotation_seconds) >= 10 ? Number(mainDoc.rotation_seconds) : 30,
        videos: Array.isArray(mainDoc?.videos) ? mainDoc.videos.map(v => ({ ...v })) : [],
        updated_at: mainDoc?.updated_at || null
      };
    },

    saveBoardConfig: async (updates) => {
      const current = api.getBoardConfig();
      const normalizeCanva = (raw) => {
        const s = String(raw || '').trim();
        if (!s) return 'https://www.canva.com/design/DAG3X0SH7y0/hOPMM1oM3j-YWv9OQpoSNA/watch?embed&autoplay=1&loop=1';
        const m = s.match(/src=["']([^"']+)["']/i);
        let url = m ? m[1] : s;
        if (url.includes('canva.com/design/') && !url.includes('embed')) {
          url += (url.includes('?') ? '&' : '?') + 'embed';
        }
        return url;
      };
      const nextMode = updates?.mode !== undefined && ['registry', 'canva', 'videos', 'both'].includes(updates.mode)
        ? updates.mode
        : current.mode;
      const nextRegSec = updates?.registry_seconds !== undefined
        ? Math.max(5, Math.min(180, Number(updates.registry_seconds) || 10))
        : current.registry_seconds;
      const nextCanvaSec = updates?.canva_seconds !== undefined
        ? Math.max(10, Math.min(300, Number(updates.canva_seconds) || 45))
        : current.canva_seconds;
      const nextRot = updates?.rotation_seconds !== undefined
        ? Math.max(10, Math.min(300, Number(updates.rotation_seconds) || 30))
        : current.rotation_seconds;
      const nextVideos = Array.isArray(updates?.videos)
        ? updates.videos.map(v => ({
            id: String(v.id || ('vid_' + Date.now())),
            title: String(v.title || 'Video').trim(),
            type: ['mp4', 'youtube', 'drive'].includes(v.type) ? v.type : 'mp4',
            url: String(v.url || '').trim(),
            storage_path: String(v.storage_path || ''),
            duration_seconds: Math.max(0, Math.min(1800, Number(v.duration_seconds) || 0)),
            active: v.active !== false,
            created_at: v.created_at || new Date().toISOString()
          }))
        : current.videos;
      const next = {
        token: updates?.token !== undefined ? String(updates.token) : current.token,
        show_events: updates?.show_events !== undefined ? Boolean(updates.show_events) : current.show_events,
        title: updates?.title !== undefined ? (String(updates.title).trim() || 'Registro Operativo Sostituzioni') : current.title,
        mode: nextMode,
        canva_url: updates?.canva_url !== undefined ? normalizeCanva(updates.canva_url) : current.canva_url,
        registry_seconds: nextRegSec,
        canva_seconds: nextCanvaSec,
        rotation_seconds: nextRot,
        videos: nextVideos,
        updated_at: new Date().toISOString()
      };
      if (isSandboxActive()) {
        const sDb = _getActiveDb();
        sDb.board_config = [{ id: 'main', ...next }];
        _saveSandbox(sDb);
        return { id: 'main', ...next };
      }
      await db.collection('board_config').doc('main').set(next, { merge: true });
      return { id: 'main', ...next };
    },

    uploadBoardVideo: async (file, title, durationSeconds = 0, onProgress = null) => {
      if (!file) throw new Error('Seleziona un file video da caricare.');
      const maxBytes = 100 * 1024 * 1024; // 100 MB
      if (file.size > maxBytes) {
        throw new Error('Il file supera i 100 MB. Comprimi il video o usa un link Google Drive/YouTube.');
      }
      const cleanTitle = String(title || file.name.replace(/\.[^/.]+$/, '') || 'Video Bacheca').trim();
      const id = 'vid_' + Date.now();
      const dur = Math.max(0, Math.min(600, Number(durationSeconds) || 0));

      if (isSandboxActive()) {
        if (typeof onProgress === 'function') onProgress(100);
        const blobUrl = URL.createObjectURL(file);
        const cur = api.getBoardConfig();
        const videos = [...(cur.videos || []), {
          id, title: cleanTitle, type: 'mp4', url: blobUrl, storage_path: '',
          duration_seconds: dur, active: true, created_at: new Date().toISOString()
        }];
        return await api.saveBoardConfig({ videos });
      }

      if (typeof firebase === 'undefined' || !firebase.storage) {
        throw new Error('SDK Firebase Storage non disponibile. Ricarica la pagina.');
      }

      const safeFileName = String(file.name || 'video.mp4').replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `board_videos/${Date.now()}_${safeFileName}`;
      const storageRef = firebase.storage().ref(storagePath);

      const downloadUrl = await new Promise((resolve, reject) => {
        const task = storageRef.put(file, { contentType: file.type || 'video/mp4' });
        task.on('state_changed',
          (snap) => {
            if (typeof onProgress === 'function' && snap.totalBytes > 0) {
              onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
            }
          },
          (err) => reject(new Error(
            err?.code === 'storage/unauthorized'
              ? 'Permessi Firebase Storage mancanti: verifica le Storage Rules nella Firebase Console (oppure usa un link Drive/YouTube).'
              : (err?.message || 'Errore upload video su Firebase Storage.')
          )),
          async () => {
            try {
              const url = await task.snapshot.ref.getDownloadURL();
              resolve(url);
            } catch (e) {
              reject(e);
            }
          }
        );
      });

      const cur = api.getBoardConfig();
      const videos = [...(cur.videos || []), {
        id, title: cleanTitle, type: 'mp4', url: downloadUrl, storage_path: storagePath,
        duration_seconds: dur, active: true, created_at: new Date().toISOString()
      }];
      return await api.saveBoardConfig({ videos });
    },

    addBoardVideoLink: async ({ title, url, duration_seconds = 30 }) => {
      const raw = String(url || '').trim();
      if (!raw) throw new Error('Inserisci un link video valido.');
      let type = 'mp4';
      let finalUrl = raw;

      // Riconoscimento automatico YouTube
      const ytMatch = raw.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
      if (ytMatch) {
        const ytId = ytMatch[1];
        type = 'youtube';
        finalUrl = `https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1&loop=1&playlist=${ytId}&controls=0&rel=0&enablejsapi=1`;
      } else {
        // Riconoscimento automatico Google Drive
        const gdMatch = raw.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/);
        if (gdMatch) {
          type = 'drive';
          finalUrl = `https://drive.google.com/file/d/${gdMatch[1]}/preview`;
        }
      }

      const cur = api.getBoardConfig();
      const cleanTitle = String(title || (type === 'youtube' ? 'Video YouTube' : (type === 'drive' ? 'Video Google Drive' : 'Video Bacheca'))).trim();
      const dur = type === 'mp4'
        ? Math.max(0, Math.min(1800, Number(duration_seconds) || 0))
        : Math.max(5, Math.min(1800, Number(duration_seconds) || 45));

      const videos = [...(cur.videos || []), {
        id: 'vid_' + Date.now(),
        title: cleanTitle,
        type,
        url: finalUrl,
        storage_path: '',
        duration_seconds: dur,
        active: true,
        created_at: new Date().toISOString()
      }];
      return await api.saveBoardConfig({ videos });
    },

    updateBoardVideo: async (videoId, updates) => {
      const cur = api.getBoardConfig();
      const videos = (cur.videos || []).map(v => {
        if (String(v.id) !== String(videoId)) return v;
        return {
          ...v,
          title: updates?.title !== undefined ? (String(updates.title).trim() || v.title) : v.title,
          duration_seconds: updates?.duration_seconds !== undefined ? Math.max(0, Math.min(1800, Number(updates.duration_seconds) || 0)) : v.duration_seconds,
          active: updates?.active !== undefined ? Boolean(updates.active) : v.active
        };
      });
      return await api.saveBoardConfig({ videos });
    },

    removeBoardVideo: async (videoId) => {
      const cur = api.getBoardConfig();
      const target = (cur.videos || []).find(v => String(v.id) === String(videoId));
      if (target?.storage_path && !isSandboxActive() && typeof firebase !== 'undefined' && firebase.storage) {
        try {
          await firebase.storage().ref(target.storage_path).delete();
        } catch (e) {
          console.warn('[Engine.removeBoardVideo] Storage delete skipped:', e);
        }
      }
      const videos = (cur.videos || []).filter(v => String(v.id) !== String(videoId));
      const nextMode = (cur.mode === 'videos' && !videos.some(v => v.active !== false)) ? 'both' : cur.mode;
      return await api.saveBoardConfig({ videos, mode: nextMode });
    },

    regenerateBoardToken: async () => {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
      const bytes = new Uint8Array(24);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      let token = '';
      for (let i = 0; i < bytes.length; i++) token += chars[bytes[i] % chars.length];
      return await api.saveBoardConfig({ token });
    }
  };

  return api;
})();
