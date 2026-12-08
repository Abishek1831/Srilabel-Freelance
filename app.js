// ═══════════════════════════════════════
//  SriLabel — Master E-Commerce Script
//  v2.0 — Premium Women's Wear Edition
// ═══════════════════════════════════════

// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyCWL3I5JUSlQHo9Ldi-TYbiVt6OtA3DoVQ",
  authDomain: "srilabel-eea4d.firebaseapp.com",
  projectId: "srilabel-eea4d",
  storageBucket: "srilabel-eea4d.firebasestorage.app",
  messagingSenderId: "126318717688",
  appId: "1:126318717688:web:01b3adca9777230f37290d",
  measurementId: "G-TJX1BM0K53"
};

let firebaseInitialized = false;
let db = null;

function initFirebase() {
  if (firebaseInitialized && db) return true;
  try {
    if (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function') {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      db = firebase.firestore();
      firebaseInitialized = true;
      console.log('Firebase initialized successfully');
      return true;
    }
  } catch (err) {
    console.error('Firebase init error:', err);
  }
  return false;
}

function checkFirebaseReady() {
  return typeof firebase !== 'undefined' && typeof firebase.firestore === 'function';
}

async function loadFirebaseProducts() {
  // 1. Return in-memory cache instantly (same page)
  if (firebaseProductsCache && firebaseProductsCache.length > 0) {
    console.log('Products from memory cache:', firebaseProductsCache.length);
    return firebaseProductsCache;
  }
  // 2. Return sessionStorage cache (navigated back to page, same tab)
  const sessionCached = getSessionCache();
  if (sessionCached) {
    console.log('Products from session cache:', sessionCached.length);
    firebaseProductsCache = sessionCached;
    return sessionCached;
  }
  // 3. Fetch from Firebase
  if (!initFirebase()) return null;
  if (!db) return null;
  try {
    const snapshot = await db.collection('products').get();
    const products = [];
    snapshot.forEach(doc => {
      products.push({ id: doc.id, ...doc.data() });
    });
    console.log('Firebase products loaded:', products.length);
    firebaseProductsCache = products;
    setSessionCache(products); // persist for this tab session
    return products;
  } catch (err) {
    console.error('Error loading products:', err);
    return null;
  }
}

async function saveOrderToFirebase(order) {
  if (!initFirebase()) return false;
  if (!db) return false;
  try {
    await db.collection('orders').add({
      ...order,
      createdAt: new Date()
    });
    return true;
  } catch (err) {
    console.error('Error saving order:', err);
    return false;
  }
}

// ─── MARK SOLD OUT (per size, or whole product if no size) ───
// Each size only ever has ONE unit. Once ordered, that size is sold out
// until the admin restocks it from admin.html. Products with no sizes
// (e.g. sarees) become fully sold out after being ordered once.
async function markItemsSoldOut(cartItems) {
  if (!initFirebase() || !db) return;
  for (const item of cartItems) {
    try {
      const docRef = db.collection('products').doc(String(item.id));
      const doc = await docRef.get();
      if (!doc.exists) continue;
      const data = doc.data();

      if (item.size && Array.isArray(data.sizes) && data.sizes.length) {
        // Size-based product: add this size to soldOutSizes
        const soldOutSizes = Array.isArray(data.soldOutSizes) ? data.soldOutSizes.slice() : [];
        if (!soldOutSizes.includes(item.size)) soldOutSizes.push(item.size);
        await docRef.update({ soldOutSizes });
      } else {
        // No-size product (e.g. sarees): whole product goes sold out
        await docRef.update({ soldOut: true });
      }
    } catch (err) {
      console.error('Error marking sold out for item', item.id, err);
    }
  }
  // Invalidate caches so next page load reflects fresh stock state
  firebaseProductsCache = null;
  try { sessionStorage.removeItem(SESSION_PRODUCTS_KEY); sessionStorage.removeItem(SESSION_PRODUCTS_TS_KEY); } catch {}
}
window.markItemsSoldOut = markItemsSoldOut;

// IMPORTANT: Products are managed in Firebase Firestore
// Admin adds/edits products at: admin.html
// To add products: Go to admin.html > Add Product
var products = []; // Empty - all products come from Firebase

// ─── NAVIGATION ────────────────────────────
function goToProduct(productId) {
  console.log('=== goToProduct ===', 'productId:', productId);
  const targetUrl = 'product-detail.html?id=' + productId;
  sessionStorage.setItem('clickedProductId', productId);
  window.location.href = targetUrl;
}

// ─── CART ────────────────────────────────
const CART_KEY = 'SriLabel_cart_v2';
const WISHLIST_KEY = 'SriLabel_wishlist_v2';
const ORDERS_KEY = 'SriLabel_orders_v1';

function getCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; }
}
function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount();
  if (typeof updateCartDrawer === 'function') updateCartDrawer();
}

// Sync cart prices with latest Firebase product prices
async function syncCartPrices() {
  const cart = getCart();
  if (!cart.length) return;
  // Make sure products cache is loaded
  if (!firebaseProductsCache) {
    initFirebase();
    if (checkFirebaseReady()) {
      const fbProducts = await loadFirebaseProducts();
      if (fbProducts && fbProducts.length > 0) firebaseProductsCache = fbProducts;
    }
  }
  if (!firebaseProductsCache || !firebaseProductsCache.length) return;
  let changed = false;
  cart.forEach(item => {
    const latest = firebaseProductsCache.find(p => String(p.id) === String(item.id));
    if (latest) {
      const newPrice = parseInt(latest.price) || item.price;
      const newOriginal = parseInt(latest.originalPrice) || item.originalPrice;
      if (newPrice !== item.price || newOriginal !== item.originalPrice) {
        item.price = newPrice;
        item.originalPrice = newOriginal;
        changed = true;
      }
    }
  });
  if (changed) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartCount();
    if (typeof updateCartDrawer === 'function') updateCartDrawer();
    if (typeof renderCart === 'function' && window.location.pathname.includes('cart.html')) renderCart();
    console.log('Cart prices synced with Firebase');
  }
}
window.syncCartPrices = syncCartPrices;

async function addToCart(productId, quantity = 1, size = '', color = '') {
  const cart = getCart();
  const key = `${productId}-${size}-${color}`;
  const existing = cart.find(i => i.key === key);
  if (existing) {
    existing.quantity += quantity;
  } else {
    let p = null;
    const pid = parseInt(productId);
    
    // Try Firebase cache first
    if (window.firebaseProductsCache && window.firebaseProductsCache.length > 0) {
      p = window.firebaseProductsCache.find(prod => prod.id === pid || prod.id === productId || String(prod.id) === String(productId));
      console.log('addToCart - Found in Firebase cache:', p?.name);
    }
    // Try local products as fallback
    if (!p && products.length > 0) {
      p = products.find(prod => prod.id === pid || prod.id === productId || String(prod.id) === String(productId));
    }
    // Try fetching from Firebase directly if not in cache
    if (!p) {
      const fbProduct = await getProductById(productId);
      if (fbProduct) {
        p = fbProduct;
        console.log('addToCart - Fetched from Firebase:', p.name);
      }
    }
    // If still not found, show error
    if (!p) {
      console.log('addToCart - Product NOT found for id:', productId);
      showToast('Product not found!');
      return;
    }

    // Block sold-out items: specific size sold out, or whole product sold out (no-size items)
    const soldOutSizes = Array.isArray(p.soldOutSizes) ? p.soldOutSizes : [];
    if (size && soldOutSizes.includes(size)) {
      showToast('This size is sold out');
      return;
    }
    if (!size && p.soldOut) {
      showToast('This product is sold out');
      return;
    }
    
    // Store the price with the cart item (important!)
    const price = parseInt(p.price) || 0;
    const originalPrice = parseInt(p.originalPrice) || price;
    console.log('Adding to cart:', p.name, 'price:', price, 'originalPrice:', originalPrice);
    cart.push({ 
      ...p, 
      id: p.id,
      name: p.name,
      price: price,
      originalPrice: originalPrice,
      image: p.image,
      tag: p.tag,
      quantity, 
      size, 
      color, 
      key 
    });
  }
  saveCart(cart);
  showToast('Added to bag ✦');
  if (typeof openCartDrawer === 'function') openCartDrawer();
}

function removeFromCart(key) {
  saveCart(getCart().filter(i => i.key !== key));
}

function updateQuantity(key, qty) {
  const cart = getCart();
  const item = cart.find(i => i.key === key);
  if (item) { if (qty < 1) removeFromCart(key); else { item.quantity = qty; saveCart(cart); } }
}

function getCartTotal() { return getCart().reduce((s, i) => s + i.price * i.quantity, 0); }
function getCartOriginalTotal() { return getCart().reduce((s, i) => s + (i.originalPrice || i.price || 0) * i.quantity, 0); }
function getCartCount() { return getCart().reduce((s, i) => s + i.quantity, 0); }

// ─── SHIPPING ────────────────────────────
// Flat shipping fee added to every order, regardless of product/cart contents.
const SHIPPING_COST = 100;
function getShippingCost() { return getCart().length > 0 ? SHIPPING_COST : 0; }
function getCartGrandTotal() { return getCartTotal() + getShippingCost(); }

