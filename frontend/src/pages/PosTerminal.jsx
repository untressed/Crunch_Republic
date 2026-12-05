import React, { useState, useEffect, useMemo } from 'react';
import Navbar from '../components/Navbar';
import Sidebar from '../components/Sidebar';
import InvoiceModal from '../components/InvoiceModal';
import { useAuth } from '../context/AuthContext';
import { getDishImage } from '../utils/dishImageHelper';
import '../styles/pages/pos-terminal.css';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Store,
  Utensils,
  QrCode,
  Banknote,
  CheckCircle2,
  Printer,
  RotateCcw,
  User,
  Phone,
  Tag,
  ShoppingBag,
  Flame,
  Leaf,
  FileText,
  MessageCircle,
  Send
} from 'lucide-react';

const PosTerminal = () => {
  const { token, restaurant } = useAuth();
  const [dishes, setDishes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegFilter, setVegFilter] = useState('all'); // 'all' | 'veg' | 'nonveg'

  // Cart & Order state
  const [cart, setCart] = useState([]);
  const [orderType, setOrderType] = useState('counter'); // 'counter' | 'dine_in'
  const [tableNumber, setTableNumber] = useState('Counter Desk');
  const [customerName, setCustomerName] = useState('Walk-in Guest');
  const [customerMobile, setCustomerMobile] = useState('');
  const [notes, setNotes] = useState('');

  // Payment & Billing state
  const [discount, setDiscount] = useState(0);
  const [discountType, setDiscountType] = useState('flat'); // 'flat' | 'percentage'
  const [cashTendered, setCashTendered] = useState('');

  // Actions state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingMode, setSubmittingMode] = useState(null); // 'cash' | 'upi' | null
  const [completedOrder, setCompletedOrder] = useState(null);
  const [sharePhone, setSharePhone] = useState('');
  const [shareSavedMsg, setShareSavedMsg] = useState('');
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceData, setInvoiceData] = useState(null);

  // Fetch Dishes & Categories
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [dishesRes, categoriesRes] = await Promise.all([
          fetch('/api/dishes', { headers: { Authorization: `Bearer ${token}` } }),
          fetch('/api/categories', { headers: { Authorization: `Bearer ${token}` } }),
        ]);

        const dishesJson = await dishesRes.json();
        const categoriesJson = await categoriesRes.json();

        if (dishesJson.success) setDishes(dishesJson.data || []);
        if (categoriesJson.success) setCategories(categoriesJson.data || []);
      } catch (err) {
        console.error('POS fetch error:', err);
      } finally {
        setLoading(false);
      }
    };

    if (token) {
      fetchData();
    }
  }, [token]);

  // Filtered dishes
  const filteredDishes = useMemo(() => {
    return dishes.filter((dish) => {
      const matchesCat =
        selectedCategory === 'all' ||
        (dish.category && (dish.category._id === selectedCategory || dish.category === selectedCategory));

      const matchesSearch =
        searchQuery === '' ||
        dish.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (dish.description && dish.description.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesVeg =
        vegFilter === 'all' ||
        (vegFilter === 'veg' && dish.isVeg) ||
        (vegFilter === 'nonveg' && !dish.isVeg);

      return matchesCat && matchesSearch && matchesVeg;
    });
  }, [dishes, selectedCategory, searchQuery, vegFilter]);

  // Cart operations (Always uses Offline / Counter POS board pricing)
  const getOfflinePrice = (dish) => (dish?.offlinePrice > 0 ? dish.offlinePrice : dish?.price || 0);

  const addToCart = (dish, variantObj = null) => {
    if (!dish.isAvailable) return;
    const variants = Array.isArray(dish.variants) ? dish.variants : [];
    const chosenVariant =
      variantObj ||
      (variants.length > 0
        ? (variants.find((v) => v.label.toLowerCase() === 'full') || variants[variants.length - 1])
        : null);
    const variantLabel = chosenVariant?.label || '';
    const cartKey = variantLabel ? `${dish._id}__${variantLabel}` : dish._id;
    const posPrice = chosenVariant
      ? (chosenVariant.offlinePrice > 0 ? chosenVariant.offlinePrice : chosenVariant.price)
      : getOfflinePrice(dish);
    const displayName = variantLabel ? `${dish.name} (${variantLabel})` : dish.name;

    setCart((prev) => {
      const existing = prev.find((item) => item.cartKey === cartKey);
      if (existing) {
        return prev.map((item) =>
          item.cartKey === cartKey
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { cartKey, dish, variant: variantLabel, quantity: 1, price: posPrice, name: displayName }];
    });
  };

  const updateQuantity = (cartKey, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartKey === cartKey) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (cartKey) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  };

  const clearCart = () => {
    setCart([]);
    setCustomerName('Walk-in Guest');
    setCustomerMobile('');
    setNotes('');
    setDiscount(0);
    setCashTendered('');
    setCompletedOrder(null);
  };

  // Bill calculations
  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }, [cart]);

  const calculatedDiscount = useMemo(() => {
    const val = Number(discount) || 0;
    if (discountType === 'percentage') {
      return Math.round((subtotal * Math.min(100, Math.max(0, val))) / 100);
    }
    return Math.min(subtotal, Math.max(0, val));
  }, [subtotal, discount, discountType]);

  const taxableAmount = Math.max(0, subtotal - calculatedDiscount);
  const gstTax = Number((taxableAmount - taxableAmount / 1.05).toFixed(2));
  const grandTotal = Number(taxableAmount.toFixed(2));

  // Cash change calculation
  const changeDue = useMemo(() => {
    const tendered = Number(cashTendered) || 0;
    return tendered > grandTotal ? tendered - grandTotal : 0;
  }, [cashTendered, grandTotal]);

  // Handle Direct Counter Payment & Order Placement (Cash or Cashfree UPI)
  const handlePunchOrder = async (mode = 'cash') => {
    if (cart.length === 0) return;
    setIsSubmitting(true);
    setSubmittingMode(mode);

    try {
      const isUpi = mode === 'upi';
      const payload = {
        tableNumber: orderType === 'counter' ? 'Counter Desk' : (tableNumber || 'Table 1'),
        orderType: orderType === 'counter' ? 'counter' : 'dine_in',
        customerName: customerName.trim() || 'Walk-in Guest',
        customerMobile: customerMobile.trim() || '',
        items: cart.map((item) => ({
          dish: item.dish._id,
          variant: item.variant || '',
          name: item.name,
          price: item.price,
          quantity: item.quantity,
        })),
        discount: calculatedDiscount,
        paymentMethod: isUpi ? 'online_cashfree' : 'cash',
        paymentStatus: isUpi ? 'pending' : 'paid',
        specialInstructions: notes.trim(),
      };

      const res = await fetch('/api/orders/pos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!json.success) {
        alert(json.message || 'Failed to punch POS order');
        return;
      }

      const createdOrder = json.data;

      if (!isUpi) {
        setSharePhone((createdOrder.customerMobile || '').replace(/\D/g, '').slice(-10));
        setShareSavedMsg('');
        setCompletedOrder(createdOrder);
        return;
      }

      // UPI selected: immediately launch Cashfree Checkout
      const cfRes = await fetch('/api/payment/cashfree/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: createdOrder._id }),
      });
      const cfData = await cfRes.json();
      if (!cfData.success) {
        alert(cfData.message || 'Failed to launch Cashfree UPI checkout.');
        return;
      }

      const verifyPosPayment = async (cfOrderId, isSimulation = false) => {
        const verifyRes = await fetch('/api/payment/cashfree/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: createdOrder._id,
            cashfreeOrderId: cfOrderId,
            isSimulation,
          }),
        });
        const verifyJson = await verifyRes.json();
        if (verifyJson.success) {
          const verified = verifyJson.data || { ...createdOrder, paymentStatus: 'paid', paymentMethod: 'online_cashfree' };
          setSharePhone((verified.customerMobile || '').replace(/\D/g, '').slice(-10));
          setShareSavedMsg('');
          setCompletedOrder(verified);
        } else {
          alert(verifyJson.message || 'Cashfree payment verification failed.');
        }
      };

      if (cfData.isSimulation || !window.Cashfree) {
        await verifyPosPayment(cfData.cashfreeOrderId, true);
      } else {
        const cashfree = window.Cashfree({ mode: cfData.environment || 'production' });
        const result = await cashfree.checkout({
          paymentSessionId: cfData.paymentSessionId,
          redirectTarget: '_modal',
        });
        if (result?.paymentDetails) {
          await verifyPosPayment(cfData.cashfreeOrderId, false);
        } else if (result?.error) {
          alert(result.error.message || 'Cashfree UPI payment was cancelled or incomplete.');
        }
      }
    } catch (err) {
      console.error('POS punch error:', err);
      alert('Error connecting to POS / Cashfree server');
    } finally {
      setIsSubmitting(false);
      setSubmittingMode(null);
    }
  };

  // Share Online 20% OFF Order Link + Bill Summary via WhatsApp & save number to Customer CRM
  const handleSendWhatsAppOnlineLink = async () => {
    if (!completedOrder) return;
    const digits = String(sharePhone || '').replace(/\D/g, '').slice(-10);
    if (digits.length !== 10) {
      alert('Please enter a valid 10-digit WhatsApp mobile number.');
      return;
    }

    // Save customer phone to CRM database
    try {
      await fetch('/api/customers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: completedOrder.customerName || 'Guest',
          phone: digits,
          orderAmount: completedOrder.grandTotal || 0,
          channel: completedOrder.orderType || 'counter',
        }),
      });
      setShareSavedMsg('Saved to Customer DB & opened WhatsApp!');
    } catch {
      // Continue opening WhatsApp even if CRM background save fails
    }

    const msg = [
      `Thank you for visiting *Crunch Republic*! 🍔☕`,
      `Token: *${completedOrder.tokenNumber || '#' + completedOrder._id.slice(-4)}* • Bill Paid: *₹${completedOrder.grandTotal}*`,
      ``,
      `Order online next time & get *20% OFF* (Free delivery on ₹249+):`,
      `👉 https://menu.thecrunchrepublic.com/?type=delivery`,
    ].join('\n');

    window.open(`https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  // Open invoice / thermal print modal matching Crunch Republic InvoiceModal schema
  const handlePrintReceipt = async (orderId) => {
    try {
      const res = await fetch(`/api/orders/${orderId}/invoice`);
      const json = await res.json();
      if (json.success) {
        setInvoiceData({
          restaurant: json.data.restaurant,
          invoiceNumber: `INV-${json.data.order._id?.slice(-6).toUpperCase()}`,
          date: json.data.order.createdAt,
          tableNumber: json.data.order.tableNumber,
          customerName: json.data.order.customerName,
          customerMobile: json.data.order.customerMobile,
          items: json.data.order.items,
          subtotal: json.data.billing.subtotal,
          discount: json.data.billing.discount || 0,
          deliveryFee: json.data.billing.deliveryFee || 0,
          cgst: json.data.billing.cgst,
          sgst: json.data.billing.sgst,
          taxAmount: json.data.billing.taxAmount,
          grandTotal: json.data.billing.grandTotal,
          paymentStatus: json.data.order.paymentStatus,
          paymentMethod: json.data.order.paymentMethod,
          upiQrCodeUrl: json.data.upiQrCodeUrl,
          orderId: json.data.order._id,
        });
        setInvoiceModalOpen(true);
      }
    } catch (err) {
      console.error('Fetch invoice error:', err);
    }
  };

  return (
    <div className="flex h-screen bg-surface-50 overflow-hidden font-sans">
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Navbar title="Counter Menu & POS" />

        {/* POS Header Ribbon */}
        <div className="bg-white border-b border-slate-200/90 px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 border border-brand-200 flex items-center justify-center font-bold">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900 leading-tight">
                  Reception & Counter Menu
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                  ● Terminal Online
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Fast touchscreen order punch for walk-in guests & counter billing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setOrderType('counter')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  orderType === 'counter'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Counter / Takeaway
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrderType('dine_in');
                  if (tableNumber === 'Counter Desk') {
                    setTableNumber(restaurant?.tables?.[0] || 'Table 1');
                  }
                }}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  orderType === 'dine_in'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dine-in at Table
              </button>
            </div>

            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="px-3 py-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 border border-transparent hover:border-rose-200 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* POS Workstation Split Area */}
        <div className="pos-container">
          {/* LEFT: Menu Browsing & Dish Cards Grid */}
          <div className="pos-menu-panel p-5">
            {/* Search & Filter Toolbar */}
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Quick search dishes by name or description..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 shadow-xs transition"
                />
              </div>

              {/* Veg / Non-Veg Switcher */}
              <div className="flex bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold shrink-0 shadow-xs">
                <button
                  type="button"
                  onClick={() => setVegFilter('all')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    vegFilter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({dishes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVegFilter('veg')}
                  className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition cursor-pointer ${
                    vegFilter === 'veg'
                      ? 'bg-emerald-600 text-white'
                      : 'text-emerald-700 hover:bg-emerald-50'
                  }`}
                >
                  <Leaf className="w-3.5 h-3.5" /> Veg
                </button>
                <button
                  type="button"
                  onClick={() => setVegFilter('nonveg')}
                  className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition cursor-pointer ${
                    vegFilter === 'nonveg'
                      ? 'bg-rose-600 text-white'
                      : 'text-rose-700 hover:bg-rose-50'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" /> Non-Veg
                </button>
              </div>
            </div>

            {/* Category Pills Rail */}
            <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-4 scrollbar-none shrink-0">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                All Menu
              </button>
              {categories.map((cat) => (
                <button
                  type="button"
                  key={cat._id}
                  onClick={() => setSelectedCategory(cat._id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedCategory === cat._id
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {/* Dishes Touch Grid */}
            {loading ? (
              <div className="flex-1 flex flex-col items-center justify-center p-12 text-slate-400">
                <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-brand-600 animate-spin mb-2"></div>
                <span className="text-xs">Loading Menu Items...</span>
              </div>
            ) : filteredDishes.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-12 bg-white rounded-2xl border border-dashed border-slate-200 text-slate-400">
                <Utensils className="w-8 h-8 text-slate-300 mb-2" />
                <span className="text-sm font-bold text-slate-700">No dishes match your filter</span>
                <span className="text-xs text-slate-400 mt-1">Try another search keyword or category</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 pb-4">
                {filteredDishes.map((dish) => {
                  const inCartItem = cart.find((i) => i.dish._id === dish._id);
                  const isOutOfStock = !dish.isAvailable;
                  const imgSrc = getDishImage(dish);

                  return (
                    <div
                      key={dish._id}
                      onClick={() => !isOutOfStock && addToCart(dish)}
                      className={`pos-dish-card bg-white border rounded-2xl p-3 flex flex-col justify-between relative overflow-hidden ${
                        isOutOfStock
                          ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50'
                          : inCartItem
                          ? 'border-brand-500 ring-2 ring-brand-500/15'
                          : 'border-slate-200/90 hover:border-slate-300'
                      }`}
                    >
                      {/* Dish Photo (if available) */}
                      {imgSrc && (
                        <div className="w-full h-24 rounded-xl overflow-hidden bg-slate-100 mb-2 relative">
                          <img
                            src={imgSrc}
                            alt={dish.name}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                          {inCartItem && (
                            <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-brand-600 text-white text-[11px] font-black flex items-center justify-center shadow">
                              {inCartItem.quantity}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Veg / Non-Veg Indicator Dot */}
                      <div className="flex items-start justify-between gap-1 mb-1">
                        <div
                          className={`w-3.5 h-3.5 rounded border p-0.5 flex items-center justify-center shrink-0 ${
                            dish.isVeg
                              ? 'border-emerald-500 text-emerald-500'
                              : 'border-rose-500 text-rose-500'
                          }`}
                        >
                          <div
                            className={`w-1.5 h-1.5 rounded-full ${
                              dish.isVeg ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                        </div>

                        {isOutOfStock && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-600">
                            Unavailable
                          </span>
                        )}

                        {!imgSrc && inCartItem && (
                          <span className="w-5 h-5 rounded-full bg-brand-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 shadow-xs">
                            {inCartItem.quantity}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 mt-0.5">
                        <h3 className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                          {dish.name}
                        </h3>
                        {dish.description && (
                          <p className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">
                            {dish.description}
                          </p>
                        )}
                      </div>

                      {dish.variants?.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1 pt-2 border-t border-slate-100">
                          {dish.variants.map((v) => {
                            const vPrice = v.offlinePrice > 0 ? v.offlinePrice : v.price;
                            return (
                              <button
                                key={v.label}
                                type="button"
                                disabled={isOutOfStock}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addToCart(dish, v);
                                }}
                                className="flex-1 py-1 px-1.5 rounded-lg bg-brand-50 hover:bg-brand-600 text-brand-700 hover:text-white text-[10px] font-black transition cursor-pointer disabled:opacity-40 whitespace-nowrap"
                              >
                                {v.label} ₹{vPrice}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="mt-2.5 flex items-center justify-between pt-2 border-t border-slate-100 gap-1">
                          <span className="text-xs font-black text-slate-900 font-mono">
                            ₹{getOfflinePrice(dish)}
                          </span>

                          <button
                            type="button"
                            disabled={isOutOfStock}
                            className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold transition shrink-0 ${
                              isOutOfStock
                                ? 'bg-slate-200 text-slate-400'
                                : 'bg-brand-50 text-brand-600 hover:bg-brand-600 hover:text-white'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: Live Cart, Billing & Payment Terminal */}
          <div className="pos-cart-panel">
            {completedOrder ? (
              /* Success Order Banner */
              <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-4 animate-fade-in">
                <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shadow-sm">
                  <CheckCircle2 className="w-8 h-8" />
                </div>

                <div>
                  <span className="text-[10px] uppercase font-mono tracking-wider font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    KOT Dispatched to Kitchen
                  </span>
                  <h2 className="text-3xl font-black text-slate-900 mt-2 font-mono">
                    Token {completedOrder.tokenNumber || `#${completedOrder._id.slice(-4)}`}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Order punched for <strong>{completedOrder.customerName}</strong> ({completedOrder.tableNumber})
                  </p>
                </div>

                <div className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs space-y-1.5 text-left">
                  <div className="flex justify-between text-slate-600">
                    <span>Total Amount:</span>
                    <span className="font-bold text-slate-900 font-mono">₹{completedOrder.grandTotal}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Payment Mode:</span>
                    <span className="font-bold uppercase font-mono text-slate-900">
                      {completedOrder.paymentMethod} (PAID)
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Items Count:</span>
                    <span className="font-mono text-slate-900">
                      {completedOrder.items.reduce((s, i) => s + i.quantity, 0)} items
                    </span>
                  </div>
                </div>

                {/* Direct WhatsApp Online Order Link Share */}
                <div className="w-full bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3 text-left space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Share Online 20% OFF Link on WhatsApp
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="tel"
                      maxLength={10}
                      placeholder="10-digit WhatsApp No."
                      value={sharePhone}
                      onChange={(e) => setSharePhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-emerald-200 rounded-lg font-mono font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={handleSendWhatsAppOnlineLink}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer shrink-0"
                    >
                      <Send className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </button>
                  </div>
                  {shareSavedMsg && (
                    <p className="text-[10px] font-bold text-emerald-700">{shareSavedMsg}</p>
                  )}
                </div>

                <div className="flex gap-2 w-full pt-1">
                  <button
                    type="button"
                    onClick={() => handlePrintReceipt(completedOrder._id)}
                    className="flex-1 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-sm cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Bill / KOT</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearCart}
                    className="flex-1 py-3 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
                  >
                    Next Order
                  </button>
                </div>
              </div>
            ) : (
              /* Active Cart Punching - Compact Single-Screen Layout */
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                {/* Compact Customer, Table & Kitchen Note Bar */}
                <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/70 space-y-1.5 shrink-0">
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="relative">
                      <User className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Guest"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="w-full pl-6 pr-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                    <div className="relative">
                      <Phone className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Mobile"
                        value={customerMobile}
                        onChange={(e) => setCustomerMobile(e.target.value)}
                        className="w-full pl-6 pr-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                    <div className="relative">
                      <FileText className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Note..."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full pl-6 pr-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>

                  {orderType === 'dine_in' && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase text-slate-500 shrink-0">Table:</span>
                      {restaurant?.tables?.length > 0 ? (
                        <select
                          value={tableNumber}
                          onChange={(e) => setTableNumber(e.target.value)}
                          className="flex-1 px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-brand-500 font-bold"
                        >
                          {restaurant.tables.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          placeholder="Table No (e.g. Table 4)"
                          value={tableNumber}
                          onChange={(e) => setTableNumber(e.target.value)}
                          className="flex-1 px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-brand-500 font-bold"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Compact Cart Items List */}
                <div className="pos-cart-scroll px-3 py-2 space-y-1.5">
                  {cart.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center text-slate-400">
                      <ShoppingBag className="w-7 h-7 text-slate-300 mb-1.5 stroke-[1.5]" />
                      <span className="text-xs font-bold text-slate-600">Order Ticket is Empty</span>
                      <p className="text-[11px] text-slate-400 mt-0.5 max-w-[200px]">
                        Tap dishes on the left menu to add items.
                      </p>
                    </div>
                  ) : (
                    cart.map((item) => (
                      <div
                        key={item.cartKey || item.dish._id}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50/90 border border-slate-200/90 flex items-center justify-between gap-2"
                      >
                        <div className="flex-1 min-w-0">
                          <h4 className="text-[11px] font-bold text-slate-900 truncate leading-tight">
                            {item.name}
                          </h4>
                          <span className="text-[10px] font-semibold text-slate-500 font-mono leading-none">
                            ₹{item.price} × {item.quantity}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-md p-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.cartKey || item.dish._id, -1)}
                            className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span className="text-[11px] font-black font-mono px-1 min-w-[14px] text-center text-slate-900">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.cartKey || item.dish._id, 1)}
                            className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>

                        <span className="text-[11px] font-black font-mono text-slate-900 w-12 text-right shrink-0">
                          ₹{item.price * item.quantity}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeFromCart(item.cartKey || item.dish._id)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {/* Compact Billing, Discount & Direct Payment Footer */}
                {cart.length > 0 && (
                  <div className="px-3 py-2.5 border-t border-slate-200 bg-white space-y-2 shrink-0 shadow-lg">
                    {/* Row 1: Discount + Cash Tendered side-by-side */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                        <Tag className="w-3 h-3 text-slate-400 shrink-0" />
                        <input
                          type="number"
                          placeholder="Disc"
                          value={discount || ''}
                          onChange={(e) => setDiscount(e.target.value)}
                          className="w-full min-w-0 text-[11px] bg-transparent text-slate-900 focus:outline-none font-mono"
                        />
                        <div className="flex bg-slate-200/70 p-0.5 rounded text-[9px] font-bold shrink-0">
                          <button
                            type="button"
                            onClick={() => setDiscountType('flat')}
                            className={`px-1.5 py-0.5 rounded cursor-pointer ${
                              discountType === 'flat' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                            }`}
                          >
                            ₹
                          </button>
                          <button
                            type="button"
                            onClick={() => setDiscountType('percentage')}
                            className={`px-1.5 py-0.5 rounded cursor-pointer ${
                              discountType === 'percentage'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500'
                            }`}
                          >
                            %
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                        <span className="text-[10px] font-bold text-slate-500 shrink-0">Cash:</span>
                        <input
                          type="number"
                          placeholder={`₹${grandTotal}`}
                          value={cashTendered}
                          onChange={(e) => setCashTendered(e.target.value)}
                          className="w-full min-w-0 text-right text-[11px] font-mono font-bold bg-transparent text-slate-900 focus:outline-none"
                        />
                      </div>
                    </div>

                    {changeDue > 0 && (
                      <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                        <span>Return Change:</span>
                        <span className="font-mono">₹{changeDue}</span>
                      </div>
                    )}

                    {/* Row 2: Compact Summary Strip */}
                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span>Sub: <strong className="font-mono text-slate-700">₹{subtotal.toFixed(0)}</strong></span>
                        {calculatedDiscount > 0 && (
                          <span className="text-emerald-600 font-semibold">
                            -₹{calculatedDiscount.toFixed(0)}
                          </span>
                        )}
                        <span>GST (5% Incl.): <strong className="font-mono text-slate-700">₹{gstTax.toFixed(2)}</strong></span>
                      </div>
                      <span className="text-base font-black font-mono text-slate-900 shrink-0">
                        ₹{grandTotal.toFixed(0)}
                      </span>
                    </div>

                    {/* Row 3: Direct Payment Actions (Cash or Cashfree UPI) */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handlePunchOrder('cash')}
                        disabled={isSubmitting || cart.length === 0}
                        className="py-2.5 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-extrabold text-xs uppercase tracking-wide flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition cursor-pointer disabled:opacity-50"
                      >
                        {isSubmitting && submittingMode === 'cash' ? (
                          <div className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin"></div>
                        ) : (
                          <Banknote className="w-3.5 h-3.5" />
                        )}
                        <span>Cash ₹{grandTotal}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePunchOrder('upi')}
                        disabled={isSubmitting || cart.length === 0}
                        className="py-2.5 px-2 rounded-xl bg-brand-600 hover:bg-brand-700 active:scale-[0.99] text-white font-extrabold text-xs uppercase tracking-wide flex items-center justify-center gap-1.5 shadow-md shadow-brand-500/20 transition cursor-pointer disabled:opacity-50"
                      >
                        {isSubmitting && submittingMode === 'upi' ? (
                          <div className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin"></div>
                        ) : (
                          <QrCode className="w-3.5 h-3.5" />
                        )}
                        <span>UPI Cashfree</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Invoice / KOT Modal */}
      <InvoiceModal
        isOpen={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        invoiceData={invoiceData}
        isStaff={true}
      />
    </div>
  );
};

export default PosTerminal;
