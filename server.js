require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
const authSecret = process.env.AUTH_SECRET || 'lavanda-cake-dev-secret';
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@lavandacake.local').toLowerCase();

if (!supabaseUrl || !supabaseKey) {
  console.error('Не заданы SUPABASE_URL или ключ в .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const uploadsDir = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

function createToken(email) {
  const payload = Buffer.from(JSON.stringify({ email, exp: Date.now() + 7 * 24 * 3600 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', authSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function getUserEmailFromReq(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', authSecret).update(payload).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.email || Date.now() > data.exp) return null;
    return data.email.toLowerCase();
  } catch {
    return null;
  }
}

function isAdminEmail(email) {
  return Boolean(email && email.toLowerCase() === adminEmail);
}

// Загрузка референс-картинки (Base64 -> public/uploads)
app.post('/api/upload-reference', (req, res) => {
  const { imageBase64, fileName } = req.body;
  if (!imageBase64 || !String(imageBase64).startsWith('data:image/')) {
    return res.status(400).json({ error: 'Передайте корректное изображение' });
  }

  try {
    const match = String(imageBase64).match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
    if (!match) return res.status(400).json({ error: 'Неверный формат изображения' });

    const extMap = { jpeg: 'jpg', jpg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };
    const ext = extMap[match[1].toLowerCase()] || 'png';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 6 * 1024 * 1024) {
      return res.status(400).json({ error: 'Файл слишком большой (максимум 6 МБ)' });
    }

    const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(uploadsDir, safeName), buffer);
    res.json({ url: `/uploads/${safeName}`, originalName: fileName || safeName });
  } catch (err) {
    console.error('Ошибка сохранения референса:', err);
    res.status(500).json({ error: 'Не удалось сохранить изображение' });
  }
});

// Конструктор кастомного бенто-торта: сохранение заявки в БД + возврат позиции для корзины
app.post('/api/custom-bento', async (req, res) => {
  const {
    weight_grams,
    sponge,
    filling,
    cream_color,
    inscription,
    decor_options,
    reference_url,
    comment,
    calculated_price
  } = req.body;

  const userEmail = getUserEmailFromReq(req);
  const weightNum = Math.max(300, Math.min(3000, Number(weight_grams) || 400));
  const priceNum = Math.max(1500, Number(calculated_price) || 2290);

  if (!filling) {
    return res.status(400).json({ error: 'Выберите начинку для бенто-торта' });
  }

  try {
    const payload = {
      user_email: userEmail,
      weight_grams: weightNum,
      sponge: (sponge || 'Ванильный').trim(),
      filling: String(filling).trim(),
      cream_color: (cream_color || 'Лавандовый пастельный').trim(),
      inscription: (inscription || '').trim(),
      decor_options: Array.isArray(decor_options) ? decor_options : [],
      reference_url: (reference_url || '').trim(),
      comment: (comment || '').trim(),
      calculated_price: priceNum
    };

    const { data, error } = await supabase
      .from('custom_bento_orders')
      .insert([payload])
      .select('id')
      .single();

    if (error) throw error;

    res.status(201).json({
      customId: data.id,
      cartItem: {
        id: `custom-bento-${data.id}`,
        name: `Кастомный бенто-торт (${weightNum} г, ${payload.filling})`,
        price: priceNum,
        weight: `${weightNum} г`,
        image_url: payload.reference_url || 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&q=80&w=600',
        custom_details: payload
      }
    });
  } catch (err) {
    console.error('Ошибка конструктора бенто:', err);
    res.status(500).json({ error: 'Ошибка сохранения кастомного бенто в БД' });
  }
});

// Регистрация
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password, phone, default_address } = req.body;
  if (!email || !password || password.length < 4) {
    return res.status(400).json({ error: 'Укажите email и пароль (минимум 4 символа)' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({ error: 'Пользователь с таким email уже зарегистрирован' });
    }

    const { data, error } = await supabase
      .from('profiles')
      .insert([{
        name: (name || '').trim() || 'Любитель десертов',
        email: normalizedEmail,
        password_hash: hashPassword(password),
        phone: (phone || '').trim(),
        default_address: (default_address || '').trim()
      }])
      .select('id, name, email, phone, default_address, created_at')
      .single();

    if (error) throw error;

    const token = createToken(data.email);
    res.status(201).json({ token, user: { ...data, is_admin: isAdminEmail(data.email) } });
  } catch (err) {
    console.error('Ошибка регистрации:', err);
    res.status(500).json({ error: 'Ошибка сервера при регистрации' });
  }
});

// Вход
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Введите email и пароль' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const { data: user, error } = await supabase
      .from('profiles')
      .select('id, name, email, password_hash, phone, default_address, created_at')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (error || !user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Неверный email или пароль' });
    }

    const token = createToken(user.email);
    const { password_hash, ...safeUser } = user;
    res.json({ token, user: { ...safeUser, is_admin: isAdminEmail(safeUser.email) } });
  } catch (err) {
    console.error('Ошибка входа:', err);
    res.status(500).json({ error: 'Ошибка сервера при входе' });
  }
});