function updateCartCount() {
  document.querySelectorAll('.cart-count, #cartCount').forEach(el => { el.textContent = getCartCount(); });
  document.querySelectorAll('.cart-badge').forEach(el => {
    const c = getCartCount();
    el.textContent = c;
    el.style.display = c > 0 ? 'flex' : 'none';
  });
}

// ─── WISHLIST ────────────────────────────
function getWishlist() {
  try { return JSON.parse(localStorage.getItem(WISHLIST_KEY)) || []; } catch { return []; }
}
function toggleWishlist(productId) {
  let wl = getWishlist();
  if (wl.includes(productId)) { wl = wl.filter(id => id !== productId); showToast('Removed from wishlist'); }
  else { wl.push(productId); showToast('Saved to wishlist ♥'); }
  localStorage.setItem(WISHLIST_KEY, JSON.stringify(wl));
  document.querySelectorAll(`[data-wishlist="${productId}"]`).forEach(btn => btn.classList.toggle('active', wl.includes(productId)));
}
function isWishlisted(id) { return getWishlist().includes(id); }

// ─── ORDER MANAGEMENT ────────────────────
function getOrders() {
  try { return JSON.parse(localStorage.getItem(ORDERS_KEY)) || []; } catch { return []; }
}

function saveOrder(orderData) {
  const orders = getOrders();
  orders.unshift(orderData); // newest first
  localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
}

function generateOrderId() {
  return 'SRL-' + Math.floor(100000 + Math.random() * 900000);
}

function getOrderById(orderId) {
  return getOrders().find(o => o.orderId === orderId);
}

function compressToThumbnail(base64, maxW, maxH) {
  return new Promise((resolve) => {
    if (!base64 || !base64.startsWith('data:')) { resolve(base64 || ''); return; }
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width, h = img.height;
      const ratio = Math.min(maxW / w, maxH / h);
      w = Math.round(w * ratio); h = Math.round(h * ratio);
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.5));
    };
    img.onerror = () => resolve('');
    img.src = base64;
  });
}

async function placeOrder(formData) {
  const cart = getCart();
  if (!cart.length) return null;
  const orderId = generateOrderId();
  const now = new Date();
  const deliveryDate = new Date(now);
  deliveryDate.setDate(deliveryDate.getDate() + 5);
  const deliveryDateEnd = new Date(now);
  deliveryDateEnd.setDate(deliveryDateEnd.getDate() + 7);
  const opts = { day: 'numeric', month: 'long', year: 'numeric' };

  const order = {
    orderId,
    email: formData.email || '',
    phone: formData.phone || '',
    date: now.toLocaleDateString('en-IN', opts),
    time: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    items: await Promise.all(cart.map(async i => ({
      id: i.id, name: i.name, tag: i.tag,
      image: await compressToThumbnail(i.image, 80, 104),
      price: i.price, originalPrice: i.originalPrice,
      quantity: i.quantity, color: i.color, size: i.size
    }))),
    subtotal: getCartOriginalTotal(),
    discount: getCartOriginalTotal() - getCartTotal(),
    shipping: getShippingCost(),
    total: getCartGrandTotal(),
    payment: formData.payment,
    address: {
      name: formData.name,
      address: formData.address + (formData.address2 ? ', ' + formData.address2 : ''),
      city: formData.city,
      pincode: formData.pincode,
      state: formData.state
    },
    status: 'Confirmed',
    statusSteps: ['Order Placed', 'Processing', 'Shipped', 'Delivered'],
    currentStep: 0,
    expectedDelivery: deliveryDate.toLocaleDateString('en-IN', opts) + ' – ' + deliveryDateEnd.toLocaleDateString('en-IN', opts)
  };

  saveOrder(order);
  saveOrderToFirebase(order);
  markItemsSoldOut(cart); // 🔴 mark ordered size(s) as sold out in Firebase
  sendNtfyNotification(order); // 🔔 Admin notification
  localStorage.removeItem(CART_KEY);
  updateCartCount();

  // ─── Send confirmation email via EmailJS ───
  if (order.email) {
    try {
      if (typeof emailjs === 'undefined') throw new Error('EmailJS not loaded');

      emailjs.init({ publicKey: "Xy6Xl9gQVhWa2uSiy" });

      const fullAddress = `${order.address.address}, ${order.address.city}, ${order.address.state} - ${order.address.pincode}`;

      const productText = order.items.map(i =>
        `${i.name} | Qty: ${i.quantity} | ₹${(i.price * i.quantity).toLocaleString()}`
      ).join('\n');

      const emailParams = {
        to_email: order.email,
        name:     formData.name,
        email:    order.email,
        phone:    formData.phone || '',
        address:  fullAddress,
        order_id: orderId,
        date:     order.date,
        product:  productText,
        price:    order.total.toLocaleString(),
        payment:  formData.payment,
      };

      console.log('📧 Sending email to:', order.email);
      const result = await emailjs.send('service_80fxtzv', 'template_d229n7m', emailParams);
      console.log('✅ Email sent!', result.status, result.text);
    } catch (err) {
      console.error('❌ EmailJS error:', err.text || err.message || err);
    }
  }

  return order;
}


