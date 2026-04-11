const User = require('../models/User');
const jwt = require('jsonwebtoken');

function normalizeIdentityCardInput(value) {
  let s = String(value || '')
    .trim()
    .replace(/[（﹙]/g, '(')
    .replace(/[）﹚]/g, ')');
  if (s.length > 0 && /^[a-z]/.test(s)) {
    s = s[0].toUpperCase() + s.slice(1);
  }
  s = s.replace(/\(([A-Za-z0-9])\)$/, (_, inner) => `(${inner.toUpperCase()})`);
  return s;
}

/** Fixed: 7 chars (1 letter + 6 digits) + (1 alphanumeric), e.g. A684321(4) — total 10 chars. */
function validateIdentityCardFormat(value) {
  const s = normalizeIdentityCardInput(value);
  if (!s) {
    return false;
  }
  return /^[A-Za-z]\d{6}\([A-Za-z0-9]\)$/.test(s);
}

const toReadableError = (error) => {
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  if (message) {
    return message;
  }
  if (error?.code === 'ECONNREFUSED') {
    return 'Database connection failed. Please start PostgreSQL and verify DB settings.';
  }
  return 'Registration/Login failed due to a server issue.';
};

const generateToken = (userId, role) => {
  return jwt.sign(
    { userId, role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN }
  );
};

const register = async (req, res) => {
  try {
    const { last_name, first_name, username, password, email, phone } = req.body;
    if (!last_name || !first_name || !username || !password || !email || phone == null || phone === '') {
      return res.status(400).json({
        error: 'last_name, first_name, username, phone, email and password are required'
      });
    }

    const usernameTrim = String(username).trim().slice(0, 50);
    if (!usernameTrim) {
      return res.status(400).json({ error: 'username cannot be empty' });
    }

    const phoneDigits = String(phone).replace(/\D/g, '');
    if (!/^\d{8}$/.test(phoneDigits)) {
      return res.status(400).json({ error: 'phone must be exactly 8 digits' });
    }

    const emailNorm = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    const existingUser = await User.findByEmail(emailNorm);
    if (existingUser) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const usernameTaken = await User.findByUsername(usernameTrim);
    if (usernameTaken) {
      return res.status(400).json({ error: 'Username already taken' });
    }

    const phoneTaken = await User.findByPhone(phoneDigits);
    if (phoneTaken) {
      return res.status(400).json({ error: 'Phone number already registered' });
    }

    const idRaw = typeof req.body.id_card_number === 'string' ? req.body.id_card_number.trim() : '';
    const id_card_number = normalizeIdentityCardInput(idRaw);
    if (!id_card_number) {
      return res.status(400).json({ error: 'id_card_number is required' });
    }
    if (!validateIdentityCardFormat(id_card_number)) {
      return res.status(400).json({
        error:
          'Invalid id_card_number format. Expected: 7 characters (1 letter + 6 digits) and 1 character in parentheses, e.g. A684321(4)'
      });
    }

    const idTaken = await User.findByIdCardNumber(id_card_number);
    if (idTaken) {
      return res.status(400).json({ error: 'National ID already registered' });
    }

    const user = await User.create({
      username: usernameTrim,
      last_name: String(last_name).trim(),
      first_name: String(first_name).trim(),
      phone: phoneDigits,
      email: emailNorm,
      password,
      id_card_number,
      role: 0
    });
    const token = generateToken(user.user_id, user.role);

    res.status(201).json({ user, token });
  } catch (error) {
    if (error && error.code === '23505') {
      const c = String(error.constraint || '');
      if (c === 'uk_users_email' || c.includes('email')) {
        return res.status(400).json({ error: 'Email already registered' });
      }
      if (c === 'uk_users_id_card_number' || c.includes('id_card')) {
        return res.status(400).json({ error: 'National ID already registered' });
      }
      if (c.includes('phone')) {
        return res.status(400).json({ error: 'Phone number already registered' });
      }
      if (c.includes('username')) {
        return res.status(400).json({ error: 'Username already taken' });
      }
    }
    console.error('Register failed:', error);
    res.status(500).json({ error: toReadableError(error) });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }

    const emailNorm = String(email).trim().toLowerCase();
    const user = await User.findByEmail(emailNorm);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (user.status !== 1) {
      return res.status(401).json({ error: 'Account is deactivated' });
    }

    const isValidPassword = await User.comparePassword(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    await User.updateLastLogin(user.user_id);
    const token = generateToken(user.user_id, user.role);

    const { password_hash, ...userWithoutPassword } = user;
    res.json({ user: userWithoutPassword, token });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: toReadableError(error) });
  }
};

const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

