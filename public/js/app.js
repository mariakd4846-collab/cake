let products = [];
let cart = JSON.parse(localStorage.getItem('lavanda_cart')) || [];

// 1. Загрузка карточек товаров с бэкенда
async function loadProducts() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;

  try {
    const res = await fetch('/api/products');
    products = await res.json();

    grid.innerHTML = products.map(item => `
      <article class="product-card">
        <img src="${item.image_url || '/images/placeholder-cake.jpg'}" alt="${item.name}" width="300" height="210">
        <div class="product-body">
          <h3 class="product-title">${item.name}</h3>
          <p class="product-desc">${item.description || 'Нежный авторский десерт ручной работы'}</p>
          <div class="product-bottom">
            <span class="product-price">${item.price} ₽</span>
            <button type="button" class="btn-primary" onclick="addToCart(${item.id})">В корзину</button>
          </div>
        </div>
      </article>
    `).join('');
  } catch (err) {
    grid.innerHTML = '<p>Не удалось загрузить каталог товаров.</p>';
  }
}

// 2. Управление корзиной
function addToCart(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;

  const existing = cart.find(c => c.id === productId);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ id: product.id, name: product.name, price: Number(product.price), qty: 1 });
  }
  saveAndRenderCart();
}

function changeQty(productId, delta) {
  const idx = cart.findIndex(c => c.id === productId);
  if (idx === -1) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveAndRenderCart();
}

function saveAndRenderCart() {
  localStorage.setItem('lavanda_cart', JSON.stringify(cart));
  const countEl = document.getElementById('cart-count');
  const itemsEl = document.getElementById('cart-items');
  const totalEl = document.getElementById('cart-total-price');

  const totalCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const totalPrice = cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  if (countEl) countEl.textContent = totalCount;
  if (totalEl) totalEl.textContent = `${totalPrice} ₽`;

  if (itemsEl) {
    itemsEl.innerHTML = cart.length
      ? cart.map(item => `
          <div class="cart-item">
            <div>
              <strong>${item.name}</strong>
              <div>${item.price} ₽ × ${item.qty}</div>
            </div>
            <div>
              <button type="button" class="btn-icon" onclick="changeQty(${item.id}, -1)">−</button>
              <button type="button" class="btn-icon" onclick="changeQty(${item.id}, 1)">+</button>
            </div>
          </div>
        `).join('')
      : '<p class="empty-msg">Корзина пока пуста</p>';
  }
}

// 3. Оформление заказа в БД
document.getElementById('checkout-btn')?.addEventListener('click', async () => {
  if (!cart.length) return alert('Добавьте хотя бы один десерт в корзину!');

  const user = JSON.parse(localStorage.getItem('lavanda_user'));
  const total = cart.reduce((sum, i) => sum + i.price * i.qty, 0);

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: user?.id || 1,
        total_price: total,
        items: cart
      })
    });

    if (res.ok) {
      alert('Заказ успешно оформлен! Посмотреть его можно в личном кабинете.');
      cart = [];
      saveAndRenderCart();
      toggleCart(false);
    } else {
      alert('Ошибка при оформлении заказа.');
    }
  } catch (e) {
    alert('Ошибка сети при отправке заказа.');
  }
});

// Открытие/закрытие шторки корзины
function toggleCart(open) {
  document.getElementById('cart-drawer')?.classList.toggle('open', open);
  document.getElementById('overlay')?.classList.toggle('show', open);
}

document.getElementById('open-cart-btn')?.addEventListener('click', () => toggleCart(true));
document.getElementById('close-cart-btn')?.addEventListener('click', () => toggleCart(false));
document.getElementById('overlay')?.addEventListener('click', () => toggleCart(false));

document.addEventListener('DOMContentLoaded', () => {
  loadProducts();
  saveAndRenderCart();
});