// ─── NTFY ORDER NOTIFICATION ─────────────
async function sendNtfyNotification(order) {
  const TOPIC = 'srilabel-orders-7429';

  // Build items list
  const itemLines = order.items.map(i =>
    `  • ${i.name}${i.size ? ' (' + i.size + ')' : ''}${i.color ? ' - ' + i.color : ''} x${i.quantity} = Rs.${(i.price * i.quantity).toLocaleString()}`
  ).join('\n');

  // Build full message
  const msg = [
    `👤 ${order.address?.name || 'Customer'}`,
    `📞 ${order.phone || 'N/A'}`,
    ``,
    `🛍️ Items:`,
    itemLines,
    ``,
    `💰 Subtotal : Rs.${order.subtotal?.toLocaleString() || order.total?.toLocaleString()}`,
    order.discount > 0 ? `🏷️ Discount : -Rs.${order.discount?.toLocaleString()}` : null,
    `🚚 Shipping : Rs.${(order.shipping ?? 100).toLocaleString()}`,
    `✅ Total    : Rs.${order.total?.toLocaleString()}`,
    `💳 Payment  : ${order.payment || 'N/A'}`,
    ``,
    `📍 ${order.address?.address || ''}${order.address?.city ? ', ' + order.address.city : ''}${order.address?.pincode ? ' - ' + order.address.pincode : ''}`,
    `🗺️ ${order.address?.state || ''}`,
    ``,
    `🆔 ${order.orderId}`,
    `🕐 ${order.date} ${order.time}`
  ].filter(l => l !== null).join('\n');

  try {
    const safeName = (order.address?.name || 'Customer').replace(/[^\x00-\x7F]/g, '');
    const title = 'New Order Rs.' + (order.total?.toLocaleString() || '0') + ' - ' + safeName;
    await fetch('https://ntfy.sh/' + TOPIC, {
      method: 'POST',
      headers: {
        'Title': title,
        'Priority': 'high',
        'Tags': 'shopping,bell'
      },
      body: msg
    });
    console.log('ntfy notification sent');
  } catch (err) {
    console.error('ntfy error:', err);
  }
}
window.sendNtfyNotification = sendNtfyNotification;

