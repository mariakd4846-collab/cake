const CART_KEY = 'lavanda_cart';
const TOKEN_KEY = 'lavanda_token';
const USER_KEY = 'lavanda_user';

function showToast(message) {
  let host = document.getElementById('lavanda-toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'lavanda-toast-host';
    host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:9999;display:flex;flex-direction:column;gap:10px;pointer-events:none;';
    document.body.appendChild(host);
  }
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.style.cssText = 'background:#2E1E23;color:#fff;padding:12px 18px;border-radius:14px;font-size:0.9rem;font-weight:600;box-shadow:0 14px 30px -10px rgba(46,30,35,0.45);border-left:4px solid #8774b3;opacity:0;transform:translateY(8px);transition:all 0.22s ease;';
  host.appendChild(toast);
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
  });
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 220);
  }, 2600);
}

function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartBadge();
}

function addToCart(product, silent = false) {
  const cart = getCart();
  const unitPrice = Number(product.price) || 0;
  const idx = cart.findIndex((item) => item.id === product.id && Number(item.price) === unitPrice);

  if (idx >= 0) {
    cart[idx].qty = (cart[idx].qty || 1) + 1;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: unitPrice,
      weight: product.weight || '',
      image_url: product.image_url || '',
      qty: 1
    });
  }
  saveCart(cart);
  if (!silent) showToast(`Добавлено в корзину: ${product.name}`);
}

function changeCartQty(index, delta) {
  const cart = getCart();
  if (!cart[index]) return;
  const nextQty = (cart[index].qty || 1) + delta;
  if (nextQty <= 0) {
    cart.splice(index, 1);
  } else {
    cart[index].qty = nextQty;
  }
  saveCart(cart);
  if (typeof renderCheckoutCart === 'function') renderCheckoutCart();
}

function removeFromCart(index) {
  const cart = getCart();
  if (!cart[index]) return;
  const removedName = cart[index].name;
  cart.splice(index, 1);
  saveCart(cart);
  showToast(`Удалено из корзины: ${removedName}`);
  if (typeof renderCheckoutCart === 'function') renderCheckoutCart();
}

function clearCart() {
  localStorage.removeItem(CART_KEY);
  updateCartBadge();
  if (typeof renderCheckoutCart === 'function') renderCheckoutCart();
}

function getCartSubtotal() {
  return getCart().reduce((sum, item) => sum + (Number(item.price) || 0) * (item.qty || 1), 0);
}

function updateCartBadge() {
  const count = getCart().reduce((sum, item) => sum + (item.qty || 1), 0);
  document.querySelectorAll('a[href="checkout.html"]').forEach((link) => {
    if (link.textContent.includes('Корзина')) {
      link.textContent = count > 0 ? `🛒 Корзина (${count})` : '🛒 Корзина';
    }
  });
}

function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY)) || null;
  } catch {
    return null;
  }
}

function setAuthSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

document.addEventListener('DOMContentLoaded', () => {
  updateCartBadge();
  const token = getAuthToken();
  const user = getStoredUser();
  if (token && user) {
    document.querySelectorAll('a[href="profile.html"]').forEach((link) => {
      if (link.textContent.includes('Кабинет') && user.name) {
        link.textContent = `👤 ${user.name}`;
      }
    });
  }
});