// Профиль
app.get('/api/profile', async (req, res) => {
  const email = getUserEmailFromReq(req);
  if (!email) return res.status(401).json({ error: 'Необходима авторизация' });

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, email, phone, default_address, created_at')
      .eq('email', email)
      .single();

    if (error) throw error;
    res.json({ ...data, is_admin: isAdminEmail(data.email) });
  } catch (err) {
    console.error('Ошибка загрузки профиля:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.put('/api/profile', async (req, res) => {
  const email = getUserEmailFromReq(req);
  if (!email) return res.status(401).json({ error: 'Необходима авторизация' });

  const { name, phone, default_address, current_password, new_password } = req.body;
  const cleanName = (name || '').trim();
  if (!cleanName) {
    return res.status(400).json({ error: 'Имя не может быть пустым' });
  }

  try {
    const updateFields = {
      name: cleanName,
      phone: (phone || '').trim(),
      default_address: (default_address || '').trim()
    };

    if (new_password) {
      if (String(new_password).length < 4) {
        return res.status(400).json({ error: 'Новый пароль должен содержать минимум 4 символа' });
      }
      if (!current_password) {
        return res.status(400).json({ error: 'Укажите текущий пароль' });
      }

      const { data: existingUser, error: findErr } = await supabase
        .from('profiles')
        .select('id, password_hash')
        .eq('email', email)
        .single();

      if (findErr || !existingUser || !verifyPassword(current_password, existingUser.password_hash)) {
        return res.status(401).json({ error: 'Текущий пароль указан неверно' });
      }

      updateFields.password_hash = hashPassword(new_password);
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(updateFields)
      .eq('email', email)
      .select('id, name, email, phone, default_address, created_at')
      .single();

    if (error) throw error;

    res.json({
      message: new_password ? 'Настройки и пароль сохранены' : 'Настройки сохранены',
      user: { ...data, is_admin: isAdminEmail(data.email) }
    });
  } catch (err) {
    console.error('Ошибка обновления профиля:', err);
    res.status(500).json({ error: 'Ошибка при сохранении настроек' });
  }
});

// Заказы пользователя
app.get('/api/orders/my', async (req, res) => {
  const email = getUserEmailFromReq(req);
  if (!email) return res.status(401).json({ error: 'Необходима авторизация' });

  try {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('user_email', email)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    console.error('Ошибка загрузки заказов:', err);
    res.status(500).json({ error: 'Ошибка загрузки истории заказов' });
  }
});

// Админ-эндпоинты
app.get('/api/admin/orders', async (req, res) => {
  const email = getUserEmailFromReq(req);
  if (!isAdminEmail(email)) return res.status(403).json({ error: 'Доступ только для администратора' });

  try {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    console.error('Ошибка загрузки заказов админом:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.patch('/api/admin/orders/:id/status', async (req, res) => {
  const email = getUserEmailFromReq(req);
  if (!isAdminEmail(email)) return res.status(403).json({ error: 'Доступ только для администратора' });

  const { status } = req.body;
  const allowed = ['Новый', 'Готовится', 'В пути', 'Доставлен', 'Отменён'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Недопустимый статус' });
  }

  try {
    const { data, error } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('Ошибка смены статуса:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.post('/api/admin/products', async (req, res) => {
  const email = getUserEmailFromReq(req);
  if (!isAdminEmail(email)) return res.status(403).json({ error: 'Доступ только для администратора' });

  const { name, category, price, description, weight, filling, calories, proteins, fats, carbs, allergens, image_url } = req.body;
  if (!name || !price) return res.status(400).json({ error: 'Укажите название и цену' });

  try {
    const { data, error } = await supabase
      .from('products')
      .insert([{
        name: name.trim(),
        category: (category || 'Десерты').trim(),
        price: Number(price),
        description: (description || '').trim(),
        weight: (weight || '400 г').trim(),
        filling: (filling || '').trim(),
        calories: calories ? Number(calories) : null,
        proteins: proteins ? Number(proteins) : null,
        fats: fats ? Number(fats) : null,
        carbs: carbs ? Number(carbs) : null,
        allergens: (allergens || '').trim(),
        image_url: (image_url || 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&q=80&w=600').trim()
      }])
      .select('*')
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('Ошибка добавления товара:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Каталог и карточка товара
app.get('/api/products', async (req, res) => {
  try {
    let query = supabase.from('products').select('*').order('id', { ascending: true });
    if (req.query.category && req.query.category !== 'all') {
      query = query.eq('category', req.query.category);
    }
    const { data, error } = await query;
    if (error) throw error;

    let rows = data || [];
    if (req.query.q) {
      const q = String(req.query.q).trim().toLowerCase();
      rows = rows.filter((p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.filling || '').toLowerCase().includes(q)
      );
    }
    res.json(rows);
  } catch (err) {
    console.error('Ошибка при получении товаров:', err);
    res.status(500).json({ error: 'Ошибка сервера при получении товаров' });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (error) return res.status(404).json({ error: 'Товар не найден' });
    res.json(data);
  } catch (err) {
    console.error('Ошибка при получении товара:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Оформление заказа
app.post('/api/orders', async (req, res) => {
  const { customer_name, phone, address, comment, total_price, items } = req.body;
  const userEmail = getUserEmailFromReq(req);

  try {
    const { data, error } = await supabase
      .from('orders')
      .insert([{
        customer_name,
        phone,
        address,
        comment: comment || '',
        total_price,
        items: Array.isArray(items) ? items : [],
        user_email: userEmail
      }])
      .select('id')
      .single();

    if (error) throw error;
    res.status(201).json({
      message: 'Заказ успешно оформлен',
      orderId: data.id
    });
  } catch (err) {
    console.error('Ошибка при оформлении заказа:', err);
    res.status(500).json({ error: 'Ошибка сервера при создании заказа' });
  }
});

// Подписка из футера
app.post('/api/subscribe', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Введите email' });
  try {
    const { error } = await supabase
      .from('subscriptions')
      .upsert([{ email: email.trim().toLowerCase() }], { onConflict: 'email' });

    if (error) throw error;
    res.json({ message: 'Спасибо за подписку! Вы в списке сладких рассылок Lavanda Cake.' });
  } catch (err) {
    console.error('Ошибка подписки:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.listen(port, () => {
  console.log(`Сервер запущен на http://localhost:${port}`);
});