// ─── TOAST ───────────────────────────────
let _toastTimer;
function showToast(msg) {
  let t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

// ─── UTILITIES ────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ─── URL PARAMS ──────────────────────────
function getUrlParam(p) { return new URLSearchParams(window.location.search).get(p); }

// ─── PRODUCT CARD HTML ───────────────────
function isProductFullySoldOut(p) {
  if (Array.isArray(p.sizes) && p.sizes.length) {
    const soldOutSizes = Array.isArray(p.soldOutSizes) ? p.soldOutSizes : [];
    return p.sizes.every(s => soldOutSizes.includes(s));
  }
  return !!p.soldOut;
}

function productCardHTML(p, index = 0) {
  const discount = p.originalPrice ? Math.round((p.originalPrice - p.price) / p.originalPrice * 100) : 0;
  const wishlisted = isWishlisted(p.id);
  const productId = p.id;
  const fullySoldOut = isProductFullySoldOut(p);
  return `
<div class="product-card${fullySoldOut ? ' sold-out' : ''}" data-id="${productId}" data-tag="${p.tag || ''}" data-category="${p.category || ''}" data-price="${p.price}" onclick="goToProduct('${productId}')">
  <div class="product-thumb">
    <img src="${p.image}" alt="${p.name}" loading="lazy" decoding="async" ${fullySoldOut ? 'style="opacity:.55"' : ''} onerror="this.src='https://via.placeholder.com/400x520/F2E8D5/8B1A1A?text=SriLabel'">
    ${fullySoldOut ? `<span class="stock-badge" style="background:#5a5a5a">Sold Out</span>` : (p.badge ? `<span class="product-badge">${p.badge}</span>` : '')}
    ${!fullySoldOut && discount > 0 ? `<span class="discount-badge">−${discount}%</span>` : ''}
    <div class="product-overlay">
      ${fullySoldOut
        ? `<button class="quick-add-btn" disabled style="opacity:.5;cursor:not-allowed">Sold Out</button>`
        : `<button class="quick-add-btn" onclick="event.stopPropagation();addToCart('${productId}',1,'','${p.colorNames?.[0]||''}')">Quick Add</button>`}
      <button class="wl-btn ${wishlisted ? 'active' : ''}" data-wishlist="${productId}" onclick="event.stopPropagation();toggleWishlist('${productId}')">
        <svg viewBox="0 0 24 24" fill="${wishlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
      </button>
    </div>
  </div>
  <div class="product-foot">
    <p class="product-tag-label">${p.tag || ''}</p>
    <h3 class="product-name">${p.name}</h3>
    <div class="product-price-row">
      <span class="product-price">₹${p.price.toLocaleString()}</span>
      ${p.originalPrice ? `<span class="product-orig">₹${p.originalPrice.toLocaleString()}</span>` : ''}
      ${discount > 0 ? `<span class="product-save">${discount}% off</span>` : ''}
    </div>
    <div class="product-colors">
      ${(p.colors||[]).slice(0,3).map(c => `<span class="color-dot" style="background:${c}"></span>`).join('')}
    </div>
  </div>
</div>`;
}

let firebaseProductsCache = null;

// ─── SESSION CACHE HELPERS ───────────────
const SESSION_PRODUCTS_KEY = 'SriLabel_products_cache_v1';
const SESSION_PRODUCTS_TS_KEY = 'SriLabel_products_cache_ts_v1';
const SESSION_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getSessionCache() {
  try {
    const ts = parseInt(sessionStorage.getItem(SESSION_PRODUCTS_TS_KEY) || '0');
    if (Date.now() - ts > SESSION_CACHE_TTL) return null; // expired
    const raw = sessionStorage.getItem(SESSION_PRODUCTS_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return Array.isArray(data) && data.length > 0 ? data : null;
  } catch { return null; }
}

function setSessionCache(products) {
  try {
    sessionStorage.setItem(SESSION_PRODUCTS_KEY, JSON.stringify(products));
    sessionStorage.setItem(SESSION_PRODUCTS_TS_KEY, String(Date.now()));
  } catch { /* storage full — ignore */ }
}

// ─── LOAD PRODUCTS ────────────────────────
// Inject skeleton keyframes once
(function() {
  if (!document.getElementById('skeletonStyle')) {
    const s = document.createElement('style');
    s.id = 'skeletonStyle';
    s.textContent = '@keyframes skeletonShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}';
    document.head ? document.head.appendChild(s) : document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s));
  }
})();

function showSkeletonCards(el, count = 4) {
  el.innerHTML = Array(count).fill(0).map(() => `
    <div style="background:#f5ede2;border-radius:2px;overflow:hidden">
      <div style="aspect-ratio:3/4;background:linear-gradient(90deg,#e8ddd0 25%,#f5ede2 50%,#e8ddd0 75%);background-size:200% 100%;animation:skeletonShimmer 1.4s ease-in-out infinite"></div>
      <div style="padding:.75rem 0 .25rem">
        <div style="height:10px;width:55%;background:linear-gradient(90deg,#e8ddd0 25%,#f5ede2 50%,#e8ddd0 75%);background-size:200% 100%;animation:skeletonShimmer 1.4s ease-in-out infinite;margin-bottom:.5rem;border-radius:2px"></div>
        <div style="height:14px;width:80%;background:linear-gradient(90deg,#e8ddd0 25%,#f5ede2 50%,#e8ddd0 75%);background-size:200% 100%;animation:skeletonShimmer 1.4s ease-in-out infinite;margin-bottom:.5rem;border-radius:2px"></div>
        <div style="height:12px;width:38%;background:linear-gradient(90deg,#e8ddd0 25%,#f5ede2 50%,#e8ddd0 75%);background-size:200% 100%;animation:skeletonShimmer 1.4s ease-in-out infinite;border-radius:2px"></div>
      </div>
    </div>`).join('');
}

