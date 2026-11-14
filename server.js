const express = require('express');
const path = require('path');
const db = require('./db');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Основные мидлвары для работы с JSON и статикой фронтенда
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Защита API заголовком (чтобы поисковики не индексировали служебные ответы)
app.use('/api', (req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

// === 1. КАТАЛОГ ТОВАРОВ (GET) ===
app.get('/api/products', async (req, res) => {
  try {
    const query = `
      SELECT p.product_id, p.title, p.description, p.base_price, p.image_url, c.category_name 
      FROM products p 
      LEFT JOIN categories c ON p.category_id = c.category_id
      WHERE p.is_active = TRUE
      ORDER BY p.product_id ASC
    `;
    const result = await db.query(query);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при получении товаров:', err);
    res.status(500).json({ error: 'Не удалось загрузить каталог из базы данных' });
  }
});

// === 2. ДОБАВЛЕНИЕ НОВОГО ТОВАРА (POST) ===
app.post('/api/products', async (req, res) => {
  const { title, description, base_price, category_id, image_url } = req.body;

  try {
    const query = `
      INSERT INTO products (title, description, base_price, category_id, image_url, is_active)
      VALUES ($1, $2, $3, $4, $5, TRUE)
      RETURNING *;
    `;
    const values = [
      title || 'Новый десерт', 
      description || 'Вкусный торт', 
      base_price || 1990, 
      category_id || 1, 
      image_url || 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&q=80&w=400'
    ];

    const result = await db.query(query, values);
    res.status(201).json({
      success: true,
      message: 'Товар успешно добавлен в базу данных!',
      product: result.rows[0]
    });
  } catch (err) {
    console.error('Ошибка при добавлении товара:', err);
    res.status(500).json({ error: 'Не удалось сохранить товар в базу' });
  }
});

// === 3. СПРАВОЧНИК НАЧИНОК (GET) ===
app.get('/api/fillings', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM fillings ORDER BY filling_id ASC');
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при загрузке начинок:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// === 4. ОФОРМЛЕНИЕ ЗАКАЗА (POST) ===
app.post('/api/orders', async (req, res) => {
  const { user_id, delivery_address, delivery_date, items } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Корзина пуста' });
  }

  try {
    let total_amount = 0;
    for (let item of items) {
      total_amount += Number(item.item_price) * Number(item.quantity);
    }

    const orderQuery = `
      INSERT INTO orders (user_id, total_amount, delivery_address, delivery_date, status) 
      VALUES ($1, $2, $3, $4, 'Created') 
      RETURNING order_id, created_at;
    `;
    const orderResult = await db.query(orderQuery, [user_id, total_amount, delivery_address, delivery_date]);
    const newOrderId = orderResult.rows[0].order_id;

    for (let item of items) {
      const itemQuery = `
        INSERT INTO order_items (order_id, product_id, filling_id, custom_text, quantity, item_price)
        VALUES ($1, $2, $3, $4, $5, $6)
      `;
      await db.query(itemQuery, [
        newOrderId,
        item.product_id,
        item.filling_id,
        item.custom_text || null,
        item.quantity,
        item.item_price
      ]);
    }

    res.status(201).json({ 
      success: true, 
      message: 'Заказ успешно оформлен!', 
      order_id: newOrderId,
      total_amount 
    });

  } catch (err) {
    console.error('Ошибка при создании заказа:', err);
    res.status(500).json({ error: 'Ошибка сервера при оформлении заказа' });
  }
});

// === 5. ОТЗЫВЫ (GET) ===
app.get('/api/reviews/:product_id', async (req, res) => {
  const { product_id } = req.params;
  try {
    const query = `
      SELECT r.*, u.full_name 
      FROM reviews r
      JOIN users u ON r.user_id = u.user_id
      WHERE r.product_id = $1
      ORDER BY r.created_at DESC
    `;
    const result = await db.query(query, [product_id]);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при загрузке отзывов:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Фоллбэк для фронтенд-маршрутов (SPA / многостраничник)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 Сервер запущен и работает на порту: ${PORT}`);
});