const patchMe = async (req, res) => {
  try {
    const b = req.body || {};
    const username = typeof b.username === 'string' ? b.username.trim() : '';
    const last_name = typeof b.last_name === 'string' ? b.last_name.trim() : '';
    const first_name = typeof b.first_name === 'string' ? b.first_name.trim() : '';
    const phone = String(typeof b.phone === 'string' ? b.phone : '').replace(/\D/g, '');
    const email = typeof b.email === 'string' ? b.email.trim() : '';
    const residential_address =
      typeof b.residential_address === 'string' ? b.residential_address.trim() : '';

    if (!username || !last_name || !first_name || !phone || !email || !residential_address) {
      return res.status(400).json({
        error: 'username, last_name, first_name, phone, email and residential_address are required'
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    if (!/^\d{8}$/.test(phone)) {
      return res.status(400).json({
        error: 'phone must be exactly 8 digits'
      });
    }

    const mobile_phone = phone;

    const existing = await User.findById(req.userId);
    const id_card_number = normalizeIdentityCardInput(String(existing?.id_card_number || '').trim());
    if (!id_card_number) {
      return res.status(400).json({
        error: 'National ID is not set on this account. Please contact staff.'
      });
    }
    if (!validateIdentityCardFormat(id_card_number)) {
      return res.status(400).json({
        error:
          'Invalid id_card_number format. Expected: 7 characters (1 letter + 6 digits) and 1 character in parentheses, e.g. A684321(4)'
      });
    }

    const user = await User.updateProfile(req.userId, {
      username,
      last_name,
      first_name,
      phone,
      email,
      mobile_phone,
      residential_address,
      id_card_number
    });
    res.json(user);
  } catch (error) {
    if (error.message === 'Phone number already in use') {
      return res.status(400).json({ error: error.message });
    }
    if (error.message === 'Email already in use') {
      return res.status(400).json({ error: error.message });
    }
    console.error('Profile update failed:', error);
    res.status(500).json({ error: toReadableError(error) });
  }
};

/** Admin-only: create a user with role 0 (member), 1 (staff), or 2 (admin). Does not issue a session token. */
const createUserAsAdmin = async (req, res) => {
  try {
    const { last_name, first_name, username, password, email, phone } = req.body;
    if (!last_name || !first_name || !username || !password || !email || phone == null || phone === '') {
      return res.status(400).json({
        error: 'last_name, first_name, username, phone, email and password are required'
      });
    }

    const usernameTrim = String(username).trim().slice(0, 50);
    if (!usernameTrim) {
      return res.status(400).json({ error: 'username cannot be empty' });
    }

    const phoneDigits = String(phone).replace(/\D/g, '');
    if (!/^\d{8}$/.test(phoneDigits)) {
      return res.status(400).json({ error: 'phone must be exactly 8 digits' });
    }

    const emailNorm = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    let role = req.body.role;
    if (role === undefined || role === null || role === '') {
      role = 2;
    }
    role = Number(role);
    if (![0, 1, 2].includes(role)) {
      return res.status(400).json({ error: 'role must be 0, 1, or 2' });
    }

    const existingUser = await User.findByEmail(emailNorm);
    if (existingUser) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const usernameTaken = await User.findByUsername(usernameTrim);
    if (usernameTaken) {
      return res.status(400).json({ error: 'Username already taken' });
    }

    const phoneTaken = await User.findByPhone(phoneDigits);
    if (phoneTaken) {
      return res.status(400).json({ error: 'Phone number already registered' });
    }

    const idRaw = typeof req.body.id_card_number === 'string' ? req.body.id_card_number.trim() : '';
    const id_card_number = normalizeIdentityCardInput(idRaw);
    if (!id_card_number) {
      return res.status(400).json({ error: 'id_card_number is required' });
    }
    if (!validateIdentityCardFormat(id_card_number)) {
      return res.status(400).json({
        error:
          'Invalid id_card_number format. Expected: 7 characters (1 letter + 6 digits) and 1 character in parentheses, e.g. A684321(4)'
      });
    }

    const idTaken = await User.findByIdCardNumber(id_card_number);
    if (idTaken) {
      return res.status(400).json({ error: 'National ID already registered' });
    }

    const user = await User.create({
      username: usernameTrim,
      last_name: String(last_name).trim(),
      first_name: String(first_name).trim(),
      phone: phoneDigits,
      email: emailNorm,
      password,
      id_card_number,
      role
    });
    res.status(201).json({ user });
  } catch (error) {
    if (error && error.code === '23505') {
      const c = String(error.constraint || '');
      if (c === 'uk_users_email' || c.includes('email')) {
        return res.status(400).json({ error: 'Email already registered' });
      }
      if (c === 'uk_users_id_card_number' || c.includes('id_card')) {
        return res.status(400).json({ error: 'National ID already registered' });
      }
      if (c.includes('phone')) {
        return res.status(400).json({ error: 'Phone number already registered' });
      }
      if (c.includes('username')) {
        return res.status(400).json({ error: 'Username already taken' });
      }
    }
    console.error('Admin create user failed:', error);
    res.status(500).json({ error: toReadableError(error) });
  }
};

module.exports = { register, login, getMe, patchMe, createUserAsAdmin };