async function loadProducts(containerId, filter = 'all', category = 'all', retryCount = 0) {
  const el = document.getElementById(containerId);
  if (!el) return;
  
  console.log('loadProducts called:', containerId, 'firebase ready:', checkFirebaseReady());

  // Show skeleton loading cards while fetching
  if (!firebaseProductsCache) {
    showSkeletonCards(el, 4);
  }
  
  let productsToShow = [];
  
  // Load from Firebase only
  initFirebase();
  if (!firebaseProductsCache && checkFirebaseReady()) {
    const fbProducts = await loadFirebaseProducts();
    console.log('Loaded Firebase products:', fbProducts?.length || 0);
    if (fbProducts && fbProducts.length > 0) {
      firebaseProductsCache = fbProducts;
      productsToShow = fbProducts;
    }
  }
  
  // If still no products, use cache
  if (productsToShow.length === 0 && firebaseProductsCache && firebaseProductsCache.length > 0) {
    productsToShow = firebaseProductsCache;
  }
  
  // If still no products
  if (productsToShow.length === 0) {
    console.log('No products found in Firebase!');
    el.innerHTML = '<p style="text-align:center;padding:3rem;color:#8A7968">No products available. Go to admin.html to add products.</p>';
    return;
  }
  
  console.log('Displaying products:', productsToShow.length);
  
  if (category !== 'all') productsToShow = productsToShow.filter(p => p.category === category);
  if (filter !== 'all') {
    if (filter === 'new') productsToShow = productsToShow.filter(p => p.badge === 'New' || p.badge === 'Best Seller');
    else if (filter === 'sale') productsToShow = productsToShow.filter(p => p.originalPrice > p.price);
    else if (filter === 'premium') productsToShow = productsToShow.filter(p => p.price >= 5000);
    else productsToShow = productsToShow.filter(p => p.tag === filter || p.category === filter);
  }
  
  el.innerHTML = productsToShow.map((p, i) => productCardHTML(p, i)).join('');
  el.querySelectorAll('.product-card').forEach((card, i) => {
    card.style.opacity = '0';
    card.style.transform = 'translateY(24px)';
    card.style.transition = `opacity 0.5s ease ${i * 0.06}s, transform 0.5s ease ${i * 0.06}s`;
    setTimeout(() => { card.style.opacity = '1'; card.style.transform = 'translateY(0)'; }, 50);
  });
}

async function getProductById(id) {
  console.log('getProductById called with id:', id);
  const numId = parseInt(id);
  initFirebase();
  if (!firebaseProductsCache && checkFirebaseReady()) {
    const fbProducts = await loadFirebaseProducts();
    if (fbProducts && fbProducts.length > 0) {
      firebaseProductsCache = fbProducts;
    }
  }
   
  // Try Firebase products
  if (firebaseProductsCache) {
    console.log('Firebase IDs:', firebaseProductsCache.map(p => p.id));
    const fbProduct = firebaseProductsCache.find(p => p.id === numId || String(p.id) === String(id));
    if (fbProduct) {
      console.log('Found:', fbProduct.name);
      return fbProduct;
    }
  }
  
  console.log('Product NOT found for id:', id);
  return null;
}

// ─── CART DRAWER ─────────────────────────
function openCartDrawer() {
  const d = document.getElementById('cartDrawer');
  const o = document.getElementById('cartOverlay');
  if (d) { d.classList.add('open'); document.body.style.overflow = 'hidden'; }
  if (o) o.classList.add('open');
  updateCartDrawer();
}
function closeCartDrawer() {
  const d = document.getElementById('cartDrawer');
  const o = document.getElementById('cartOverlay');
  if (d) d.classList.remove('open');
  if (o) o.classList.remove('open');
  document.body.style.overflow = '';
}
function updateCartDrawer() {
  const body = document.getElementById('cartDrawerBody');
  const footer = document.getElementById('cartDrawerFooter');
  if (!body) return;
  const cart = getCart();
  if (cart.length === 0) {
    body.innerHTML = `<div style="text-align:center;padding:3rem 1rem"><svg viewBox="0 0 24 24" width="48" height="48" stroke="#8A7968" fill="none" stroke-width="1.2" style="margin:0 auto 1rem;display:block"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg><p style="font-size:13px;color:#8A7968">Your bag is empty</p></div>`;
    if (footer) footer.style.display = 'none';
    return;
  }
  if (footer) footer.style.display = 'block';
  body.innerHTML = cart.map(item => `
    <div style="display:flex;gap:1rem;padding:1rem 0;border-bottom:1px solid rgba(139,26,26,.12)">
      <img src="${item.image}" style="width:72px;height:95px;object-fit:cover;border-radius:2px;flex-shrink:0" onerror="this.src='https://via.placeholder.com/72x95'">
      <div style="flex:1;min-width:0">
        <p style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#8A7968">${item.tag}</p>
        <p style="font-family:'Cormorant Garamond',serif;font-size:.95rem;margin-bottom:.25rem">${item.name}</p>
        ${item.size ? `<p style="font-size:11px;color:#8A7968">Size: ${item.size}</p>` : ''}
        ${item.color ? `<p style="font-size:11px;color:#8A7968">Colour: ${item.color}</p>` : ''}
        <p style="color:#8B1A1A;font-size:.9rem;margin-top:.25rem">₹${item.price.toLocaleString()}</p>
        <div style="display:flex;align-items:center;gap:.5rem;margin-top:.5rem">
          <button onclick="updateQuantity('${item.key}',${item.quantity-1});updateCartDrawer();updateCartCount()" style="width:26px;height:26px;border:1px solid rgba(139,26,26,.2);background:none;cursor:pointer">−</button>
          <span style="font-size:13px">${item.quantity}</span>
          <button onclick="updateQuantity('${item.key}',${item.quantity+1});updateCartDrawer();updateCartCount()" style="width:26px;height:26px;border:1px solid rgba(139,26,26,.2);background:none;cursor:pointer">+</button>
          <button onclick="removeFromCart('${item.key}');updateCartDrawer();updateCartCount()" style="margin-left:auto;background:none;border:none;color:#8A7968;font-size:11px;cursor:pointer;text-decoration:underline">Remove</button>
        </div>
      </div>
    </div>`).join('');
  const subtotal = getCartTotal();
  const original = getCartOriginalTotal();
  const savings = original - subtotal;
  const shipping = getShippingCost();
  const total = subtotal + shipping;
  if (footer) footer.innerHTML = `
    <div style="border-top:1px solid rgba(139,26,26,.15);padding-top:1rem;margin-bottom:1rem">
      ${savings > 0 ? `<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:.4rem"><span>MRP</span><span style="text-decoration:line-through;color:#8A7968">₹${original.toLocaleString()}</span></div>` : ''}
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:.4rem"><span>Shipping</span><span>₹${shipping.toLocaleString()}</span></div>
      <div style="display:flex;justify-content:space-between;font-size:1rem;font-weight:400"><span>Total</span><span style="color:#8B1A1A">₹${total.toLocaleString()}</span></div>
      ${savings > 0 ? `<p style="font-size:11px;color:#2E7D32;margin-top:.4rem">You save ₹${savings.toLocaleString()}</p>` : ''}
    </div>
    <a href="cart.html" style="display:block;background:#8B1A1A;color:#FAF5ED;text-align:center;padding:13px;font-family:'Jost',sans-serif;font-size:11px;letter-spacing:.16em;text-transform:uppercase;text-decoration:none;margin-bottom:.6rem">View Bag & Checkout</a>
    <a href="shop.html" style="display:block;text-align:center;font-size:12px;color:#8A7968;text-decoration:none">← Continue Shopping</a>`;
}

// ─── RENDER CART ──────────────────────────
function renderCart() {
  const cartItems = document.getElementById('cartItems');
  const cartSummary = document.getElementById('cartSummary');
  if (!cartItems) return;
  const cart = getCart();
  if (cart.length === 0) {
    cartItems.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" width="64" height="64" stroke="#8A7968" fill="none" stroke-width="0.9"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg><h3>Your bag is empty</h3><p>Discover our beautiful collection</p><a href="shop.html">Shop Now →</a></div>`;
    if (cartSummary) cartSummary.style.display = 'none';
    return;
  }
  if (cartSummary) cartSummary.style.display = 'block';
  cartItems.innerHTML = cart.map(item => `
  <div class="cart-item">
    <img src="${item.image}" alt="${item.name}" onerror="this.src='https://via.placeholder.com/110x145/F2E8D5/8B1A1A'">
    <div class="cart-item-info">
      <p class="ci-tag">${item.tag}</p>
      <h4 onclick="window.location.href='product-detail.html?id=${item.id}'">${item.name}</h4>
      ${item.size ? `<p class="ci-meta">Size: ${item.size}</p>` : ''}
      ${item.color ? `<p class="ci-meta">Colour: ${item.color}</p>` : ''}
      <p class="ci-price">₹${item.price.toLocaleString()} ${item.originalPrice ? `<span>₹${item.originalPrice.toLocaleString()}</span>` : ''}</p>
    </div>
    <div class="cart-item-actions">
      <div class="qty-controls">
        <button onclick="updateQuantity('${item.key}', ${item.quantity - 1})">−</button>
        <span>${item.quantity}</span>
        <button onclick="updateQuantity('${item.key}', ${item.quantity + 1})">+</button>
      </div>
      <p class="ci-subtotal">₹${(item.price * item.quantity).toLocaleString()}</p>
      <button class="ci-remove" onclick="removeFromCart('${item.key}')">Remove</button>
    </div>
  </div>`).join('');

  const subtotal = getCartTotal();
  const originalTotal = getCartOriginalTotal();
  const savings = originalTotal - subtotal;
  const shipping = getShippingCost();
  const total = subtotal + shipping;
  const count = cart.reduce((s, i) => s + i.quantity, 0);
  if (cartSummary) {
    cartSummary.innerHTML = `<h3>Order Summary</h3>
      <div class="sum-row"><span>Subtotal (${count} item${count > 1 ? 's' : ''})</span><span>₹${originalTotal.toLocaleString()}</span></div>
      ${savings > 0 ? `<div class="sum-row discount"><span>Discount</span><span>−₹${savings.toLocaleString()}</span></div>` : ''}
      <div class="sum-row"><span>Shipping</span><span>₹${shipping.toLocaleString()}</span></div>
      <div class="sum-row total"><span>Total</span><span>₹${total.toLocaleString()}</span></div>
      ${savings > 0 ? `<div class="sum-savings">🎉 You save ₹${savings.toLocaleString()}!</div>` : ''}
      <a href="checkout.html" class="checkout-btn">Proceed to Checkout →</a>
      <a href="shop.html" class="continue-link">← Continue Shopping</a>`;
  }
  const hdr = document.getElementById('cartPageCount');
  if (hdr) hdr.textContent = count + ' item' + (count > 1 ? 's' : '');
}

// ─── CHECKOUT ────────────────────────────
function processCheckout() {
  const fields = ['co-email','co-phone','co-name','co-address','co-pincode'];
  for (const f of fields) {
    const el = document.getElementById(f);
    if (el && !el.value.trim()) {
      el.focus(); el.style.borderColor = 'var(--crimson)';
      showToast('Please fill all required fields'); return;
    }
  }
  if (getCart().length === 0) { showToast('Your cart is empty!'); return; }
  const btn = document.querySelector('.place-order-btn');
  if (btn) { btn.textContent = 'Placing Order…'; btn.disabled = true; }

  const formData = {
    payment: window.selectedPaymentMethod || 'UPI',
    email: document.getElementById('co-email')?.value.trim() || '',
    phone: document.getElementById('co-phone')?.value.trim() || '',
    name: document.getElementById('co-name')?.value || '',
    address: document.getElementById('co-address')?.value || '',
    address2: document.getElementById('co-address2')?.value || '',
    city: document.getElementById('co-city')?.value || '',
    pincode: document.getElementById('co-pincode')?.value || '',
    state: document.getElementById('co-state')?.value || ''
  };

  setTimeout(async () => {
    const order = await placeOrder(formData);
    window.location.href = 'order-success.html' + (order ? '?id=' + order.orderId : '');
  }, 1800);
}

// ─── PINCODE CHECKER ─────────────────────
function checkPincode(pin) {
  const el = document.getElementById('pincodeResult');
  if (!el) return;
  pin = pin.trim();
  if (pin.length !== 6 || isNaN(pin)) { el.textContent = 'Enter a valid 6-digit pincode'; el.className = 'pincode-result error'; return; }
  el.innerHTML = '✓ Delivery available · Estimated 3-5 business days';
  el.className = 'pincode-result success';
}

// ─── NEWSLETTER ──────────────────────────
function subscribeNewsletter(email) {
  if (!email || !email.includes('@')) { showToast('Enter a valid email address'); return; }
  showToast('Welcome to the SriLabel family! ✦');
}

// ─── INIT ────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  updateCartCount();
  const page = window.location.pathname;
  if (page.includes('cart.html')) renderCart();
  if (page.includes('shop.html') && typeof initShop === 'function') initShop();
  // Sync cart prices with latest Firebase data silently in background
  setTimeout(() => syncCartPrices(), 2000);
});

// ─── EXPORTS ─────────────────────────────
window.products = products;
window.goToProduct = goToProduct;
window.addToCart = addToCart;
window.removeFromCart = removeFromCart;
window.updateQuantity = updateQuantity;
window.updateCartCount = updateCartCount;
window.toggleWishlist = toggleWishlist;
window.isWishlisted = isWishlisted;
window.loadProducts = loadProducts;
window.renderCart = renderCart;
window.showToast = showToast;
window.getCart = getCart;
window.getCartTotal = getCartTotal;
window.getCartOriginalTotal = getCartOriginalTotal;
window.getShippingCost = getShippingCost;
window.getCartGrandTotal = getCartGrandTotal;
window.SHIPPING_COST = SHIPPING_COST;
window.isProductFullySoldOut = isProductFullySoldOut;
window.openCartDrawer = openCartDrawer;
window.closeCartDrawer = closeCartDrawer;
window.updateCartDrawer = updateCartDrawer;
window.processCheckout = processCheckout;
window.checkPincode = checkPincode;
window.subscribeNewsletter = subscribeNewsletter;
window.getOrders = getOrders;
window.getOrderById = getOrderById;
window.placeOrder = placeOrder;
window.getProductById = getProductById;
window.loadFirebaseProducts = loadFirebaseProducts;
window.loadProducts = loadProducts;
window.checkFirebaseReady = checkFirebaseReady;
// firebaseProductsCache is intentionally NOT reset here — it is managed above